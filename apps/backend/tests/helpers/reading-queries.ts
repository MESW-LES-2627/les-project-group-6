import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { ClubProgressQuery } from '../../src/features/groups/book-club/club-progress-query.js';
import {
  StandingsQuery,
  createScoreStrategies,
  type ReadingSources,
} from '../../src/features/groups/challenge/standings-query.js';
import { DrizzleReadingActivityQuery } from '../../src/features/reading/session/reading-activity-query.js';
import { DrizzleReadingProgressQuery } from '../../src/features/reading/status/reading-progress-query.js';

/** The Drizzle reading ports, wired as `server.ts` does. */
export const drizzleReadingSources = (db: NodePgDatabase): ReadingSources => ({
  activity: new DrizzleReadingActivityQuery(db),
  progress: new DrizzleReadingProgressQuery(db),
});

/** The challenge leaderboard on the real database, with every scoring strategy. */
export const drizzleStandingsQuery = (db: NodePgDatabase): StandingsQuery =>
  new StandingsQuery(db, createScoreStrategies(db, drizzleReadingSources(db)));

/** A book club round's progress on the real database. */
export const drizzleClubProgressQuery = (db: NodePgDatabase): ClubProgressQuery => {
  const { activity, progress } = drizzleReadingSources(db);
  return new ClubProgressQuery(db, activity, progress);
};
