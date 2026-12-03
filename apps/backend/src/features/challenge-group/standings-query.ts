import { inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { books, groupBooks, users } from '../../database/schema.js';
import { memberWindows, type MemberWindow } from '../group/member-window.js';
import {
  DrizzleReadingActivityQuery,
  type ReadingActivityQuery,
} from '../reading-session/reading-activity-query.js';
import {
  DrizzleReadingProgressQuery,
  type ReadingProgressQuery,
} from '../reading-status/reading-progress-query.js';
import type { ChallengeGroup, WinMetricType } from './challenge-group.js';

// Read side (CQRS): the leaderboard joins members, users, reading sessions and
// books, which does not fit one aggregate, so it is served by a query returning views.
/** #178: the line that stands for a member's reader-added books not approved for the group. */
export const PRIVATE_BOOK_ID = 'private';
export const PRIVATE_BOOK_TITLE = 'Private book';

export interface BookMinutesView {
  bookId: string;
  title: string;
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
  role: string;
  /** The member's total in the unit of the win metric. */
  score: number;
  /** What the score was read in, highest first. Empty when nothing counted. */
  books: BookMinutesView[];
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
  private readonly strategies: Record<WinMetricType, ScoreStrategy>;

  constructor(
    private readonly db: NodePgDatabase,
    strategies?: Record<WinMetricType, ScoreStrategy>,
  ) {
    this.strategies = strategies ?? {
      minutes: new CountedMinutesScore(db),
      pages: new PagesReadScore(db),
      books: new BooksFinishedScore(db),
    };
  }

  async forGroup(group: ChallengeGroup): Promise<StandingView[]> {
    const ids = group.members.map((m) => m.userId.value);
    const people = await this.db
      .select({ id: users.id, displayName: users.displayName, username: users.username })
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

  /** The member's scores per book, read inside each member's window. */
  protected abstract read(windows: MemberWindow[], group: ChallengeGroup): Promise<BookScore[]>;

  async byBook(group: ChallengeGroup): Promise<Map<string, BookMinutesView[]>> {
    const windows = memberWindows(group.members, group.challenge.period.startsAt);
    const rows = await this.read(windows, group);
    const bookIds = [...new Set(rows.map((r) => r.bookId))];
    const titles =
      bookIds.length === 0
        ? []
        : await this.db
            .select({
              id: books.id,
              title: books.title,
              // #178: a reader-added book is named only once it is approved for this group.
              shown: sql<boolean>`not ${books.isCommunityAdded} or exists (
                select 1 from ${groupBooks}
                where ${groupBooks.bookId} = ${books.id}
                  and ${groupBooks.groupId} = ${group.id.value}
                  and ${groupBooks.status} = 'approved')`,
            })
            .from(books)
            .where(inArray(books.id, bookIds));

    const byUser = new Map<string, BookMinutesView[]>();
    for (const row of rows) {
      const book = titles.find((t) => t.id === row.bookId);
      const list = byUser.get(row.userId) ?? [];
      if (book && !book.shown) {
        // Its score still counts, under one line that names no book.
        const hidden = list.find((b) => b.bookId === PRIVATE_BOOK_ID);
        if (hidden) hidden.minutes += row.value;
        else list.push({ bookId: PRIVATE_BOOK_ID, title: PRIVATE_BOOK_TITLE, minutes: row.value });
      } else {
        list.push({ bookId: row.bookId, title: book?.title ?? 'Unknown book', minutes: row.value });
      }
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
    private readonly activity: ReadingActivityQuery = new DrizzleReadingActivityQuery(db),
  ) {
    super(db);
  }

  protected async read(windows: MemberWindow[], group: ChallengeGroup): Promise<BookScore[]> {
    const read = await this.activity.countedMinutes({ windows, to: group.challenge.period.endsAt });
    return read.map((r) => ({ userId: r.userId, bookId: r.bookId, value: r.minutes }));
  }
}

/** Pages recorded when the member's sessions stopped (end page minus start page). */
export class PagesReadScore extends PerBookScore {
  constructor(
    db: NodePgDatabase,
    private readonly activity: ReadingActivityQuery = new DrizzleReadingActivityQuery(db),
  ) {
    super(db);
  }

  protected async read(windows: MemberWindow[], group: ChallengeGroup): Promise<BookScore[]> {
    const read = await this.activity.pagesRead({ windows, to: group.challenge.period.endsAt });
    return read.map((r) => ({ userId: r.userId, bookId: r.bookId, value: r.pages }));
  }
}

/** One point per book the member marked finished, by the day they gave. */
export class BooksFinishedScore extends PerBookScore {
  constructor(
    db: NodePgDatabase,
    private readonly progress: ReadingProgressQuery = new DrizzleReadingProgressQuery(db),
  ) {
    super(db);
  }

  protected async read(windows: MemberWindow[], group: ChallengeGroup): Promise<BookScore[]> {
    const finished = await this.progress.booksFinished({
      windows,
      endDate: group.challenge.period.endDate,
    });
    return finished.map((f) => ({ userId: f.userId, bookId: f.bookId, value: 1 }));
  }
}
