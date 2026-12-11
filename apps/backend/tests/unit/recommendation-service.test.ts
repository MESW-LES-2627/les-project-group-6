// @req F-EXP-06
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Book } from '../../src/features/book/book.js';
import type { ExploreService } from '../../src/features/explore/explore-service.js';
import type {
  BookFeature,
  BookFeatureQuery,
} from '../../src/features/explore/recommendation/book-feature-query.js';
import type {
  ReaderTasteQuery,
  TasteBook,
} from '../../src/features/explore/recommendation/reader-taste-query.js';
import { RecommendationService } from '../../src/features/explore/recommendation/recommendation-service.js';
import { tasteWeight } from '../../src/features/explore/recommendation/taste.js';
import { InMemoryBookRepository } from '../helpers/in-memory-repositories.js';

const USER_ID = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a41';

describe('tasteWeight', () => {
  test('a rating decides, then the reading status', () => {
    assert.equal(tasteWeight('finished', 5), 1);
    assert.equal(tasteWeight('finished', 4), 0.8);
    assert.equal(tasteWeight('finished', 3), 0.3);
    assert.equal(tasteWeight('finished', 2), 0);
    assert.equal(tasteWeight('finished', 1), 0);
    assert.equal(tasteWeight('finished', null), 0.5);
    assert.equal(tasteWeight('in-progress', null), 0.4);
    assert.equal(tasteWeight('not-started', null), 0);
    assert.equal(tasteWeight('did-not-finish', null), 0);
  });
});

class FakeTaste implements ReaderTasteQuery {
  constructor(private readonly books: TasteBook[]) {}
  async booksOf(): Promise<TasteBook[]> {
    return this.books;
  }
}

class FakeFeatures implements BookFeatureQuery {
  constructor(
    private readonly rows: BookFeature[],
    private readonly candidateIds: string[],
  ) {}
  async featuresOf(ids: readonly string[]): Promise<BookFeature[]> {
    return this.rows.filter((r) => ids.includes(r.bookId));
  }
  async candidates(): Promise<string[]> {
    return this.candidateIds;
  }
}

const fakeExplore = (trending: Book[]) =>
  ({
    overview: async () => ({
      mostReadThisWeek: [],
      trending: trending.map((book) => ({ book, score: 1 })),
      suggestions: [],
    }),
  }) as unknown as ExploreService;

const feature = (bookId: string, key: string, idf = 1): BookFeature => ({
  bookId,
  key,
  kind: key.startsWith('a:') ? 'author' : key.startsWith('g:') ? 'genre' : 'theme',
  label: key.slice(2),
  idf,
});

describe('RecommendationService.forYou', () => {
  test('falls back to trending books the reader does not have, below 3 liked books', async () => {
    const books = new InMemoryBookRepository();
    const owned = Book.create({ title: 'Owned' });
    const hot = Book.create({ title: 'Hot' });
    const service = new RecommendationService(
      new FakeTaste([
        { bookId: owned.id.value, status: 'finished', rating: 5 },
        { bookId: 'x', status: 'not-started', rating: null },
      ]),
      new FakeFeatures([], []),
      books,
      fakeExplore([owned, hot]),
    );

    const result = await service.forYou(USER_ID);

    assert.equal(result.source, 'fallback');
    assert.deepEqual(
      result.items.map((i) => i.book.title.value),
      ['Hot'],
    );
  });

  test('ranks candidates by similarity to the liked books, with reasons', async () => {
    const books = new InMemoryBookRepository();
    const [l1, l2, l3, close, far] = ['L1', 'L2', 'L3', 'Close', 'Far'].map((title) =>
      Book.create({ title }),
    );
    for (const b of [l1, l2, l3, close, far]) await books.save(b!);
    const rows = [
      feature(l1!.id.value, 't:dragons', 3),
      feature(l2!.id.value, 't:dragons', 3),
      feature(l3!.id.value, 'g:Fantasy', 0.2),
      feature(close!.id.value, 't:dragons', 3),
      feature(far!.id.value, 'g:Fantasy', 0.2),
    ];
    const service = new RecommendationService(
      new FakeTaste(
        [l1, l2, l3].map((b) => ({ bookId: b!.id.value, status: 'finished', rating: 5 })),
      ),
      new FakeFeatures(rows, [far!.id.value, close!.id.value]),
      books,
      fakeExplore([]),
    );

    const result = await service.forYou(USER_ID);

    assert.equal(result.source, 'personal');
    assert.deepEqual(
      result.items.map((i) => i.book.title.value),
      ['Close', 'Far'],
    );
    assert.deepEqual(result.items[0]!.reasons, [{ kind: 'theme', label: 'dragons' }]);
    assert.ok(result.items[0]!.score > result.items[1]!.score);
  });

  test('falls back when no candidate shares anything', async () => {
    const liked = ['a', 'b', 'c'].map((id) => ({
      bookId: id,
      status: 'finished' as const,
      rating: null,
    }));
    const service = new RecommendationService(
      new FakeTaste(liked),
      new FakeFeatures([], []),
      new InMemoryBookRepository(),
      fakeExplore([]),
    );

    assert.equal((await service.forYou(USER_ID)).source, 'fallback');
  });
});
