import { and, asc, count, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { bookSubjects, subjects } from '../../database/schema.js';

type Executor = Pick<NodePgDatabase, 'select'>;

/**
 * F-EXP-06: the genres of each of these books, in one query. A genre that more of the book's
 * subjects map to comes first, then by name; a book without genres is missing from the map.
 */
export async function genresByBook(
  db: Executor,
  bookIds: readonly string[],
): Promise<Map<string, string[]>> {
  const byBook = new Map<string, string[]>();
  if (bookIds.length === 0) return byBook;
  const rows = await db
    .select({ bookId: bookSubjects.bookId, genre: subjects.genre, n: count() })
    .from(bookSubjects)
    .innerJoin(subjects, eq(subjects.id, bookSubjects.subjectId))
    .where(
      and(
        inArray(bookSubjects.bookId, [...new Set(bookIds)]),
        isNotNull(subjects.genre),
        eq(subjects.isNoise, false),
      ),
    )
    .groupBy(bookSubjects.bookId, subjects.genre)
    .orderBy(desc(count()), asc(subjects.genre));
  for (const { bookId, genre } of rows) {
    if (genre) byBook.set(bookId, [...(byBook.get(bookId) ?? []), genre]);
  }
  return byBook;
}
