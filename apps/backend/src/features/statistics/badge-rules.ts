import { isoDay } from '../../utils/calendar.js';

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

export type BadgeId = keyof typeof BADGES;

export function badgeProgress(activity: BadgeActivity) {
  return (Object.keys(BADGES) as BadgeId[]).map((id) => {
    const { metric, ...badge } = BADGES[id];
    return { id, ...badge, progress: activity[metric] };
  });
}

export function eligibleBadgeIds(activity: BadgeActivity): BadgeId[] {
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
