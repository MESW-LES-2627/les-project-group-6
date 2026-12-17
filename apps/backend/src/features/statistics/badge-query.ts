import { asc, desc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { badgeAwards } from '../../database/schema.js';
import type { UserId } from '../user/user.js';

import { readBadgeActivity } from './badge-activity-query.js';
import { BADGES, badgeProgress, type BadgeId } from './badge-rules.js';

export interface EarnedBadge {
  id: BadgeId;
  name: string;
  description: string;
  earnedAt: string;
}

export interface BadgeProgress extends Omit<EarnedBadge, 'earnedAt'> {
  earnedAt: string | null;
  progress: number;
  target: number;
  unit: 'books' | 'days' | 'minutes';
}

export interface BadgeQuery {
  catalogueFor(userId: UserId, currentStreak: number): Promise<BadgeProgress[]>;
  earnedFor(userId: UserId): Promise<EarnedBadge[]>;
}

export class DrizzleBadgeQuery implements BadgeQuery {
  constructor(private readonly db: NodePgDatabase) {}

  async catalogueFor(userId: UserId, currentStreak: number): Promise<BadgeProgress[]> {
    const activity = await readBadgeActivity(this.db, userId);
    const awards = await this.earnedFor(userId);
    const earnedDates = new Map(awards.map(({ id, earnedAt }) => [id, earnedAt]));
    return badgeProgress({ ...activity, streakDays: currentStreak }).map((badge) => ({
      ...badge,
      earnedAt: earnedDates.get(badge.id) ?? null,
    }));
  }

  async earnedFor(userId: UserId): Promise<EarnedBadge[]> {
    const rows = await this.db
      .select({ id: badgeAwards.badgeId, earnedAt: badgeAwards.earnedAt })
      .from(badgeAwards)
      .where(eq(badgeAwards.userId, userId.value))
      .orderBy(desc(badgeAwards.earnedAt), asc(badgeAwards.badgeId));
    return rows.flatMap(({ id, earnedAt }) => {
      if (!Object.hasOwn(BADGES, id)) return [];
      const badgeId = id as BadgeId;
      const { name, description } = BADGES[badgeId];
      return [{ id: badgeId, name, description, earnedAt: earnedAt.toISOString() }];
    });
  }
}
