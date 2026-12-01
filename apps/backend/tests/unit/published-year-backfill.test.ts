// @req F-EXP-04
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  backfillPublishedYears,
  type BookWithoutYear,
  type PublishedYearLookup,
  type PublishedYearStore,
} from '../../src/features/book/published-year-backfill.js';

class FakeStore implements PublishedYearStore {
  readonly years = new Map<string, number | null>();
  readonly isbns = new Map<string, string | null>();

  add(id: string, isbn13: string | null, year: number | null = null): void {
    this.isbns.set(id, isbn13);
    this.years.set(id, year);
  }

  async booksWithoutYear(): Promise<BookWithoutYear[]> {
    return [...this.years]
      .filter(([, year]) => year === null)
      .map(([id]) => ({ id, isbn13: this.isbns.get(id) ?? null }));
  }

  async setPublishedYear(bookId: string, year: number): Promise<void> {
    this.years.set(bookId, year);
  }
}

/** Open Library stand-in: a year per ISBN, `'fail'` to throw like a failed request. */
class FakeLookup implements PublishedYearLookup {
  readonly asked: string[] = [];
  constructor(private readonly years: Record<string, number | null | 'fail'>) {}

  async publishedYearOf(isbn13: string): Promise<number | null> {
    this.asked.push(isbn13);
    const year = this.years[isbn13] ?? null;
    if (year === 'fail') throw new Error('HTTP 503');
    return year;
  }
}

const DUNE = '9780441172719';
const EMMA = '9780141439587';
const CIRCE = '9780316556347';

function run(store: PublishedYearStore, lookup: PublishedYearLookup, pauses: number[] = []) {
  return backfillPublishedYears(store, lookup, {
    sleep: async (ms) => void pauses.push(ms),
    logger: { warn: () => {} },
  });
}

describe('backfillPublishedYears', () => {
  test('saves the year found, and counts books not found and skipped', async () => {
    const store = new FakeStore();
    store.add('dune', DUNE);
    store.add('emma', EMMA);
    store.add('circe', CIRCE);
    store.add('diary', null);
    store.add('beloved', '9781400033416', 1987);
    const lookup = new FakeLookup({ [DUNE]: 1965, [EMMA]: null, [CIRCE]: 'fail' });

    const counts = await run(store, lookup);

    assert.deepEqual(counts, { updated: 1, notFound: 1, skipped: 2, stoppedEarly: false });
    assert.equal(store.years.get('dune'), 1965);
    assert.equal(store.years.get('emma'), null);
    assert.equal(store.years.get('circe'), null);
    // A book that already has a year and a book without an ISBN are never looked up.
    assert.deepEqual(lookup.asked.sort(), [CIRCE, DUNE, EMMA].sort());
  });

  test('asks one ISBN at a time with a 1 second pause between requests', async () => {
    const store = new FakeStore();
    store.add('dune', DUNE);
    store.add('emma', EMMA);
    store.add('circe', CIRCE);
    store.add('diary', null);
    const pauses: number[] = [];

    await run(store, new FakeLookup({ [DUNE]: 1965 }), pauses);

    assert.deepEqual(pauses, [1000, 1000]);
  });

  test('a second run only asks for the books still without a year', async () => {
    const store = new FakeStore();
    store.add('dune', DUNE);
    store.add('emma', EMMA);
    const lookup = new FakeLookup({ [DUNE]: 1965, [EMMA]: null });
    await run(store, lookup);
    lookup.asked.length = 0;

    const counts = await run(store, lookup);

    assert.deepEqual(counts, { updated: 0, notFound: 1, skipped: 0, stoppedEarly: false });
    assert.deepEqual(lookup.asked, [EMMA]);
  });

  test('does nothing when every book has a year', async () => {
    const store = new FakeStore();
    store.add('dune', DUNE, 1965);
    const lookup = new FakeLookup({});

    assert.deepEqual(await run(store, lookup), {
      updated: 0,
      notFound: 0,
      skipped: 0,
      stoppedEarly: false,
    });
    assert.deepEqual(lookup.asked, []);
  });

  test('stops after 5 failed requests in a row and says so', async () => {
    const store = new FakeStore();
    const isbns = [
      '9780000000002',
      '9780000000019',
      '9780000000026',
      '9780000000033',
      '9780000000040',
      '9780000000057',
      '9780000000064',
    ];
    isbns.forEach((isbn, i) => store.add(`book-${i}`, isbn));
    const lookup = new FakeLookup(Object.fromEntries(isbns.map((isbn) => [isbn, 'fail'])));

    const counts = await run(store, lookup);

    assert.deepEqual(counts, { updated: 0, notFound: 0, skipped: 5, stoppedEarly: true });
    assert.equal(lookup.asked.length, 5);
  });

  test('a success resets the count of failures in a row', async () => {
    const store = new FakeStore();
    const years: Record<string, number | 'fail'> = {};
    for (let i = 0; i < 9; i++) {
      const isbn = `978000000${String(i).padStart(4, '0')}`;
      store.add(`book-${i}`, isbn);
      years[isbn] = i === 4 ? 1965 : 'fail';
    }
    const lookup = new FakeLookup(years);

    const counts = await run(store, lookup);

    assert.deepEqual(counts, { updated: 1, notFound: 0, skipped: 8, stoppedEarly: false });
    assert.equal(lookup.asked.length, 9);
  });
});
