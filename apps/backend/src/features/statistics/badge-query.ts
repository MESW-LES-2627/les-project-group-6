import { asc, desc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { badgeAwards } from '../../database/schema.js';
import type { UserId } from '../user/user.js';

import { readBadgeActivity } from './badge-activity-query.js';
import { BADGES, SECRET_BADGES, badgeProgress, type BadgeId } from './badge-rules.js';

const ALL_BADGES = { ...BADGES, ...SECRET_BADGES };

export interface EarnedBadge {
  id: BadgeId;
  name: string;
  description: string;
  earnedAt: string;
  icon?: string;
  iconUrl?: string;
}

export interface BadgeProgress extends Omit<EarnedBadge, 'earnedAt'> {
  earnedAt: string | null;
  progress: number;
  target: number;
  unit: 'books' | 'days' | 'minutes' | 'sessions';
}

export interface SecretBadgePlaceholder {
  /** Opaque key for a locked card. */
  id: string;
  name: '???';
  earnedAt: null;
}

export type BadgeCatalogueEntry = BadgeProgress | SecretBadgePlaceholder;

export interface BadgeQuery {
  catalogueFor(userId: UserId, currentStreak: number): Promise<BadgeCatalogueEntry[]>;
  earnedFor(userId: UserId): Promise<EarnedBadge[]>;
}

export class DrizzleBadgeQuery implements BadgeQuery {
  constructor(private readonly db: NodePgDatabase) {}

  async catalogueFor(userId: UserId, currentStreak: number): Promise<BadgeCatalogueEntry[]> {
    const activity = await readBadgeActivity(this.db, userId);
    const awards = await this.earnedFor(userId);
    const earned = new Map<string, EarnedBadge>(awards.map((award) => [award.id, award]));
    const visible = badgeProgress({ ...activity, streakDays: currentStreak }).map((badge) => ({
      ...badge,
      earnedAt: earned.get(badge.id)?.earnedAt ?? null,
    }));
    const secret = Object.entries(SECRET_BADGES).map(([id, { slotId }]): BadgeCatalogueEntry => {
      const award = earned.get(id);
      return award
        ? { ...award, progress: 1, target: 1, unit: 'sessions' }
        : { id: slotId, name: '???', earnedAt: null };
    });
    return [...visible, ...secret];
  }

  async earnedFor(userId: UserId): Promise<EarnedBadge[]> {
    const rows = await this.db
      .select({ id: badgeAwards.badgeId, earnedAt: badgeAwards.earnedAt })
      .from(badgeAwards)
      .where(eq(badgeAwards.userId, userId.value))
      .orderBy(desc(badgeAwards.earnedAt), asc(badgeAwards.badgeId));
    return rows.flatMap(({ id, earnedAt }) => {
      if (!Object.hasOwn(ALL_BADGES, id)) return [];
      const badgeId = id as BadgeId;
      const badge = ALL_BADGES[badgeId];
      return [
        {
          id: badgeId,
          name: badge.name,
          description: badge.description,
          earnedAt: earnedAt.toISOString(),
          ...('icon' in badge ? { icon: badge.icon, iconUrl: badge.iconUrl } : {}),
        },
      ];
    });
  }
}
