import { and, asc, eq, gte, isNotNull, lt, lte, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { books, readingSessions, readingStatus, reviews } from '../../../database/schema.js';
import { authorNamesByBook } from '../../book/book-authors-query.js';
import type { UserId } from '../../user/user.js';
import type { RecapBook, RecapSession } from './reading-recap.js';

/** A time window of finished sessions: `from` included, `to` excluded. */
export interface SessionWindow {
  from: Date;
  to: Date;
}

// Read side (CQRS): a recap joins sessions, the library, books and reviews, which does not
// fit one aggregate, so it is served by a query that returns plain views.
export interface RecapQuery {
  /** The reader's finished sessions, all of them or those that ended inside `window`. */
  sessions(userId: UserId, window?: SessionWindow): Promise<RecapSession[]>;
  /** The day (`YYYY-MM-DD`) each book the reader finished was finished on. */
  finishedDays(userId: UserId): Promise<string[]>;
  /** Books finished from `firstDay` to `lastDay` (both included), with the reader's rating. */
  booksFinished(userId: UserId, firstDay: string, lastDay: string): Promise<RecapBook[]>;
}

const FINISHED = 'finished';

export class DrizzleRecapQuery implements RecapQuery {
  constructor(private readonly db: NodePgDatabase) {}

  async sessions(userId: UserId, window?: SessionWindow): Promise<RecapSession[]> {
    const conditions: SQL[] = [
      eq(readingSessions.userId, userId.value),
      isNotNull(readingSessions.endedAt),
    ];
    if (window) {
      conditions.push(
        gte(readingSessions.endedAt, window.from.toISOString()),
        lt(readingSessions.endedAt, window.to.toISOString()),
      );
    }
    const rows = await this.db
      .select({
        endedAt: readingSessions.endedAt,
        countedMinutes: readingSessions.countedMinutes,
        pagesRead: readingSessions.pagesRead,
      })
      .from(readingSessions)
      .where(and(...conditions));
    return rows.map((row) => ({
      endedAt: new Date(row.endedAt!),
      countedMinutes: row.countedMinutes,
      pagesRead: row.pagesRead,
    }));
  }

  async finishedDays(userId: UserId): Promise<string[]> {
    const rows = await this.db
      .select({ finishedOn: readingStatus.finishedOn })
      .from(readingStatus)
      .where(
        and(
          eq(readingStatus.userId, userId.value),
          eq(readingStatus.status, FINISHED),
          isNotNull(readingStatus.finishedOn),
        ),
      );
    return rows.map((row) => row.finishedOn!);
  }

  async booksFinished(userId: UserId, firstDay: string, lastDay: string): Promise<RecapBook[]> {
    const rows = await this.db
      .select({
        id: books.id,
        title: books.title,
        coverUrl: books.coverUrl,
        finishedOn: readingStatus.finishedOn,
        rating: reviews.rating,
      })
      .from(readingStatus)
      .innerJoin(books, eq(books.id, readingStatus.bookId))
      .leftJoin(
        reviews,
        and(eq(reviews.userId, readingStatus.userId), eq(reviews.bookId, readingStatus.bookId)),
      )
      .where(
        and(
          eq(readingStatus.userId, userId.value),
          eq(readingStatus.status, FINISHED),
          gte(readingStatus.finishedOn, firstDay),
          lte(readingStatus.finishedOn, lastDay),
        ),
      )
      .orderBy(asc(readingStatus.finishedOn), asc(books.title));
    const authors = await authorNamesByBook(
      this.db,
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      authors: authors.get(row.id) ?? [],
      coverUrl: row.coverUrl,
      finishedOn: row.finishedOn!,
      rating: row.rating,
    }));
  }
}
