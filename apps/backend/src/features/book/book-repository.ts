import { and, eq, exists, inArray, notExists, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  authors,
  bookAuthors,
  bookClubProposals,
  bookClubRounds,
  books,
  groupBooks,
  member,
  readingStatus,
} from '../../database/schema.js';
import { bookMatch, folded, withWordSimilarityThreshold } from '../../database/text-search.js';
import { authorNamesByBook } from './book-authors-query.js';
import type { UserId } from '../user/user.js';
import { Book, BookId, BookTitle, Isbn13, PageCount } from './book.js';

export interface IBookRepository {
  findById(id: BookId): Promise<Book | null>;
  /**
   * #178: the book if `viewer` may see it: a catalogue book, or a reader-added book that is
   * in their library or approved for one of their groups. Otherwise null, as if it did not exist.
   */
  findVisibleTo(id: BookId, viewer: UserId): Promise<Book | null>;
  /**
   * F-EXP-01: books whose title or author looks like `query` (small typos,
   * missing accents) or whose ISBN starts with its digits, best match first.
   * Reader-added books are private (#178) and never match.
   */
  search(query: string, limit: number): Promise<Book[]>;
  /** The books that exist among these ids, in no particular order. */
  findByIds(ids: readonly BookId[]): Promise<Book[]>;
  findByIsbn(isbn: Isbn13): Promise<Book | null>;
  /** The books that exist among these ISBN-13s, in no particular order. */
  findByIsbns(isbns: readonly Isbn13[]): Promise<Book[]>;
  /**
   * Saves a new book with its authors (an author with the same name is reused). If another
   * book already has this ISBN-13, nothing is written and that book is returned instead.
   */
  saveWithAuthors(book: Book, authorNames: readonly string[]): Promise<Book>;
  /** Up to `limit` catalogue books picked at random; reader-added books are never picked (#178). */
  random(limit: number): Promise<Book[]>;
  save(book: Book): Promise<void>;
  delete(id: BookId): Promise<boolean>;
  /**
   * #178: deletes a reader-added book once no reader has it in their library. A book a book
   * club uses (a round or a vote proposal) is kept. True when the book was deleted.
   */
  deleteIfUnshelvedCommunityBook(id: BookId): Promise<boolean>;
}

type BookRow = typeof books.$inferSelect;

// Data Mapper: the only place that knows both the books row and the Book entity.
function toDomain(row: BookRow, authorNames: readonly string[] = []): Book {
  return Book.reconstitute({
    id: BookId.of(row.id),
    title: BookTitle.of(row.title),
    description: row.description,
    isbn13: row.isbn13 ? Isbn13.of(row.isbn13) : null,
    pageCount: row.pageCount != null ? PageCount.of(row.pageCount) : null,
    coverUrl: row.coverUrl,
    publishedYear: row.publishedYear,
    isCommunityAdded: row.isCommunityAdded,
    createdAt: row.createdAt ? new Date(row.createdAt) : new Date(),
    authors: authorNames,
  });
}

/** The books of these rows with their authors (one extra query for all of them). */
async function withAuthors(
  db: Parameters<typeof authorNamesByBook>[0],
  rows: readonly BookRow[],
): Promise<Book[]> {
  const names = await authorNamesByBook(
    db,
    rows.map((row) => row.id),
  );
  return rows.map((row) => toDomain(row, names.get(row.id)));
}

function toRow(book: Book): typeof books.$inferInsert {
  return {
    id: book.id.value,
    title: book.title.value,
    description: book.description,
    isbn13: book.isbn13?.value ?? null,
    pageCount: book.pageCount?.value ?? null,
    coverUrl: book.coverUrl,
    publishedYear: book.publishedYear,
    isCommunityAdded: book.isCommunityAdded,
    createdAt: book.createdAt.toISOString(),
  };
}

export class DrizzleBookRepository implements IBookRepository {
  constructor(private readonly db: NodePgDatabase) {}

  async findById(id: BookId): Promise<Book | null> {
    const rows = await this.db.select().from(books).where(eq(books.id, id.value)).limit(1);
    return (await withAuthors(this.db, rows))[0] ?? null;
  }

  async findVisibleTo(id: BookId, viewer: UserId): Promise<Book | null> {
    const rows = await this.db
      .select()
      .from(books)
      .where(
        and(
          eq(books.id, id.value),
          or(
            eq(books.isCommunityAdded, false),
            exists(
              this.db
                .select({ one: sql`1` })
                .from(readingStatus)
                .where(
                  and(eq(readingStatus.bookId, books.id), eq(readingStatus.userId, viewer.value)),
                ),
            ),
            exists(
              this.db
                .select({ one: sql`1` })
                .from(groupBooks)
                .innerJoin(member, eq(member.groupId, groupBooks.groupId))
                .where(
                  and(
                    eq(groupBooks.bookId, books.id),
                    eq(groupBooks.status, 'approved'),
                    eq(member.userId, viewer.value),
                  ),
                ),
            ),
          ),
        ),
      )
      .limit(1);
    return (await withAuthors(this.db, rows))[0] ?? null;
  }

  async search(query: string, limit: number): Promise<Book[]> {
    const text = query.trim();
    if (!text || limit <= 0) return [];

    const { ids, order } = bookMatch(text);
    return withWordSimilarityThreshold(this.db, async (tx) => {
      const rows = await tx
        .select()
        .from(books)
        .where(and(sql`${books.id} in (${ids})`, eq(books.isCommunityAdded, false)))
        .orderBy(...order)
        .limit(limit);
      return withAuthors(tx, rows);
    });
  }

  async findByIds(ids: readonly BookId[]): Promise<Book[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select()
      .from(books)
      .where(
        inArray(
          books.id,
          ids.map((id) => id.value),
        ),
      );
    return withAuthors(this.db, rows);
  }

  async findByIsbn(isbn: Isbn13): Promise<Book | null> {
    const rows = await this.db.select().from(books).where(eq(books.isbn13, isbn.value)).limit(1);
    return (await withAuthors(this.db, rows))[0] ?? null;
  }

  async findByIsbns(isbns: readonly Isbn13[]): Promise<Book[]> {
    if (isbns.length === 0) return [];
    const rows = await this.db
      .select()
      .from(books)
      .where(
        inArray(
          books.isbn13,
          isbns.map((isbn) => isbn.value),
        ),
      );
    return withAuthors(this.db, rows);
  }

  async saveWithAuthors(book: Book, authorNames: readonly string[]): Promise<Book> {
    return this.db.transaction(async (tx) => {
      // ON CONFLICT on the ISBN-13 makes two searches importing the same book at once safe.
      const inserted = await tx
        .insert(books)
        .values(toRow(book))
        .onConflictDoNothing({ target: books.isbn13 })
        .returning();
      if (inserted.length === 0) {
        const existing = await tx
          .select()
          .from(books)
          .where(eq(books.isbn13, book.isbn13!.value))
          .limit(1);
        return (await withAuthors(tx, existing))[0]!;
      }

      const names = [...new Set(authorNames.map((n) => n.trim()).filter(Boolean))];
      for (const name of names) {
        // The unique index on folded(name) makes concurrent imports safe (#143):
        // insert, and on conflict reuse the row the other import created.
        const insertedAuthor = await tx
          .insert(authors)
          .values({ name })
          .onConflictDoNothing()
          .returning({ id: authors.id });
        const authorId =
          insertedAuthor[0]?.id ??
          (
            await tx
              .select({ id: authors.id })
              .from(authors)
              .where(sql`${folded(authors.name)} = ${folded(sql`${name}::text`)}`)
              .limit(1)
          )[0]!.id;
        await tx
          .insert(bookAuthors)
          .values({ bookId: book.id.value, authorId })
          .onConflictDoNothing();
      }
      return toDomain(
        inserted[0]!,
        [...names].sort((a, b) => a.localeCompare(b)),
      );
    });
  }

  async random(limit: number): Promise<Book[]> {
    if (limit <= 0) return [];
    const rows = await this.db
      .select()
      .from(books)
      .where(eq(books.isCommunityAdded, false))
      .orderBy(sql`random()`)
      .limit(limit);
    return withAuthors(this.db, rows);
  }

  async save(book: Book): Promise<void> {
    const row = toRow(book);
    await this.db
      .insert(books)
      .values(row)
      .onConflictDoUpdate({
        target: books.id,
        set: {
          title: row.title,
          description: row.description,
          isbn13: row.isbn13,
          pageCount: row.pageCount,
          coverUrl: row.coverUrl,
          publishedYear: row.publishedYear,
          isCommunityAdded: row.isCommunityAdded,
        },
      });
  }

  async delete(id: BookId): Promise<boolean> {
    const deleted = await this.db
      .delete(books)
      .where(eq(books.id, id.value))
      .returning({ id: books.id });
    return deleted.length > 0;
  }

  async deleteIfUnshelvedCommunityBook(id: BookId): Promise<boolean> {
    // One statement, so a reader shelving the book at the same moment cannot be lost.
    const deleted = await this.db
      .delete(books)
      .where(
        and(
          eq(books.id, id.value),
          eq(books.isCommunityAdded, true),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(readingStatus)
              .where(eq(readingStatus.bookId, books.id)),
          ),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(bookClubRounds)
              .where(eq(bookClubRounds.bookId, books.id)),
          ),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(bookClubProposals)
              .where(eq(bookClubProposals.bookId, books.id)),
          ),
        ),
      )
      .returning({ id: books.id });
    return deleted.length > 0;
  }
}
