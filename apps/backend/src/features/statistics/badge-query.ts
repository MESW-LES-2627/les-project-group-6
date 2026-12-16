import { and, asc, desc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { badgeAwards, readerBadgeEligibility } from '../../database/schema.js';
import type { UserId } from '../user/user.js';

const BADGES = {
  'first-book': { name: 'First Book', description: 'Finish one book.', unit: 'books' },
  'ten-books': { name: 'Ten Books', description: 'Finish ten books.', unit: 'books' },
  'week-warrior': {
    name: 'Week Warrior',
    description: 'Reach a seven-day reading streak.',
    unit: 'days',
  },
  'month-master': {
    name: 'Month Master',
    description: 'Reach a thirty-day reading streak.',
    unit: 'days',
  },
  'thousand-minutes': {
    name: 'Thousand Minutes',
    description: 'Read for 1,000 counted minutes.',
    unit: 'minutes',
  },
  marathon: {
    name: 'Marathon',
    description: 'Complete one three-hour reading session.',
    unit: 'minutes',
  },
  'group-reader': {
    name: 'Group Reader',
    description: 'Finish the book of a book club round while taking part in it.',
    unit: 'books',
  },
} as const;

type BadgeId = keyof typeof BADGES;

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
    const progress = readerBadgeEligibility;
    const rows = await this.db
      .select({
        id: progress.badgeId,
        progress: progress.progress,
        target: progress.target,
        earnedAt: badgeAwards.earnedAt,
      })
      .from(progress)
      .leftJoin(
        badgeAwards,
        and(eq(badgeAwards.userId, progress.userId), eq(badgeAwards.badgeId, progress.badgeId)),
      )
      .where(eq(progress.userId, userId.value));
    const byId = new Map(rows.map((row) => [row.id, row]));
    return (Object.keys(BADGES) as BadgeId[]).flatMap((id) => {
      const row = byId.get(id);
      if (!row) return [];
      const badge = BADGES[id];
      return [
        {
          id,
          ...badge,
          progress: badge.unit === 'days' ? currentStreak : row.progress,
          target: row.target,
          earnedAt: row.earnedAt?.toISOString() ?? null,
        },
      ];
    });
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
