// @req F-EXP-01 F-BOOK-02
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Isbn13 } from '../../src/features/book/book.js';
import type {
  BookCatalog,
  CatalogBook,
  IsbnLookup,
} from '../../src/features/book/book-catalog.js';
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

/** A catalogue that answers from a list and counts the searches and lookups it receives. */
function countingCatalog(
  answer: CatalogBook[],
  lookups: IsbnLookup[] = [{ status: 'not-found' }],
): BookCatalog & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async search(query: string) {
      calls.push(query);
      return answer;
    },
    async lookupIsbn(isbn: Isbn13) {
      calls.push(`isbn:${isbn.value}`);
      return lookups.shift() ?? { status: 'not-found' };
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

  // #181: the ISBN check of pre-moderation asks the catalogue once per ISBN.
  test('caches an ISBN lookup that found a book or found nothing', async () => {
    const isbn = Isbn13.of('9780441172719');
    const inner = countingCatalog([], [{ status: 'found', book: DUNE }]);
    const catalog = new CachedBookCatalog(inner);

    assert.deepEqual(await catalog.lookupIsbn(isbn), { status: 'found', book: DUNE });
    assert.deepEqual(await catalog.lookupIsbn(isbn), { status: 'found', book: DUNE });
    assert.equal(inner.calls.length, 1);
  });

  test('never caches an unavailable catalogue, so the next lookup tries again', async () => {
    const isbn = Isbn13.of('9780441172719');
    const inner = countingCatalog([], [{ status: 'unavailable' }, { status: 'not-found' }]);
    const catalog = new CachedBookCatalog(inner);

    assert.deepEqual(await catalog.lookupIsbn(isbn), { status: 'unavailable' });
    assert.deepEqual(await catalog.lookupIsbn(isbn), { status: 'not-found' });
    assert.deepEqual(await catalog.lookupIsbn(isbn), { status: 'not-found' });
    assert.equal(inner.calls.length, 2);
  });
});
