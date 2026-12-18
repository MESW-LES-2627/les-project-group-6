import { asc, eq, gt } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { badgeAwards, users } from '../../database/schema.js';
import { UserId } from '../user/user.js';
import {
  isActiveBadgeSession,
  readBadgeActivity,
  readCompletedSessionBadgeActivity,
} from './badge-activity-query.js';
import { eligibleBadgeIds, eligibleSecretBadgeIds } from './badge-rules.js';

/** The reader lock serializes badge checks across activity tables and the release backfill. */
function withBadgeReader<T>(
  db: NodePgDatabase,
  userId: UserId,
  work: (tx: NodePgDatabase) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId.value))
      .for('no key update');
    return work(tx);
  });
}

/** Run while holding the reader lock, after the qualifying activity has been written. */
async function awardEligibleBadges(tx: NodePgDatabase, userId: UserId): Promise<number> {
  const eligible = eligibleBadgeIds(await readBadgeActivity(tx, userId)).map((badgeId) => ({
    userId: userId.value,
    badgeId,
  }));
  return insertAwards(tx, eligible);
}

async function insertAwards(
  tx: NodePgDatabase,
  eligible: (typeof badgeAwards.$inferInsert)[],
): Promise<number> {
  if (eligible.length === 0) return 0;
  const inserted = await tx
    .insert(badgeAwards)
    .values(eligible)
    .onConflictDoNothing({ target: [badgeAwards.userId, badgeAwards.badgeId] })
    .returning({ badgeId: badgeAwards.badgeId });
  return inserted.length;
}

export async function saveWithBadgeAwards(
  db: NodePgDatabase,
  userId: UserId,
  save: (tx: NodePgDatabase) => PromiseLike<unknown>,
  completedSessionId?: string,
): Promise<void> {
  await withBadgeReader(db, userId, async (tx) => {
    // Only a persisted active-to-completed transition can unlock a secret.
    const wasActive =
      completedSessionId !== undefined &&
      (await isActiveBadgeSession(tx, userId, completedSessionId));
    await save(tx);
    await awardEligibleBadges(tx, userId);
    if (wasActive && completedSessionId !== undefined) {
      const activity = await readCompletedSessionBadgeActivity(tx, userId, completedSessionId);
      if (activity) {
        await insertAwards(
          tx,
          eligibleSecretBadgeIds(activity).map((badgeId) => ({
            userId: userId.value,
            badgeId,
            earnedAt: activity.endedAt,
          })),
        );
      }
    }
  });
}

export async function backfillBadges(
  db: NodePgDatabase,
): Promise<{ readers: number; awards: number }> {
  let cursor: string | undefined;
  let readers = 0;
  let awards = 0;
  while (true) {
    const batch = await db
      .select({ id: users.id })
      .from(users)
      .where(cursor === undefined ? undefined : gt(users.id, cursor))
      .orderBy(asc(users.id))
      .limit(100);
    if (batch.length === 0) return { readers, awards };

    for (const { id } of batch) {
      const reader = UserId.of(id);
      awards += await withBadgeReader(db, reader, (tx) => awardEligibleBadges(tx, reader));
      readers += 1;
      cursor = id;
    }
  }
}
