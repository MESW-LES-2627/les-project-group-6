import { and, asc, eq, inArray, isNotNull, notExists, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { books, bookSubjects, subjects } from '../../database/schema.js';
import { publicBook } from './book-visibility-query.js';
import { pickSubjects } from './genre-map.js';

/** A catalogue book that has no subjects yet. */
export interface BookWithoutSubjects {
  id: string;
  isbn13: string;
}

/** Port: where the subjects of books are kept (F-EXP-06). */
export interface SubjectStore {
  /**
   * Classifies these raw catalogue subjects and links the first non-noise ones to the book.
   * Running it again with the same subjects changes nothing.
   */
  linkSubjects(bookId: string, raw: readonly string[]): Promise<void>;
  /** Catalogue books with an ISBN-13 and no subjects, oldest first (for the backfill). */
  booksWithoutSubjects(): Promise<BookWithoutSubjects[]>;
  /** Sets every subject's idf to ln(catalogue books / catalogue books with the subject). */
  recomputeIdf(): Promise<void>;
}

export class DrizzleSubjectRepository implements SubjectStore {
  constructor(private readonly db: NodePgDatabase) {}

  async linkSubjects(bookId: string, raw: readonly string[]): Promise<void> {
    const picked = pickSubjects(raw);
    if (picked.length === 0) return;
    await this.db.transaction(async (tx) => {
      await tx
        .insert(subjects)
        .values(picked.map(({ name, genre, isNoise }) => ({ name, genre, isNoise })))
        .onConflictDoNothing({ target: subjects.name });
      const ids = await tx
        .select({ id: subjects.id })
        .from(subjects)
        .where(
          inArray(
            subjects.name,
            picked.map((s) => s.name),
          ),
        );
      await tx
        .insert(bookSubjects)
        .values(ids.map(({ id }) => ({ bookId, subjectId: id })))
        .onConflictDoNothing();
    });
  }

  async booksWithoutSubjects(): Promise<BookWithoutSubjects[]> {
    const rows = await this.db
      .select({ id: books.id, isbn13: books.isbn13 })
      .from(books)
      .where(
        and(
          publicBook(),
          isNotNull(books.isbn13),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(bookSubjects)
              .where(eq(bookSubjects.bookId, books.id)),
          ),
        ),
      )
      .orderBy(asc(books.createdAt), asc(books.id));
    return rows.map((row) => ({ id: row.id, isbn13: row.isbn13! }));
  }

  // One statement; a subject no catalogue book has gets 0, so it never weighs anything.
  async recomputeIdf(): Promise<void> {
    await this.db.execute(sql`
      UPDATE subjects s
      SET idf = COALESCE(ln(n.total::double precision / NULLIF(d.df, 0)), 0)
      FROM (SELECT count(*) AS total FROM books WHERE NOT is_community_added) n,
           (SELECT s2.id, count(b.id) AS df
              FROM subjects s2
              LEFT JOIN book_subjects bs ON bs.subject_id = s2.id
              LEFT JOIN books b ON b.id = bs.book_id AND NOT b.is_community_added
             GROUP BY s2.id) d
      WHERE d.id = s.id`);
  }
}
