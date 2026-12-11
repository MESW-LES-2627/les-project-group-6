import { and, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { readingStatus, reviews } from '../../../database/schema.js';
import type { ReadingStatusType } from '../../reading-status/reading-state.js';

/** One book of the reader's library, with their rating when they gave one. */
export interface TasteBook {
  bookId: string;
  status: ReadingStatusType;
  rating: number | null;
}

/** Read contract (F-EXP-06): what the reader has in their library and how they rated it. */
export interface ReaderTasteQuery {
  booksOf(userId: string): Promise<TasteBook[]>;
}

export class DrizzleReaderTasteQuery implements ReaderTasteQuery {
  constructor(private readonly db: NodePgDatabase) {}

  async booksOf(userId: string): Promise<TasteBook[]> {
    const rows = await this.db
      .select({
        bookId: readingStatus.bookId,
        status: readingStatus.status,
        rating: reviews.rating,
      })
      .from(readingStatus)
      .leftJoin(
        reviews,
        and(eq(reviews.userId, readingStatus.userId), eq(reviews.bookId, readingStatus.bookId)),
      )
      .where(eq(readingStatus.userId, userId));
    return rows.map((row) => ({ ...row, status: row.status as ReadingStatusType }));
  }
}
