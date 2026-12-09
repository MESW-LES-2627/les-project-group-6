import type { ReadingStatusType } from '../../reading-status/reading-state.js';
import type { FeatureKind } from './recommendation-scorer.js';

// F-EXP-06 (#218): the constants of the For you recommender.

/** How much a feature kind counts, on top of its idf; equal, so authors do not crowd the row. */
export const TYPE_FACTOR: Readonly<Record<FeatureKind, number>> = {
  genre: 1,
  theme: 1,
  author: 1,
};
/** Below this many books the reader likes, the row shows trending books instead. */
export const MIN_TASTE_BOOKS = 3;
/** How many candidate books are scored at most. */
export const CANDIDATE_LIMIT = 500;
/** How many books the row shows. */
export const FOR_YOU_SIZE = 12;

const BY_RATING: Readonly<Record<number, number>> = { 5: 1, 4: 0.8, 3: 0.3, 2: 0, 1: 0 };

/**
 * How much one book of the reader's library says about their taste, from 0 to 1. A rating
 * decides it when there is one; otherwise a finished book counts more than one in progress,
 * and a book not started or dropped says nothing.
 */
export function tasteWeight(status: ReadingStatusType, rating: number | null): number {
  if (rating !== null) return BY_RATING[rating] ?? 0;
  if (status === 'finished') return 0.5;
  if (status === 'in-progress') return 0.4;
  return 0;
}
