import {
  and,
  asc,
  desc,
  eq,
  gte,
  isNotNull,
  lt,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { books, readingSessions } from '../../../database/schema.js';
import { publicBook } from '../../book/book-visibility-query.js';

/** Only public books: a reader-added book is private to its readers until approved (#178, #180). */
export function catalogueBook(bookId: AnyColumn): SQL {
  return sql`${bookId} in (select ${books.id} from ${books} where ${publicBook()})`;
}

/** Counted minutes one reader read in one book. */
export interface MinutesRead {
  userId: string;
  bookId: string;
  minutes: number;
}

/** Pages one reader read in one book, recorded when their sessions stopped. */
export interface PagesRead {
  userId: string;
  bookId: string;
  pages: number;
}

/** Counted minutes all readers read in one book. */
export interface BookMinutes {
  bookId: string;
  minutes: number;
}

/** A time window and how many books a ranking keeps. */
export interface RankingWindow {
  /** Inclusive. */
  from: Date;
  /** Exclusive. */
  to: Date;
  limit: number;
}

/** When one reader's sessions start to count. */
export interface ReaderWindow {
  userId: string;
  /** Inclusive. */
  from: Date;
  /** Only this book, when given (a reader-added book counts from its approval, #178). */
  bookId?: string;
}

export interface ActivityWindow {
  /** One start per reader: a group member counts from when they joined (F-GRP-04). */
  windows: readonly ReaderWindow[];
  /** Exclusive, the same for every reader. */
  to: Date;
  /** Only this book, when given. */
  bookId?: string;
}

/**
 * The published read contract of reading sessions. Groups (challenge standings,
 * book club progress) ask it how much their members read, instead of reading the
 * `reading_sessions` table and repeating the rule of which minutes count.
 */
export interface ReadingActivityQuery {
  /**
   * Counted minutes per reader and book. A session counts once it has ended, and
   * in full when it ended: it must end inside [reader's from, to), even if it
   * started earlier. Running sessions do not count.
   */
  countedMinutes(window: ActivityWindow): Promise<MinutesRead[]>;

  /**
   * Pages read per reader and book, from the same sessions as `countedMinutes`.
   * Books with no pages are left out.
   */
  pagesRead(window: ActivityWindow): Promise<PagesRead[]>;

  /**
   * Books ranked by the counted minutes of all readers, with the same rule as
   * `countedMinutes`. Books with no counted minutes are left out, and so are reader-added
   * books, which are private to their readers (#178).
   */
  topBooks(window: RankingWindow): Promise<BookMinutes[]>;
}

export class DrizzleReadingActivityQuery implements ReadingActivityQuery {
  constructor(private readonly db: NodePgDatabase) {}

  async countedMinutes(window: ActivityWindow): Promise<MinutesRead[]> {
    if (window.windows.length === 0) return [];
    return this.db
      .select({
        userId: readingSessions.userId,
        bookId: readingSessions.bookId,
        minutes: sql<number>`coalesce(sum(${readingSessions.countedMinutes}), 0)::int`,
      })
      .from(readingSessions)
      .where(endedInWindows(window))
      .groupBy(readingSessions.userId, readingSessions.bookId);
  }

  async pagesRead(window: ActivityWindow): Promise<PagesRead[]> {
    if (window.windows.length === 0) return [];
    return this.db
      .select({
        userId: readingSessions.userId,
        bookId: readingSessions.bookId,
        pages: sql<number>`sum(${readingSessions.pagesRead})::int`,
      })
      .from(readingSessions)
      .where(endedInWindows(window))
      .groupBy(readingSessions.userId, readingSessions.bookId)
      .having(sql`sum(${readingSessions.pagesRead}) > 0`);
  }

  async topBooks(window: RankingWindow): Promise<BookMinutes[]> {
    if (window.limit <= 0) return [];
    const minutes = sql<number>`sum(${readingSessions.countedMinutes})::int`;
    return this.db
      .select({ bookId: readingSessions.bookId, minutes })
      .from(readingSessions)
      .where(
        and(
          isNotNull(readingSessions.endedAt),
          gte(readingSessions.endedAt, window.from.toISOString()),
          lt(readingSessions.endedAt, window.to.toISOString()),
          catalogueBook(readingSessions.bookId),
        ),
      )
      .groupBy(readingSessions.bookId)
      .having(sql`sum(${readingSessions.countedMinutes}) > 0`)
      .orderBy(desc(minutes), asc(readingSessions.bookId))
      .limit(window.limit);
  }
}

/** Finished sessions of the window's readers that ended inside each reader's own window. */
function endedInWindows(window: ActivityWindow): SQL | undefined {
  return and(
    or(
      ...window.windows.map((w) =>
        and(
          eq(readingSessions.userId, w.userId),
          gte(readingSessions.endedAt, w.from.toISOString()),
          w.bookId ? eq(readingSessions.bookId, w.bookId) : undefined,
        ),
      ),
    ),
    window.bookId ? eq(readingSessions.bookId, window.bookId) : undefined,
    isNotNull(readingSessions.endedAt),
    lt(readingSessions.endedAt, window.to.toISOString()),
  );
}
