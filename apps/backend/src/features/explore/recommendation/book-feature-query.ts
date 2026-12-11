import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FeatureKind } from './recommendation-scorer.js';

/** One feature of one book, with its idf over the catalogue. */
export interface BookFeature {
  bookId: string;
  /** `g:<genre>`, `t:<subjectId>` or `a:<authorId>`. */
  key: string;
  kind: FeatureKind;
  label: string;
  idf: number;
}

/** Read contract (F-EXP-06) over book_subjects, subjects and book_authors. */
export interface BookFeatureQuery {
  featuresOf(bookIds: readonly string[]): Promise<BookFeature[]>;
  /**
   * Up to `limit` catalogue books that share a theme, genre or author with `likedBookIds`
   * and are not in the reader's library, the ones sharing most first.
   */
  candidates(userId: string, likedBookIds: readonly string[], limit: number): Promise<string[]>;
}

/** The ids as a Postgres uuid[] literal; they are valid UUIDs from the database. */
const uuidArray = (ids: readonly string[]) => sql`${`{${ids.join(',')}}`}::uuid[]`;

export class DrizzleBookFeatureQuery implements BookFeatureQuery {
  constructor(private readonly db: NodePgDatabase) {}

  async featuresOf(bookIds: readonly string[]): Promise<BookFeature[]> {
    if (bookIds.length === 0) return [];
    // Genre and author idf use the same formula as subjects.idf: ln(N / df), N = catalogue books.
    const result = await this.db.execute<{
      book_id: string;
      key: string;
      kind: FeatureKind;
      label: string;
      idf: number;
    }>(sql`
      WITH n AS (SELECT greatest(count(*), 1)::double precision AS total
                   FROM books WHERE NOT is_community_added),
      genre_df AS (
        SELECT s.genre, count(DISTINCT bs.book_id) AS df
          FROM book_subjects bs JOIN subjects s ON s.id = bs.subject_id
         WHERE s.genre IS NOT NULL AND NOT s.is_noise
         GROUP BY s.genre),
      wanted AS (SELECT unnest(${uuidArray(bookIds)}) AS id)
      SELECT bs.book_id, 't:' || s.id AS key, 'theme' AS kind, s.name AS label, s.idf
        FROM book_subjects bs
        JOIN wanted w ON w.id = bs.book_id
        JOIN subjects s ON s.id = bs.subject_id
       WHERE s.genre IS NULL AND NOT s.is_noise
      UNION ALL
      SELECT DISTINCT bs.book_id, 'g:' || s.genre, 'genre', s.genre,
             ln((SELECT total FROM n) / greatest(g.df, 1))
        FROM book_subjects bs
        JOIN wanted w ON w.id = bs.book_id
        JOIN subjects s ON s.id = bs.subject_id
        JOIN genre_df g ON g.genre = s.genre
       WHERE NOT s.is_noise
      UNION ALL
      SELECT ba.book_id, 'a:' || a.id, 'author', a.name,
             ln((SELECT total FROM n) / greatest(
               (SELECT count(*) FROM book_authors x JOIN books b ON b.id = x.book_id
                 WHERE x.author_id = a.id AND NOT b.is_community_added), 1))
        FROM book_authors ba
        JOIN wanted w ON w.id = ba.book_id
        JOIN authors a ON a.id = ba.author_id`);
    return result.rows.map((row) => ({
      bookId: row.book_id,
      key: row.key,
      kind: row.kind,
      label: row.label,
      idf: Math.max(0, Number(row.idf)),
    }));
  }

  async candidates(
    userId: string,
    likedBookIds: readonly string[],
    limit: number,
  ): Promise<string[]> {
    if (likedBookIds.length === 0 || limit <= 0) return [];
    // A shared author counts most, then a shared theme, then a shared genre.
    const result = await this.db.execute<{ id: string }>(sql`
      WITH liked AS (SELECT unnest(${uuidArray(likedBookIds)}) AS id),
      liked_subjects AS (
        SELECT DISTINCT bs.subject_id, s.genre
          FROM book_subjects bs
          JOIN liked l ON l.id = bs.book_id
          JOIN subjects s ON s.id = bs.subject_id
         WHERE NOT s.is_noise),
      liked_authors AS (
        SELECT DISTINCT ba.author_id FROM book_authors ba JOIN liked l ON l.id = ba.book_id),
      hits AS (
        SELECT bs.book_id, 2 AS w
          FROM book_subjects bs JOIN liked_subjects ls ON ls.subject_id = bs.subject_id
         WHERE ls.genre IS NULL
        UNION ALL
        SELECT bs.book_id, 1
          FROM book_subjects bs JOIN subjects s ON s.id = bs.subject_id
         WHERE NOT s.is_noise
           AND s.genre IN (SELECT genre FROM liked_subjects WHERE genre IS NOT NULL)
        UNION ALL
        SELECT ba.book_id, 3
          FROM book_authors ba JOIN liked_authors la ON la.author_id = ba.author_id)
      SELECT h.book_id AS id
        FROM hits h
        JOIN books b ON b.id = h.book_id
       WHERE NOT b.is_community_added
         AND NOT EXISTS (SELECT 1 FROM reading_status rs
                          WHERE rs.book_id = b.id AND rs.user_id = ${userId})
       GROUP BY h.book_id
       ORDER BY sum(h.w) DESC, h.book_id
       LIMIT ${limit}`);
    return result.rows.map((row) => row.id);
  }
}
