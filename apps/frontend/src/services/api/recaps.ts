// The reader's monthly recaps (F-RET-01): the months that are over, each told as a story.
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

export interface ApiRecap {
  /** `2026-11` */
  period: string;
  kind: 'month';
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
  /** Longest run of consecutive reading days inside the month. */
  longestStreak: number;
  longestSessionMinutes: number;
  /** One decimal; null when no finished book was rated. */
  averageRating: number | null;
  topRatedBook: ApiRecapBook | null;
  challengesWon: number;
  badges: ApiRecapBadge[];
}

export interface ApiRecapSummary {
  period: string;
  kind: 'month';
  booksFinished: number;
  countedMinutes: number;
  freshStart: boolean;
}

export interface ApiRecapList {
  /** Newest first; the current month is never in it. */
  monthly: ApiRecapSummary[];
}

/** The recaps that are ready, newest first. */
export async function getRecaps(): Promise<ApiRecapList> {
  return getJson<ApiRecapList>('/me/recaps', 'Failed to load your recaps');
}

/** One month's recap (`2026-11`); 404 while the month is not over. */
export async function getRecap(period: string): Promise<ApiRecap> {
  return getJson<ApiRecap>(`/me/recaps/${id(period)}`, 'Failed to load this recap');
}
