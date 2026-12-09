// F-EXP-06 (#218): fills the subjects of catalogue books saved before subjects were stored.
// Run with `pnpm --filter @bookmarked/backend db:backfill-subjects`; running it again only
// touches books still without subjects. It recomputes the subjects' idf at the end.
import { MAX_FAILURES_IN_A_ROW, type BackfillCounts } from './published-year-backfill.js';
import type { SubjectStore } from './subject-repository.js';

/** Outside catalogue asked for one book's subjects at a time (Open Library). */
export interface SubjectLookup {
  /** The subjects, empty when unknown; throws when the catalogue cannot be reached. */
  subjectsOf(isbn13: string): Promise<string[]>;
}

export interface SubjectBackfillOptions {
  pauseMs?: number;
  sleep?: (ms: number) => Promise<void>;
  logger?: Pick<Console, 'warn'>;
}

const PAUSE_MS = 1000;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function backfillSubjects(
  store: SubjectStore,
  lookup: SubjectLookup,
  options: SubjectBackfillOptions = {},
): Promise<BackfillCounts> {
  const pauseMs = options.pauseMs ?? PAUSE_MS;
  const sleep = options.sleep ?? wait;
  const logger = options.logger ?? console;
  const counts: BackfillCounts = { updated: 0, notFound: 0, skipped: 0, stoppedEarly: false };

  let failuresInARow = 0;
  for (const [index, book] of (await store.booksWithoutSubjects()).entries()) {
    if (index > 0) await sleep(pauseMs);
    let found: string[];
    try {
      found = await lookup.subjectsOf(book.isbn13);
    } catch (error) {
      logger.warn(`Could not look up ${book.isbn13}: ${String(error)}`);
      counts.skipped++;
      if (++failuresInARow >= MAX_FAILURES_IN_A_ROW) {
        counts.stoppedEarly = true;
        break;
      }
      continue;
    }
    failuresInARow = 0;
    if (found.length === 0) {
      counts.notFound++;
      continue;
    }
    await store.linkSubjects(book.id, found);
    counts.updated++;
  }
  // The weights change with every new book, so they are recomputed even after a partial run.
  await store.recomputeIdf();
  return counts;
}
