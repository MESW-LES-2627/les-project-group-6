import { DAY_MS, isoDay } from '../../utils/calendar.js';

export interface BadgeActivity {
  booksFinished: number;
  streakDays: number;
  countedMinutes: number;
  longestSession: number;
  clubBooksFinished: number;
}

export const BADGES = {
  'first-book': {
    name: 'First Book',
    description: 'Finish one book.',
    unit: 'books',
    metric: 'booksFinished',
    target: 1,
  },
  'ten-books': {
    name: 'Ten Books',
    description: 'Finish ten books.',
    unit: 'books',
    metric: 'booksFinished',
    target: 10,
  },
  'week-warrior': {
    name: 'Week Warrior',
    description: 'Reach a seven-day reading streak.',
    unit: 'days',
    metric: 'streakDays',
    target: 7,
  },
  'month-master': {
    name: 'Month Master',
    description: 'Reach a thirty-day reading streak.',
    unit: 'days',
    metric: 'streakDays',
    target: 30,
  },
  'thousand-minutes': {
    name: 'Thousand Minutes',
    description: 'Read for 1,000 counted minutes.',
    unit: 'minutes',
    metric: 'countedMinutes',
    target: 1000,
  },
  marathon: {
    name: 'Marathon',
    description: 'Complete one three-hour reading session.',
    unit: 'minutes',
    metric: 'longestSession',
    target: 180,
  },
  'group-reader': {
    name: 'Group Reader',
    description: 'Finish the book of a book club round while taking part in it.',
    unit: 'books',
    metric: 'clubBooksFinished',
    target: 1,
  },
} as const;

function badgeIconUrl(drawing: string): string {
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#6f1d1b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${drawing}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(icon)}`;
}

export const SECRET_BADGES = {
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

export type VisibleBadgeId = keyof typeof BADGES;
export type SecretBadgeId = keyof typeof SECRET_BADGES;
export type BadgeId = VisibleBadgeId | SecretBadgeId;

export interface CompletedSessionBadgeActivity {
  endedAt: Date;
  timezone: string;
  previousEnd: Date | null;
}

export function eligibleSecretBadgeIds(activity: CompletedSessionBadgeActivity): SecretBadgeId[] {
  const { endedAt, timezone, previousEnd } = activity;
  const eligible: SecretBadgeId[] = [];
  try {
    const hour = Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hour: 'numeric',
        hourCycle: 'h23',
      }).format(endedAt),
    );
    if (hour < 4) eligible.push('night-reader');
    else if (hour < 6) eligible.push('early-bird');
  } catch (error) {
    // Older timezone data can be unsupported by this runtime. Comeback uses instants.
    if (!(error instanceof RangeError)) throw error;
  }
  if (previousEnd && endedAt.getTime() - previousEnd.getTime() >= 30 * DAY_MS) {
    eligible.push('comeback');
  }
  return eligible;
}

export function badgeProgress(activity: BadgeActivity) {
  return (Object.keys(BADGES) as VisibleBadgeId[]).map((id) => {
    const { metric, ...badge } = BADGES[id];
    return { id, ...badge, progress: activity[metric] };
  });
}

export function eligibleBadgeIds(activity: BadgeActivity): VisibleBadgeId[] {
  return badgeProgress(activity)
    .filter(({ progress, target }) => progress >= target)
    .map(({ id }) => id);
}

export interface FinishedBadgeBook {
  bookId: string;
  finishedOn: string | null;
  updatedAt: string;
}

export interface BadgeClubRound {
  bookId: string;
  start: string;
  deadline: string;
  joinedAt: string;
}

export function finishedClubBook(
  finishedBooks: readonly FinishedBadgeBook[],
  rounds: readonly BadgeClubRound[],
): boolean {
  const finishes = new Map(
    finishedBooks.map(({ bookId, finishedOn, updatedAt }) => [
      bookId,
      finishedOn ?? isoDay(new Date(updatedAt)),
    ]),
  );
  return rounds.some(({ bookId, start, deadline, joinedAt }) => {
    const finish = finishes.get(bookId);
    return (
      finish !== undefined &&
      finish >= start &&
      finish >= isoDay(new Date(joinedAt)) &&
      finish <= deadline
    );
  });
}
