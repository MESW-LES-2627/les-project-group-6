import type { FeatureVector } from './feature-vector.js';

export type FeatureKind = 'genre' | 'theme' | 'author';

/** What a feature is called on screen: "Fantasy", "dragons", "J.R.R. Tolkien". */
export interface FeatureLabel {
  kind: FeatureKind;
  label: string;
}

export interface Candidate {
  bookId: string;
  vector: FeatureVector;
}

export interface ScoredCandidate {
  bookId: string;
  /** Cosine similarity with the reader's profile, in (0, 1]. */
  score: number;
  /** Up to two features the book shares with the reader, the strongest first. */
  reasons: FeatureLabel[];
}

const MAX_REASONS = 2;

/**
 * Domain service (F-EXP-06), pure: ranks candidate books by the cosine similarity of their
 * TF-IDF feature vector with the reader's profile vector. Books with nothing in common
 * (score 0) are left out.
 */
export class RecommendationScorer {
  rank(
    profile: FeatureVector,
    candidates: readonly Candidate[],
    labels: ReadonlyMap<string, FeatureLabel>,
  ): ScoredCandidate[] {
    return candidates
      .map(({ bookId, vector }) => ({
        bookId,
        score: profile.cosine(vector),
        reasons: this.reasons(profile, vector, labels),
      }))
      .filter((c) => c.score > 0)
      .sort((a, b) => b.score - a.score || a.bookId.localeCompare(b.bookId));
  }

  private reasons(
    profile: FeatureVector,
    candidate: FeatureVector,
    labels: ReadonlyMap<string, FeatureLabel>,
  ): FeatureLabel[] {
    return [...candidate.entries()]
      .map(([key, weight]) => ({ key, contribution: weight * profile.get(key) }))
      .filter((c) => c.contribution > 0 && labels.has(c.key))
      .sort((a, b) => b.contribution - a.contribution || a.key.localeCompare(b.key))
      .slice(0, MAX_REASONS)
      .map((c) => labels.get(c.key)!);
  }
}
