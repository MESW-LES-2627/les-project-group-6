// @req F-EXP-01
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import type { BookCatalog, CatalogBook } from '../../src/features/book/book-catalog.js';
import { CachedBookCatalog } from '../../src/features/book/cached-book-catalog.js';

const DUNE: CatalogBook = {
  title: 'Dune',
  isbn13: '9780441172719',
  authors: ['Frank Herbert'],
  description: null,
  pageCount: 412,
  coverUrl: null,
  publishedYear: 1965,
  subjects: [],
};

/** A catalogue that answers from a list and counts the searches it receives. */
function countingCatalog(answer: CatalogBook[]): BookCatalog & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async search(query: string) {
      calls.push(query);
      return answer;
    },
  };
}

describe('CachedBookCatalog', () => {
  test('serves the same query from the cache, ignoring case and spaces', async () => {
    const inner = countingCatalog([DUNE]);
    const catalog = new CachedBookCatalog(inner);

    await catalog.search('Dune', 20);
    const again = await catalog.search('  dune ', 20);

    assert.equal(inner.calls.length, 1);
    assert.deepEqual(again, [DUNE]);
  });

  test('keeps different limits apart', async () => {
    const inner = countingCatalog([DUNE]);
    const catalog = new CachedBookCatalog(inner);

    await catalog.search('dune', 20);
    await catalog.search('dune', 5);

    assert.equal(inner.calls.length, 2);
  });

  test('does not cache an empty answer, which may be a failure', async () => {
    const inner = countingCatalog([]);
    const catalog = new CachedBookCatalog(inner);

    await catalog.search('dune', 20);
    await catalog.search('dune', 20);

    assert.equal(inner.calls.length, 2);
  });

  test('uses the cache it is given', async () => {
    const store = new Map<string, CatalogBook[]>();
    const catalog = new CachedBookCatalog(countingCatalog([DUNE]), store);

    await catalog.search('Dune', 20);

    assert.deepEqual(store.get('20:dune'), [DUNE]);
  });
});
