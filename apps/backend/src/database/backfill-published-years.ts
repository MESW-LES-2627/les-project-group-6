import process from 'node:process';
import { env } from '../config/env.js';
import { OpenLibraryCatalog } from '../features/book/open-library-catalog.js';
import { backfillPublishedYears } from '../features/book/published-year-backfill.js';
import { DrizzlePublishedYearRepository } from '../features/book/published-year-repository.js';
import { createDb, createPool } from './pool.js';

// `pnpm db:backfill-years`: fills books.published_year (#197) from Open Library, by ISBN-13,
// for the books in DATABASE_URL that have none. Run it once per environment after the
// migration that adds the column; running it again only touches books still without a year.

async function backfill(): Promise<void> {
  console.log('📚 Looking up publication years on Open Library ...');
  const pool = createPool();
  try {
    const counts = await backfillPublishedYears(
      new DrizzlePublishedYearRepository(createDb(pool)),
      new OpenLibraryCatalog({ baseUrl: env.openLibraryUrl, timeoutMs: 10_000 }),
    );
    console.log(
      `✅ updated: ${counts.updated}, not found: ${counts.notFound}, skipped: ${counts.skipped}`,
    );
  } finally {
    await pool.end();
  }
}

backfill().catch((error: unknown) => {
  console.error('❌ Backfill failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
