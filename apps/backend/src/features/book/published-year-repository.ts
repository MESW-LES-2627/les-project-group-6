import { and, asc, eq, isNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { books } from '../../database/schema.js';
import type { BookWithoutYear, PublishedYearStore } from './published-year-backfill.js';

/** The books table as the store of the publication-year backfill (#197). */
export class DrizzlePublishedYearRepository implements PublishedYearStore {
  constructor(private readonly db: NodePgDatabase) {}

  async booksWithoutYear(): Promise<BookWithoutYear[]> {
    return this.db
      .select({ id: books.id, isbn13: books.isbn13 })
      .from(books)
      .where(isNull(books.publishedYear))
      .orderBy(asc(books.createdAt), asc(books.id));
  }

  // Never overwrites a year set meanwhile (by a reader or an import).
  async setPublishedYear(bookId: string, year: number): Promise<void> {
    await this.db
      .update(books)
      .set({ publishedYear: year })
      .where(and(eq(books.id, bookId), isNull(books.publishedYear)));
  }
}
