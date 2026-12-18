import { isoDayInTimezone, nextIsoDay } from '../../../utils/calendar.js';
import { dayMinutesCountForStreak } from '../streak-rules.js';
import type { ChallengeTally } from './recap-ports.js';
import { RecapPeriod, type RecapKind } from './recap-period.js';

/** A finished reading session, as a recap reads it. */
export interface RecapSession {
  endedAt: Date;
  countedMinutes: number;
  pagesRead: number;
}

/** A book the reader finished in the period, with their rating when they gave one. */
export interface RecapBook {
  id: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
  /** ISO day (`YYYY-MM-DD`). */
  finishedOn: string;
  /** 1 to 5, or null when the reader did not rate it. */
  rating: number | null;
}

/** A badge earned in the period (F-GAM-01). */
export interface RecapBadge {
  id: string;
  name: string;
  /** ISO day (`YYYY-MM-DD`). */
  earnedOn: string;
}

/** Everything a recap is built from. */
export interface RecapFacts {
  period: RecapPeriod;
  /** The reader's timezone: it decides on which day each session counts. */
  timezone: string;
  /** Finished sessions; the ones that ended outside the period are ignored. */
  sessions: readonly RecapSession[];
  booksFinished: readonly RecapBook[];
  /** The challenges that ended in the period: taken part in, and won. */
  challenges: ChallengeTally;
  badges: readonly RecapBadge[];
}

/** What a month or a year added up to, as the list of recaps shows it. */
export interface RecapTotals {
  booksFinished: number;
  countedMinutes: number;
  pagesRead: number;
}

/** A period with nothing read: no book finished, no minutes and no pages. */
export function isFreshStart(totals: RecapTotals): boolean {
  return totals.booksFinished === 0 && totals.countedMinutes === 0 && totals.pagesRead === 0;
}

/** The longest run of consecutive days among `days` (ISO days, in any order). */
export function longestRun(days: Iterable<string>): number {
  const sorted = [...new Set(days)].sort();
  let longest = 0;
  let run = 0;
  sorted.forEach((day, i) => {
    run = i > 0 && nextIsoDay(sorted[i - 1]!) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  return longest;
}

/**
 * Books finished, counted minutes and pages per month (`YYYY-MM`) or per year (`YYYY`), for
 * the list of recaps. Sessions count in the period they ended in, in the reader's timezone.
 */
export function periodTotals(
  sessions: readonly RecapSession[],
  finishedDays: readonly string[],
  timezone: string,
  kind: RecapKind = 'month',
): Map<string, RecapTotals> {
  const totals = new Map<string, RecapTotals>();
  const of = (key: string): RecapTotals => {
    const found = totals.get(key) ?? { booksFinished: 0, countedMinutes: 0, pagesRead: 0 };
    totals.set(key, found);
    return found;
  };
  for (const session of sessions) {
    const day = isoDayInTimezone(session.endedAt, timezone);
    const period = of(RecapPeriod.containing(day, kind).key);
    period.countedMinutes += session.countedMinutes;
    period.pagesRead += session.pagesRead;
  }
  for (const day of finishedDays) of(RecapPeriod.containing(day, kind).key).booksFinished += 1;
  return totals;
}

/** Highest rating first; on a tie the book finished last, then by title. */
function byRating(a: RecapBook, b: RecapBook): number {
  return (
    (b.rating ?? 0) - (a.rating ?? 0) ||
    b.finishedOn.localeCompare(a.finishedOn) ||
    a.title.localeCompare(b.title)
  );
}

/**
 * The monthly or yearly recap of a reader's reading (F-RET-01), built from what they read
 * in the period. A day counts as a reading day with the streak's rule: its sessions add up to
 * 5+ counted minutes (`dayMinutesCountForStreak`). The longest streak is the longest run
 * of reading days inside the period. Ratings are those of the books finished in it.
 */
export class ReadingRecap {
  private constructor(
    readonly period: RecapPeriod,
    /** Oldest first. */
    readonly booksFinished: readonly RecapBook[],
    readonly countedMinutes: number,
    readonly pagesRead: number,
    /** The reading days (`YYYY-MM-DD`), oldest first. */
    readonly readingDates: readonly string[],
    readonly longestStreak: number,
    readonly longestSessionMinutes: number,
    /** Rounded to one decimal; null when no finished book was rated. */
    readonly averageRating: number | null,
    readonly topRatedBook: RecapBook | null,
    /** Challenges that ended in the period with the reader in them. */
    readonly challengesJoined: number,
    readonly challengesWon: number,
    readonly badges: readonly RecapBadge[],
  ) {}

  static from(facts: RecapFacts): ReadingRecap {
    const { period, timezone } = facts;
    const minutesByDay = new Map<string, number>();
    let countedMinutes = 0;
    let pagesRead = 0;
    let longestSessionMinutes = 0;
    for (const session of facts.sessions) {
      const day = isoDayInTimezone(session.endedAt, timezone);
      if (!period.contains(day)) continue;
      minutesByDay.set(day, (minutesByDay.get(day) ?? 0) + session.countedMinutes);
      countedMinutes += session.countedMinutes;
      pagesRead += session.pagesRead;
      longestSessionMinutes = Math.max(longestSessionMinutes, session.countedMinutes);
    }
    const readingDays = [...minutesByDay]
      .filter(([, minutes]) => dayMinutesCountForStreak(minutes))
      .map(([day]) => day)
      .sort();

    const books = facts.booksFinished
      .filter((book) => period.contains(book.finishedOn))
      .sort((a, b) => a.finishedOn.localeCompare(b.finishedOn) || a.title.localeCompare(b.title));
    const rated = books.filter((book) => book.rating !== null);
    const averageRating =
      rated.length === 0
        ? null
        : Math.round((rated.reduce((sum, book) => sum + book.rating!, 0) / rated.length) * 10) / 10;

    return new ReadingRecap(
      period,
      books,
      countedMinutes,
      pagesRead,
      readingDays,
      longestRun(readingDays),
      longestSessionMinutes,
      averageRating,
      [...rated].sort(byRating)[0] ?? null,
      facts.challenges.joined,
      facts.challenges.won,
      [...facts.badges].sort((a, b) => a.earnedOn.localeCompare(b.earnedOn)),
    );
  }

  /** How many days counted as reading days. */
  get readingDays(): number {
    return this.readingDates.length;
  }

  /** Nothing was read: the recap shows a "fresh start" message instead of zeros. */
  get freshStart(): boolean {
    return isFreshStart({
      booksFinished: this.booksFinished.length,
      countedMinutes: this.countedMinutes,
      pagesRead: this.pagesRead,
    });
  }
}
