import { and, asc, count, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { bookSubjects, subjects } from '../../database/schema.js';

type Executor = Pick<NodePgDatabase, 'select'>;

/** How many themes a book carries on the wire; the rarest (most telling) are kept. */
export const MAX_BOOK_THEMES = 10;

/** A book's genres and themes, from its catalogue subjects (F-EXP-06). */
export interface BookSubjectNames {
  genres: string[];
  themes: string[];
}

/**
 * F-EXP-06: the genres and themes of each of these books, in two queries. A genre that more of
 * the book's subjects map to comes first, then by name. Themes are the subjects with no genre,
 * rarest first (highest idf), at most MAX_BOOK_THEMES. A book with neither is missing from the map.
 */
export async function subjectsByBook(
  db: Executor,
  bookIds: readonly string[],
): Promise<Map<string, BookSubjectNames>> {
  const byBook = new Map<string, BookSubjectNames>();
  if (bookIds.length === 0) return byBook;
  const ids = [...new Set(bookIds)];
  const entry = (bookId: string): BookSubjectNames => {
    let names = byBook.get(bookId);
    if (!names) {
      names = { genres: [], themes: [] };
      byBook.set(bookId, names);
    }
    return names;
  };

  // One after the other: inside a transaction both run on the same connection.
  const genreRows = await db
    .select({ bookId: bookSubjects.bookId, genre: subjects.genre, n: count() })
    .from(bookSubjects)
    .innerJoin(subjects, eq(subjects.id, bookSubjects.subjectId))
    .where(
      and(
        inArray(bookSubjects.bookId, ids),
        isNotNull(subjects.genre),
        eq(subjects.isNoise, false),
      ),
    )
    .groupBy(bookSubjects.bookId, subjects.genre)
    .orderBy(desc(count()), asc(subjects.genre));
  for (const { bookId, genre } of genreRows) {
    if (genre) entry(bookId).genres.push(genre);
  }

  const themeRows = await db
    .select({ bookId: bookSubjects.bookId, name: subjects.name })
    .from(bookSubjects)
    .innerJoin(subjects, eq(subjects.id, bookSubjects.subjectId))
    .where(
      and(inArray(bookSubjects.bookId, ids), isNull(subjects.genre), eq(subjects.isNoise, false)),
    )
    .orderBy(desc(subjects.idf), asc(subjects.name));
  for (const { bookId, name } of themeRows) {
    const themes = entry(bookId).themes;
    if (themes.length < MAX_BOOK_THEMES) themes.push(name);
  }
  return byBook;
}
