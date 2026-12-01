// @req F-EXP-04
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Book } from '../../src/features/book/book.js';
import { backfillPublishedYears } from '../../src/features/book/published-year-backfill.js';
import { DrizzlePublishedYearRepository } from '../../src/features/book/published-year-repository.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const DUNE = '9780441172719';
const EMMA = '9780141439587';

describe('DrizzlePublishedYearRepository Integration', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const books = new DrizzleBookRepository(db);
  const store = new DrizzlePublishedYearRepository(db);
  // Open Library stand-in: never the real API in tests.
  const lookup = {
    asked: [] as string[],
    async publishedYearOf(isbn13: string): Promise<number | null> {
      this.asked.push(isbn13);
      return isbn13 === DUNE ? 1965 : null;
    },
  };
  const options = { sleep: async () => {}, logger: { warn: () => {} } };

  beforeEach(async () => {
    await truncateTables(pool, ['books']);
    lookup.asked = [];
  });

  after(async () => {
    await truncateTables(pool, ['books']);
    await pool.end();
  });

  test('lists only the books with no year', async () => {
    const dune = Book.create({ title: 'Dune', isbn13: DUNE });
    const diary = Book.create({ title: 'Diary' });
    await books.save(dune);
    await books.save(diary);
    await books.save(Book.create({ title: 'Emma', isbn13: EMMA, publishedYear: 1815 }));

    const found = await store.booksWithoutYear();

    assert.deepEqual(
      found.map((b) => [b.id, b.isbn13]).sort(),
      [
        [dune.id.value, DUNE],
        [diary.id.value, null],
      ].sort(),
    );
  });

  test('does not overwrite a year set meanwhile', async () => {
    const emma = Book.create({ title: 'Emma', isbn13: EMMA, publishedYear: 1815 });
    await books.save(emma);

    await store.setPublishedYear(emma.id.value, 2000);

    assert.equal((await books.findById(emma.id))?.publishedYear, 1815);
  });

  test('fills the years once and a second run changes nothing', async () => {
    const dune = Book.create({ title: 'Dune', isbn13: DUNE });
    const emma = Book.create({ title: 'Emma', isbn13: EMMA });
    await books.save(dune);
    await books.save(emma);
    await books.save(Book.create({ title: 'Diary' }));

    const first = await backfillPublishedYears(store, lookup, options);
    const second = await backfillPublishedYears(store, lookup, options);

    assert.deepEqual(first, { updated: 1, notFound: 1, skipped: 1, stoppedEarly: false });
    assert.deepEqual(second, { updated: 0, notFound: 1, skipped: 1, stoppedEarly: false });
    assert.equal((await books.findById(dune.id))?.publishedYear, 1965);
    assert.equal((await books.findById(emma.id))?.publishedYear, null);
    assert.deepEqual(lookup.asked.sort(), [DUNE, EMMA, EMMA].sort());
  });
});
