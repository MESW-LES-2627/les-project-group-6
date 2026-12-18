import { and, eq, inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { books, groupBooks, users } from '../../../database/schema.js';
import { memberWindows } from '../group/member-window.js';
import type {
  ReaderWindow,
  ReadingActivityQuery,
} from '../../reading/session/reading-activity-query.js';
import type { ReadingProgressQuery } from '../../reading/status/reading-progress-query.js';
import type { ChallengeGroup, WinMetricType } from './challenge-group.js';

// Read side (CQRS): the leaderboard joins members, users, reading sessions and
// books, which does not fit one aggregate, so it is served by a query returning views.
export interface BookMinutesView {
  bookId: string;
  title: string;
  coverUrl: string | null;
  /**
   * What the member scored in this book, in the unit of the win metric (minutes,
   * pages, or 1 per finished book). The name stays `minutes` to keep the wire contract.
   */
  minutes: number;
}

export interface StandingView {
  userId: string;
  displayName: string;
  username: string;
  /** Profile picture (F-PROF-01); null shows the initials. */
  photoUrl: string | null;
  role: string;
  /** The member's total in the unit of the win metric. */
  score: number;
  /** What the score was read in, highest first. Empty when nothing counted. */
  books: BookMinutesView[];
}

/**
 * #124: a reader won a finished challenge when they hold the top score. Nobody wins a
 * challenge in which nothing counted, and a tie at the top counts for everyone in it.
 */
export function isWinner(
  standings: readonly Pick<StandingView, 'userId' | 'score'>[],
  userId: string,
): boolean {
  const top = Math.max(0, ...standings.map((s) => s.score));
  return top > 0 && standings.some((s) => s.userId === userId && s.score === top);
}

/** How one win metric scores a challenge; a new metric is a new class. */
export interface ScoreStrategy {
  /**
   * What each member read in the challenge, per book, keyed by user id. Only reading
   * done after the member joined and inside the period counts (F-GRP-04).
   */
  byBook(group: ChallengeGroup): Promise<Map<string, BookMinutesView[]>>;
}

export class StandingsQuery {
  /** `strategies` comes from `createScoreStrategies`: one scoring strategy per win metric. */
  constructor(
    private readonly db: NodePgDatabase,
    private readonly strategies: Readonly<Record<WinMetricType, ScoreStrategy>>,
  ) {}

  async forGroup(group: ChallengeGroup): Promise<StandingView[]> {
    const ids = group.members.map((m) => m.userId.value);
    const people = await this.db
      .select({
        id: users.id,
        displayName: users.displayName,
        username: users.username,
        photoUrl: users.photoUrl,
      })
      .from(users)
      .where(inArray(users.id, ids));

    const scored = await this.strategies[group.challenge.winMetric.value].byBook(group);

    const views = group.members.map((m) => {
      const person = people.find((p) => p.id === m.userId.value);
      const read = scored.get(m.userId.value) ?? [];
      return {
        userId: m.userId.value,
        displayName: person?.displayName ?? 'Unknown reader',
        username: person?.username ?? '',
        photoUrl: person?.photoUrl ?? null,
        role: m.role,
        score: read.reduce((sum, b) => sum + b.minutes, 0),
        books: read,
      };
    });
    return views.sort((a, b) => b.score - a.score);
  }
}

/** One member's score in one book, in the unit of the metric. */
export interface BookScore {
  userId: string;
  bookId: string;
  value: number;
}

// Template Method: every metric scores per member and book from the same member
// windows; a subclass only says which reading it counts. Which sessions or books
// count is decided by the reading modules' contracts, not here.
export abstract class PerBookScore implements ScoreStrategy {
  constructor(protected readonly db: NodePgDatabase) {}

  /** The member's scores per book, read inside each reader's window. */
  protected abstract read(
    windows: readonly ReaderWindow[],
    group: ChallengeGroup,
  ): Promise<BookScore[]>;

  async byBook(group: ChallengeGroup): Promise<Map<string, BookMinutesView[]>> {
    const windows = memberWindows(group.members, group.challenge.period.startsAt);
    // #178: a reader-added book counts only for the member whose request to count it in
    // this group the admin approved, and only for reading after the approval. Once approved,
    // the group sees its title (only the title: the book page stays private).
    const approvals = await this.db
      .select({
        bookId: groupBooks.bookId,
        userId: groupBooks.requestedBy,
        answeredAt: groupBooks.answeredAt,
      })
      .from(groupBooks)
      .where(and(eq(groupBooks.groupId, group.id.value), eq(groupBooks.status, 'approved')));
    const approvedWindows = approvals.flatMap((a): ReaderWindow[] => {
      const member = windows.find((w) => w.userId === a.userId);
      if (!member || !a.answeredAt) return [];
      const approvedAt = new Date(a.answeredAt);
      const from = approvedAt > member.from ? approvedAt : member.from;
      return [{ userId: a.userId, bookId: a.bookId, from }];
    });

    const [anyBook, approvedBooks] = await Promise.all([
      this.read(windows, group),
      approvedWindows.length === 0 ? [] : this.read(approvedWindows, group),
    ]);
    const bookIds = [...new Set([...anyBook, ...approvedBooks].map((r) => r.bookId))];
    const bookRows =
      bookIds.length === 0
        ? []
        : await this.db
            .select({
              id: books.id,
              title: books.title,
              coverUrl: books.coverUrl,
              isCommunityAdded: books.isCommunityAdded,
              moderationStatus: books.moderationStatus,
            })
            .from(books)
            .where(inArray(books.id, bookIds));
    const booksById = new Map(
      bookRows.map((book) => [
        book.id,
        // Same rule as `Book.isPublic`: an approved reader-added book counts for everyone (#180).
        { ...book, isPublic: !book.isCommunityAdded || book.moderationStatus === 'approved' },
      ]),
    );
    // Private reader-added books come only from their approval windows.
    const rows = [
      ...anyBook.filter((row) => booksById.get(row.bookId)?.isPublic),
      ...approvedBooks,
    ];

    const byUser = new Map<string, BookMinutesView[]>();
    for (const row of rows) {
      const book = booksById.get(row.bookId);
      const list = byUser.get(row.userId) ?? [];
      list.push({
        bookId: row.bookId,
        title: book?.title ?? 'Unknown book',
        coverUrl: book?.isPublic ? book.coverUrl : null,
        minutes: row.value,
      });
      byUser.set(row.userId, list);
    }
    for (const list of byUser.values()) {
      list.sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title));
    }
    return byUser;
  }
}

/** Counted minutes of finished sessions: a reader can read several books in one challenge. */
export class CountedMinutesScore extends PerBookScore {
  constructor(
    db: NodePgDatabase,
    private readonly activity: ReadingActivityQuery,
  ) {
    super(db);
  }

  protected async read(
    windows: readonly ReaderWindow[],
    group: ChallengeGroup,
  ): Promise<BookScore[]> {
    const read = await this.activity.countedMinutes({ windows, to: group.challenge.period.endsAt });
    return read.map((r) => ({ userId: r.userId, bookId: r.bookId, value: r.minutes }));
  }
}

/** Pages recorded when the member's sessions stopped (end page minus start page). */
export class PagesReadScore extends PerBookScore {
  constructor(
    db: NodePgDatabase,
    private readonly activity: ReadingActivityQuery,
  ) {
    super(db);
  }

  protected async read(
    windows: readonly ReaderWindow[],
    group: ChallengeGroup,
  ): Promise<BookScore[]> {
    const read = await this.activity.pagesRead({ windows, to: group.challenge.period.endsAt });
    return read.map((r) => ({ userId: r.userId, bookId: r.bookId, value: r.pages }));
  }
}

/** One point per book the member marked finished, by the day they gave. */
export class BooksFinishedScore extends PerBookScore {
  constructor(
    db: NodePgDatabase,
    private readonly progress: ReadingProgressQuery,
  ) {
    super(db);
  }

  protected async read(
    windows: readonly ReaderWindow[],
    group: ChallengeGroup,
  ): Promise<BookScore[]> {
    const finished = await this.progress.booksFinished({
      windows,
      endDate: group.challenge.period.endDate,
    });
    return finished.map((f) => ({ userId: f.userId, bookId: f.bookId, value: 1 }));
  }
}

/** What the scoring strategies read: the Reading context's ports, never its tables. */
export interface ReadingSources {
  activity: ReadingActivityQuery;
  progress: ReadingProgressQuery;
}

/**
 * Factory: builds one scoring strategy per win metric. The composition root chooses the
 * reading implementations and passes them in, so the Groups context never creates a
 * Reading class itself. A new metric is one new strategy class and one line here; the
 * `Record` type makes the compiler ask for it.
 */
export function createScoreStrategies(
  db: NodePgDatabase,
  { activity, progress }: ReadingSources,
): Record<WinMetricType, ScoreStrategy> {
  return {
    minutes: new CountedMinutesScore(db, activity),
    pages: new PagesReadScore(db, activity),
    books: new BooksFinishedScore(db, progress),
  };
}
