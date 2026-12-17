import process from 'node:process';
import { backfillBadges } from '../features/statistics/badge-award-repository.js';
import { databaseTarget } from './database-target.js';
import { createDb, createPool } from './pool.js';

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  const target = databaseTarget(url);
  console.log(`Backfilling reading badges in ${target}`);
  const pool = createPool(url);
  try {
    const { readers, awards } = await backfillBadges(createDb(pool));
    console.log(`Checked ${readers} readers and added ${awards} awards.`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error('Badge backfill failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
