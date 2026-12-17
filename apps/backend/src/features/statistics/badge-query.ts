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

function badgeIconUrl(drawing: string): string {
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#6f1d1b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${drawing}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(icon)}`;
}

const SECRET_BADGES = {
  'night-reader': {
    name: 'Night Reader',
    description: 'Finish a timed reading session from 00:00 until 04:00 in your timezone.',
    icon: 'moon',
    iconUrl: badgeIconUrl('<path d="M20.9 13.35A9 9 0 0 1 10.65 3.1a9 9 0 1 0 10.25 10.25Z"/>'),
    slotId: '09554f6e-03b6-4d66-81b4-90216348174e',
  },
  'early-bird': {
    name: 'Early Bird',
    description: 'Finish a timed reading session from 04:00 until 06:00 in your timezone.',
    icon: 'sunrise',
    iconUrl: badgeIconUrl(
      '<path d="M2 19h20M6 22h12M7 16a5 5 0 0 1 10 0M12 3v6m-3-3 3-3 3 3M4 11l2 2m14-2-2 2"/>',
    ),
    slotId: '542ea6b2-70b5-47f5-bdc5-6a87a5a30cae',
  },
  comeback: {
    name: 'Comeback',
    description: 'Finish a timed reading session at least 30 days after your previous one ended.',
    icon: 'history',
    iconUrl: badgeIconUrl('<path d="M3 12a9 9 0 1 1 2.64 6.36M3 5v7h7m2-4v4l3 2"/>'),
    slotId: '06aff4c7-af1a-4155-b3aa-e7c8effc65d3',
  },
} as const;

const ALL_BADGES = { ...BADGES, ...SECRET_BADGES };
type BadgeId = keyof typeof ALL_BADGES;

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
    const progress = readerBadgeEligibility;
    const [rows, awards] = await Promise.all([
      this.db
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
        .where(eq(progress.userId, userId.value)),
      this.earnedFor(userId),
    ]);
    const byId = new Map(rows.map((row) => [row.id, row]));
    const visible = (Object.keys(BADGES) as (keyof typeof BADGES)[]).flatMap((id) => {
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
    const earned = new Map<string, EarnedBadge>(awards.map((award) => [award.id, award]));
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
