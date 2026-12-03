import { and, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { readingStatus } from '../../database/schema.js';
import { isoDay } from '../../utils/calendar.js';
import {
  catalogueBook,
  type RankingWindow,
  type ReaderWindow,
} from '../reading-session/reading-activity-query.js';

/**
 * `mostAdded` returns the books tied at the last place, but never more than this many times
 * `limit`: in a small deployment the last place is often "1 reader", which would otherwise
 * be every book added in the window.
 */
export const MOST_ADDED_CEILING_FACTOR = 20;

/** Where one reader is in one book. */
export interface ReaderProgress {
  userId: string;
  currentPage: number;
  finished: boolean;
}

/** A book one reader finished. */
export interface FinishedBook {
  userId: string;
  bookId: string;
}

export interface FinishedWindow {
  /** One start per reader; the reader's finish day must be on or after the day of `from`. */
  windows: readonly ReaderWindow[];
  /** Last day that counts, inclusive, as `YYYY-MM-DD`. */
  endDate: string;
}

/** How many readers added one book to their library. */
export interface BookReaders {
  bookId: string;
  readers: number;
}

/**
 * The published read contract of reading statuses. Other modules (book club
 * progress) ask it where readers are in a book, instead of reading the
 * `reading_status` table and knowing its status values.
 */
export interface ReadingProgressQuery {
  /** Progress of the readers who have the book in their library; the others are left out. */
  progressOf(userIds: readonly string[], bookId: string): Promise<ReaderProgress[]>;

  /**
   * Books ranked by how many readers added them to their library in [from, to). Every
   * book tied at the last place is returned too, so there may be more than `limit` (at most
   * `limit * MOST_ADDED_CEILING_FACTOR`); tied books come in no set order and the caller
   * breaks the ties. Reader-added books are private to their readers (#178) and left out.
   */
  mostAdded(window: RankingWindow): Promise<BookReaders[]>;

  /**
   * Books each reader finished inside their own window, by the `finished_on` day the
   * reader gave (UTC calendar days, both ends inclusive). A book finished on the day
   * the reader joined counts.
   */
  booksFinished(window: FinishedWindow): Promise<FinishedBook[]>;
}

export class DrizzleReadingProgressQuery implements ReadingProgressQuery {
  constructor(private readonly db: NodePgDatabase) {}

  async progressOf(userIds: readonly string[], bookId: string): Promise<ReaderProgress[]> {
    if (userIds.length === 0) return [];
    const rows = await this.db
      .select({
        userId: readingStatus.userId,
        status: readingStatus.status,
        currentPage: readingStatus.currentPage,
      })
      .from(readingStatus)
      .where(and(inArray(readingStatus.userId, [...userIds]), eq(readingStatus.bookId, bookId)));
    return rows.map((row) => ({
      userId: row.userId,
      currentPage: row.currentPage ?? 0,
      finished: row.status === 'finished',
    }));
  }

  async mostAdded(window: RankingWindow): Promise<BookReaders[]> {
    if (window.limit <= 0) return [];
    // Drizzle has no FETCH FIRST ... WITH TIES, so this one query is plain SQL. The outer
    // LIMIT is a hard ceiling: ties beyond it are cut arbitrarily (not by year or title).
    const ceiling = window.limit * MOST_ADDED_CEILING_FACTOR;
    const result = await this.db.execute<{ bookId: string; readers: number }>(sql`
      select "bookId", "readers" from (
        select ${readingStatus.bookId} as "bookId",
               count(distinct ${readingStatus.userId})::int as "readers"
        from ${readingStatus}
        where ${readingStatus.createdAt} >= ${window.from.toISOString()}
          and ${readingStatus.createdAt} < ${window.to.toISOString()}
          and ${catalogueBook(readingStatus.bookId)}
        group by ${readingStatus.bookId}
        order by "readers" desc
        fetch first ${window.limit} rows with ties
      ) as tied
      order by "readers" desc
      limit ${ceiling}`);
    return result.rows.map((row) => ({ bookId: row.bookId, readers: row.readers }));
  }

  async booksFinished(window: FinishedWindow): Promise<FinishedBook[]> {
    if (window.windows.length === 0) return [];
    return this.db
      .select({ userId: readingStatus.userId, bookId: readingStatus.bookId })
      .from(readingStatus)
      .where(
        and(
          eq(readingStatus.status, 'finished'),
          or(
            ...window.windows.map((w) =>
              and(
                eq(readingStatus.userId, w.userId),
                gte(readingStatus.finishedOn, isoDay(w.from)),
                w.bookId ? eq(readingStatus.bookId, w.bookId) : undefined,
              ),
            ),
          ),
          lte(readingStatus.finishedOn, window.endDate),
        ),
      );
  }
}
