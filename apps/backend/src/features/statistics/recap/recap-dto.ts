import type { RecapKind } from './recap-period.js';
import type { ReadingRecap, RecapBadge, RecapBook } from './reading-recap.js';

export type RecapBookDto = RecapBook;
export type RecapBadgeDto = RecapBadge;

/** `GET /me/recaps/:period`: one monthly or yearly recap (F-RET-01). */
export interface RecapDto {
  /** `2026-11` for a month, `2026` for a year */
  period: string;
  kind: RecapKind;
  firstDay: string;
  lastDay: string;
  /** Nothing was read: show a "fresh start" message instead of zeros. */
  freshStart: boolean;
  /** Oldest first. */
  booksFinished: RecapBookDto[];
  pagesRead: number;
  countedMinutes: number;
  /** Days whose sessions add up to 5+ counted minutes, the streak's rule. */
  readingDays: number;
  /** Those days (`YYYY-MM-DD`), oldest first, for the month's calendar or the year's months. */
  readingDates: string[];
  /** Longest run of consecutive reading days inside the period. */
  longestStreak: number;
  longestSessionMinutes: number;
  /** One decimal; null when no finished book was rated. */
  averageRating: number | null;
  topRatedBook: RecapBookDto | null;
  /** Challenges that ended in the period with the reader in them. */
  challengesJoined: number;
  /** Of those, the ones the reader won (top score above 0, ties included). */
  challengesWon: number;
  badges: RecapBadgeDto[];
}

/** One entry of `GET /me/recaps`. */
export interface RecapSummaryDto {
  period: string;
  kind: RecapKind;
  booksFinished: number;
  countedMinutes: number;
  freshStart: boolean;
}

/** `GET /me/recaps`: the recaps that are ready, newest first. */
export interface RecapListDto {
  monthly: RecapSummaryDto[];
  yearly: RecapSummaryDto[];
}

export function toRecapDto(recap: ReadingRecap): RecapDto {
  return {
    period: recap.period.key,
    kind: recap.period.kind,
    firstDay: recap.period.firstDay,
    lastDay: recap.period.lastDay,
    freshStart: recap.freshStart,
    booksFinished: [...recap.booksFinished],
    pagesRead: recap.pagesRead,
    countedMinutes: recap.countedMinutes,
    readingDays: recap.readingDays,
    readingDates: [...recap.readingDates],
    longestStreak: recap.longestStreak,
    longestSessionMinutes: recap.longestSessionMinutes,
    averageRating: recap.averageRating,
    topRatedBook: recap.topRatedBook,
    challengesJoined: recap.challengesJoined,
    challengesWon: recap.challengesWon,
    badges: [...recap.badges],
  };
}
