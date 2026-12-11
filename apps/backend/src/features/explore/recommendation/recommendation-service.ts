import { BookId, type Book } from '../../book/book.js';
import type { IBookRepository } from '../../book/book-repository.js';
import { UserId } from '../../user/user.js';
import type { ExploreService } from '../explore-service.js';
import type { BookFeature, BookFeatureQuery } from './book-feature-query.js';
import { FeatureVector } from './feature-vector.js';
import type { ReaderTasteQuery } from './reader-taste-query.js';
import { RecommendationScorer, type FeatureLabel } from './recommendation-scorer.js';
import {
  CANDIDATE_LIMIT,
  FOR_YOU_SIZE,
  MIN_TASTE_BOOKS,
  TYPE_FACTOR,
  tasteWeight,
} from './taste.js';

export interface ForYouItem {
  book: Book;
  /** Cosine similarity with the reader's taste; 0 for a fallback book. */
  score: number;
  reasons: FeatureLabel[];
}

export interface ForYou {
  /** `fallback`: the reader likes too few books yet, so these are trending books. */
  source: 'personal' | 'fallback';
  items: ForYouItem[];
}

/**
 * Application service for the For you row (F-EXP-06): builds the reader's taste profile from
 * the books they liked, scores the candidate books against it and returns the best ten, or
 * the trending list when there is not enough to go on.
 */
export class RecommendationService {
  constructor(
    private readonly taste: ReaderTasteQuery,
    private readonly features: BookFeatureQuery,
    private readonly books: IBookRepository,
    private readonly explore: ExploreService,
    private readonly scorer = new RecommendationScorer(),
  ) {}

  async forYou(rawUserId: unknown): Promise<ForYou> {
    const userId = UserId.of(rawUserId).value;
    const library = await this.taste.booksOf(userId);
    const liked = library.flatMap((b) => {
      const weight = tasteWeight(b.status, b.rating);
      return weight > 0 ? [{ bookId: b.bookId, weight }] : [];
    });
    if (liked.length < MIN_TASTE_BOOKS) return this.fallback(library);

    const likedIds = liked.map((b) => b.bookId);
    const candidateIds = await this.features.candidates(userId, likedIds, CANDIDATE_LIMIT);
    if (candidateIds.length === 0) return this.fallback(library);

    const rows = await this.features.featuresOf([...likedIds, ...candidateIds]);
    const vectors = vectorsByBook(rows);
    const labels = new Map(rows.map((r) => [r.key, { kind: r.kind, label: r.label }] as const));
    const profile = liked.reduce(
      (sum, b) => sum.add((vectors.get(b.bookId) ?? FeatureVector.empty()).scale(b.weight)),
      FeatureVector.empty(),
    );
    const ranked = this.scorer
      .rank(
        profile,
        candidateIds.map((bookId) => ({
          bookId,
          vector: vectors.get(bookId) ?? FeatureVector.empty(),
        })),
        labels,
      )
      .slice(0, FOR_YOU_SIZE);
    if (ranked.length === 0) return this.fallback(library);

    const byId = new Map(
      (await this.books.findByIds(ranked.map((r) => BookId.of(r.bookId)))).map((b) => [
        b.id.value,
        b,
      ]),
    );
    const items = ranked.flatMap((r) => {
      const book = byId.get(r.bookId);
      return book ? [{ book, score: r.score, reasons: r.reasons }] : [];
    });
    return { source: 'personal', items };
  }

  // Trending books the reader does not have yet; random picks while nothing is trending.
  private async fallback(library: readonly { bookId: string }[]): Promise<ForYou> {
    const owned = new Set(library.map((b) => b.bookId));
    const { trending, suggestions } = await this.explore.overview();
    const books = trending.length > 0 ? trending.map((r) => r.book) : suggestions;
    return {
      source: 'fallback',
      items: books
        .filter((book) => !owned.has(book.id.value))
        .map((book) => ({ book, score: 0, reasons: [] })),
    };
  }
}

/** Each book's TF-IDF vector: idf times the weight of the feature's kind. */
function vectorsByBook(rows: readonly BookFeature[]): Map<string, FeatureVector> {
  const entries = new Map<string, [string, number][]>();
  for (const row of rows) {
    const list = entries.get(row.bookId) ?? [];
    list.push([row.key, row.idf * TYPE_FACTOR[row.kind]]);
    entries.set(row.bookId, list);
  }
  return new Map([...entries].map(([bookId, list]) => [bookId, FeatureVector.of(list)]));
}
