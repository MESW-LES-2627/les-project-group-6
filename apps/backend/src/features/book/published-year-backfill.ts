// One-off fill of `books.published_year` for books saved before the column existed (#197).
// Run with `pnpm --filter @bookmarked/backend db:backfill-years`, once per environment.

/** A book with no publication year yet. */
export interface BookWithoutYear {
  id: string;
  isbn13: string | null;
}

/** Where the backfill reads and writes the years. */
export interface PublishedYearStore {
  booksWithoutYear(): Promise<BookWithoutYear[]>;
  setPublishedYear(bookId: string, year: number): Promise<void>;
}

/** Outside catalogue asked for one year at a time (Open Library). */
export interface PublishedYearLookup {
  /** The year, or null when it is unknown; throws when the catalogue cannot be reached. */
  publishedYearOf(isbn13: string): Promise<number | null>;
}

export interface BackfillCounts {
  /** Books that got a year. */
  updated: number;
  /** Books the catalogue has no year for. */
  notFound: number;
  /** Books with no ISBN-13, or whose lookup failed; a later run tries the failed ones again. */
  skipped: number;
  /**
   * True when the run stopped after `MAX_FAILURES_IN_A_ROW` failed requests (Open Library
   * down or rate limiting); the books not reached are in no count. Run it again later.
   */
  stoppedEarly: boolean;
}

export interface BackfillOptions {
  /** Pause between two requests, to stay polite to Open Library. */
  pauseMs?: number;
  sleep?: (ms: number) => Promise<void>;
  logger?: Pick<Console, 'warn'>;
}

const PAUSE_MS = 1000;
/** After this many failed requests in a row the run stops instead of hammering the API. */
export const MAX_FAILURES_IN_A_ROW = 5;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Asks the catalogue for the year of every book that has an ISBN-13 and no year, one request
 * at a time, and saves the years found. Running it again only touches books still without one.
 */
export async function backfillPublishedYears(
  store: PublishedYearStore,
  lookup: PublishedYearLookup,
  options: BackfillOptions = {},
): Promise<BackfillCounts> {
  const pauseMs = options.pauseMs ?? PAUSE_MS;
  const sleep = options.sleep ?? wait;
  const logger = options.logger ?? console;
  const counts: BackfillCounts = { updated: 0, notFound: 0, skipped: 0, stoppedEarly: false };

  let asked = 0;
  let failuresInARow = 0;
  for (const book of await store.booksWithoutYear()) {
    if (!book.isbn13) {
      counts.skipped++;
      continue;
    }
    if (asked++ > 0) await sleep(pauseMs);
    let year: number | null;
    try {
      year = await lookup.publishedYearOf(book.isbn13);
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
    if (year === null) {
      counts.notFound++;
      continue;
    }
    await store.setPublishedYear(book.id, year);
    counts.updated++;
  }
  return counts;
}
