// @req F-EXP-01 F-EXP-04 F-EXP-06 F-BOOK-02
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Isbn13 } from '../../src/features/book/book.js';
import { OpenLibraryCatalog } from '../../src/features/book/open-library-catalog.js';

const DUNE_DOC = {
  title: 'Dune',
  author_name: ['Frank Herbert'],
  isbn: ['0441172717', '9780441172719'],
  number_of_pages_median: 412,
  cover_i: 11481354,
  first_sentence: ['In the week before their departure to Arrakis...'],
  first_publish_year: 1965,
  subject: ['Fiction', 'Dune (Imaginary place)', 42],
};

function fakeFetch(body: unknown, status = 200) {
  const calls: string[] = [];
  const fn = async (url: string | URL | Request) => {
    calls.push(String(url));
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  };
  return { fn: fn as typeof fetch, calls };
}

const quiet = { warn: () => {} };

describe('OpenLibraryCatalog', () => {
  test('maps a search result to a catalogue book', async () => {
    const { fn, calls } = fakeFetch({ docs: [DUNE_DOC] });
    const catalog = new OpenLibraryCatalog({
      baseUrl: 'https://ol.test',
      fetchFn: fn,
      logger: quiet,
    });

    const found = await catalog.search('dune', 20);

    assert.deepEqual(found, [
      {
        title: 'Dune',
        isbn13: '9780441172719',
        authors: ['Frank Herbert'],
        description: 'In the week before their departure to Arrakis...',
        pageCount: 412,
        coverUrl: 'https://covers.openlibrary.org/b/id/11481354-L.jpg',
        publishedYear: 1965,
        subjects: ['Fiction', 'Dune (Imaginary place)'],
      },
    ]);
    assert.match(calls[0]!, /^https:\/\/ol\.test\/search\.json\?q=dune&limit=20&fields=/);
    assert.ok(
      new URL(calls[0]!).searchParams.get('fields')!.split(',').includes('first_publish_year'),
    );
    assert.ok(new URL(calls[0]!).searchParams.get('fields')!.split(',').includes('subject'));
  });

  test('skips results without a valid ISBN-13 and fills missing fields with null', async () => {
    const { fn } = fakeFetch({
      docs: [
        { title: 'No ISBN' },
        { title: 'Bad check digit', isbn: ['9780441172710'] },
        { title: 'Bare', isbn: ['9780441172719'] },
        { title: 'Odd year', isbn: ['9780441172719'], first_publish_year: 'soon' },
        { title: 'Too old', isbn: ['9780441172719'], first_publish_year: 999 },
      ],
    });
    const catalog = new OpenLibraryCatalog({ fetchFn: fn, logger: quiet });

    assert.deepEqual(await catalog.search('x', 20), [
      {
        title: 'Bare',
        isbn13: '9780441172719',
        authors: [],
        description: null,
        pageCount: null,
        coverUrl: null,
        publishedYear: null,
        subjects: [],
      },
      {
        title: 'Odd year',
        isbn13: '9780441172719',
        authors: [],
        description: null,
        pageCount: null,
        coverUrl: null,
        publishedYear: null,
        subjects: [],
      },
      {
        title: 'Too old',
        isbn13: '9780441172719',
        authors: [],
        description: null,
        pageCount: null,
        coverUrl: null,
        publishedYear: null,
        subjects: [],
      },
    ]);
  });

  test('answers with no books when Open Library fails', async () => {
    const failing = [
      fakeFetch({}, 500).fn,
      fakeFetch('not json').fn,
      (async () => {
        throw new DOMException('timed out', 'TimeoutError');
      }) as typeof fetch,
    ];
    for (const fetchFn of failing) {
      const catalog = new OpenLibraryCatalog({ fetchFn, logger: quiet });
      assert.deepEqual(await catalog.search('dune', 20), []);
    }
  });

  test('does not log the search text when Open Library fails', async () => {
    const { fn } = fakeFetch({}, 500);
    const messages: string[] = [];
    const catalog = new OpenLibraryCatalog({
      baseUrl: 'https://ol.test',
      fetchFn: fn,
      logger: { warn: (message: string) => void messages.push(message) },
    });

    assert.deepEqual(await catalog.search('secret words', 20), []);

    assert.equal(messages.length, 1);
    assert.ok(!messages[0]!.includes('secret'));
  });
});

describe('OpenLibraryCatalog.publishedYearOf', () => {
  test('asks for the first publish year of one ISBN', async () => {
    const { fn, calls } = fakeFetch({ docs: [{ first_publish_year: 1965 }] });
    const catalog = new OpenLibraryCatalog({ baseUrl: 'https://ol.test', fetchFn: fn });

    assert.equal(await catalog.publishedYearOf('9780441172719'), 1965);

    const url = new URL(calls[0]!);
    assert.equal(url.origin + url.pathname, 'https://ol.test/search.json');
    assert.equal(url.searchParams.get('q'), 'isbn:9780441172719');
    assert.equal(url.searchParams.get('fields'), 'first_publish_year');
  });

  test('answers null when the book or a valid year is unknown', async () => {
    for (const body of [
      { docs: [] },
      {},
      { docs: [{}] },
      { docs: [{ first_publish_year: 999 }] },
    ]) {
      const catalog = new OpenLibraryCatalog({ fetchFn: fakeFetch(body).fn });
      assert.equal(await catalog.publishedYearOf('9780441172719'), null);
    }
  });

  test('throws when Open Library fails, so a failure is not taken for "no year"', async () => {
    const catalog = new OpenLibraryCatalog({ fetchFn: fakeFetch({}, 500).fn });
    await assert.rejects(catalog.publishedYearOf('9780441172719'), /HTTP 500/);
  });
});

describe('OpenLibraryCatalog.subjectsOf', () => {
  test('asks for the subjects of one ISBN and keeps only strings', async () => {
    const { fn, calls } = fakeFetch({ docs: [{ subject: ['Fantasy fiction', 7, 'Dragons'] }] });
    const catalog = new OpenLibraryCatalog({ baseUrl: 'https://ol.test', fetchFn: fn });

    assert.deepEqual(await catalog.subjectsOf('9780441172719'), ['Fantasy fiction', 'Dragons']);

    const url = new URL(calls[0]!);
    assert.equal(url.searchParams.get('q'), 'isbn:9780441172719');
    assert.equal(url.searchParams.get('fields'), 'subject');
  });

  test('answers no subjects when the book is unknown', async () => {
    for (const body of [{ docs: [] }, {}, { docs: [{ subject: 'Fantasy' }] }]) {
      const catalog = new OpenLibraryCatalog({ fetchFn: fakeFetch(body).fn });
      assert.deepEqual(await catalog.subjectsOf('9780441172719'), []);
    }
  });

  test('throws when Open Library fails', async () => {
    const catalog = new OpenLibraryCatalog({ fetchFn: fakeFetch({}, 500).fn });
    await assert.rejects(catalog.subjectsOf('9780441172719'), /HTTP 500/);
  });

  // #181: pre-moderation checks that a typed ISBN belongs to the book the reader described.
  describe('lookupIsbn', () => {
    const isbn = Isbn13.of('9780441172719');
    const catalogWith = (fetchFn: typeof fetch) =>
      new OpenLibraryCatalog({ baseUrl: 'https://ol.test', fetchFn, logger: quiet });

    test('finds the book that has this ISBN', async () => {
      const { fn, calls } = fakeFetch({ docs: [DUNE_DOC] });
      const found = await catalogWith(fn).lookupIsbn(isbn);
      assert.equal(found.status, 'found');
      assert.equal(found.status === 'found' && found.book.title, 'Dune');
      assert.match(calls[0]!, /q=isbn%3A9780441172719/);
    });

    test('answers not-found when Open Library has no book with it', async () => {
      const { fn } = fakeFetch({ docs: [] });
      assert.deepEqual(await catalogWith(fn).lookupIsbn(isbn), { status: 'not-found' });
    });

    test('answers unavailable when Open Library fails, instead of throwing', async () => {
      const { fn } = fakeFetch('oops', 503);
      assert.deepEqual(await catalogWith(fn).lookupIsbn(isbn), { status: 'unavailable' });
      const down = (async () => {
        throw new Error('timeout');
      }) as typeof fetch;
      assert.deepEqual(await catalogWith(down).lookupIsbn(isbn), { status: 'unavailable' });
    });
  });
});
