// The reader's monthly and yearly recaps (F-RET-01): the periods that are over, each told as a story.
import { getJson, id } from './http';

export interface ApiRecapBook {
  id: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
  /** YYYY-MM-DD */
  finishedOn: string;
  /** 1 to 5, or null when the reader did not rate it. */
  rating: number | null;
}

export interface ApiRecapBadge {
  id: string;
  name: string;
  /** YYYY-MM-DD */
  earnedOn: string;
}

export type ApiRecapKind = 'month' | 'year';

export interface ApiRecap {
  /** `2026-11` for a month, `2026` for a year */
  period: string;
  kind: ApiRecapKind;
  /** YYYY-MM-DD */
  firstDay: string;
  /** YYYY-MM-DD */
  lastDay: string;
  /** Nothing was read: show a "fresh start" message instead of zeros. */
  freshStart: boolean;
  /** Oldest first. */
  booksFinished: ApiRecapBook[];
  pagesRead: number;
  countedMinutes: number;
  /** Days whose sessions add up to 5+ counted minutes, the streak's rule. */
  readingDays: number;
  /** Those days (YYYY-MM-DD), oldest first. */
  readingDates: string[];
  /** Longest run of consecutive reading days inside the period. */
  longestStreak: number;
  longestSessionMinutes: number;
  /** One decimal; null when no finished book was rated. */
  averageRating: number | null;
  topRatedBook: ApiRecapBook | null;
  /** Challenges that ended in the period with the reader in them. */
  challengesJoined: number;
  /** Of those, the ones the reader won. */
  challengesWon: number;
  badges: ApiRecapBadge[];
}

export interface ApiRecapSummary {
  period: string;
  kind: ApiRecapKind;
  booksFinished: number;
  countedMinutes: number;
  freshStart: boolean;
}

export interface ApiRecapList {
  /** Newest first; the current month is never in it. */
  monthly: ApiRecapSummary[];
  /** Newest first; the current year is never in it. */
  yearly: ApiRecapSummary[];
}

/** The recaps that are ready, newest first. */
export async function getRecaps(): Promise<ApiRecapList> {
  return getJson<ApiRecapList>('/me/recaps', 'Failed to load your recaps');
}

/** One month's (`2026-11`) or year's (`2026`) recap; 404 while the period is not over. */
export async function getRecap(period: string): Promise<ApiRecap> {
  return getJson<ApiRecap>(`/me/recaps/${id(period)}`, 'Failed to load this recap');
}
