// @req F-EXP-04
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Book } from '../../src/features/book/book.js';
import { ExploreService } from '../../src/features/explore/explore-service.js';
import type {
  BookMinutes,
  RankingWindow,
  ReadingActivityQuery,
} from '../../src/features/reading-session/reading-activity-query.js';
import type {
  BookReaders,
  ReadingProgressQuery,
} from '../../src/features/reading-status/reading-progress-query.js';
import { InMemoryBookRepository } from '../helpers/in-memory-repositories.js';

const NOW = new Date('2026-11-11T12:00:00Z');

function setup(minutes: BookMinutes[], readers: BookReaders[]) {
  const windows: { read: RankingWindow[]; added: RankingWindow[] } = { read: [], added: [] };
  const activity: ReadingActivityQuery = {
    countedMinutes: async () => [],
    pagesRead: async () => [],
    topBooks: async (window) => {
      windows.read.push(window);
      return minutes;
    },
  };
  const progress: ReadingProgressQuery = {
    progressOf: async () => [],
    booksFinished: async () => [],
    mostAdded: async (window) => {
      windows.added.push(window);
      return readers;
    },
  };
  const books = new InMemoryBookRepository();
  const service = new ExploreService(activity, progress, books, () => NOW);
  return { service, books, windows };
}

describe('ExploreService', () => {
  test('asks most read for the last 7 days and trending for the last 30 days', async () => {
    const { service, windows } = setup([], []);

    await service.overview();

    assert.deepEqual(windows.read, [
      { from: new Date('2026-11-04T12:00:00Z'), to: NOW, limit: 12 },
    ]);
    // Additions older than 30 days fall outside the window, so they are not counted.
    assert.deepEqual(windows.added, [
      { from: new Date('2026-10-12T12:00:00Z'), to: NOW, limit: 12 },
    ]);
  });

  test('ranks trending by readers, then newest year, then no year, then title', async () => {
    const dune = Book.create({ title: 'Dune', publishedYear: 1965 });
    const emma = Book.create({ title: 'Emma', publishedYear: 1815 });
    const circe = Book.create({ title: 'Circe', publishedYear: 2018 });
    const beloved = Book.create({ title: 'Beloved' });
    const anonymous = Book.create({ title: 'Anonymous' });
    const { service, books } = setup(
      [],
      [
        { bookId: emma.id.value, readers: 3 },
        { bookId: beloved.id.value, readers: 3 },
        { bookId: anonymous.id.value, readers: 3 },
        { bookId: circe.id.value, readers: 3 },
        { bookId: dune.id.value, readers: 10 },
        { bookId: 'f0000000-0000-4000-8000-000000000000', readers: 20 },
      ],
    );
    for (const book of [dune, emma, circe, beloved, anonymous]) await books.save(book);

    const { trending } = await service.overview();

    assert.deepEqual(
      trending.map((r) => [r.book.title.value, r.score]),
      [
        ['Dune', 10],
        ['Circe', 3],
        ['Emma', 3],
        ['Anonymous', 3],
        ['Beloved', 3],
      ],
    );
  });

  test('keeps 12 trending books when more are tied at the last place', async () => {
    const tied = Array.from({ length: 14 }, (_, i) =>
      Book.create({ title: `Book ${String(i).padStart(2, '0')}`, publishedYear: 2000 + i }),
    );
    const { service, books } = setup(
      [],
      tied.map((book) => ({ bookId: book.id.value, readers: 1 })),
    );
    for (const book of tied) await books.save(book);

    const { trending } = await service.overview();

    assert.deepEqual(
      trending.map((r) => r.book.publishedYear),
      [2013, 2012, 2011, 2010, 2009, 2008, 2007, 2006, 2005, 2004, 2003, 2002],
    );
  });

  test('orders most read ties by title and drops missing books', async () => {
    const dune = Book.create({ title: 'Dune', publishedYear: 1965 });
    const emma = Book.create({ title: 'Emma', publishedYear: 1815 });
    const circe = Book.create({ title: 'Circe' });
    const { service, books } = setup(
      [
        { bookId: emma.id.value, minutes: 30 },
        { bookId: dune.id.value, minutes: 30 },
        { bookId: circe.id.value, minutes: 10 },
        { bookId: 'f0000000-0000-4000-8000-000000000000', minutes: 5 },
      ],
      [],
    );
    await books.save(dune);
    await books.save(emma);
    await books.save(circe);

    const { mostReadThisWeek } = await service.overview();

    assert.deepEqual(
      mostReadThisWeek.map((r) => [r.book.title.value, r.score]),
      [
        ['Dune', 30],
        ['Emma', 30],
        ['Circe', 10],
      ],
    );
  });

  test('gives empty lists when nobody read or added a book and there are no books', async () => {
    const { service } = setup([], []);
    assert.deepEqual(await service.overview(), {
      mostReadThisWeek: [],
      trending: [],
      suggestions: [],
    });
  });

  test('suggests up to 12 random books while nothing is trending', async () => {
    const { service, books } = setup([], []);
    for (let i = 0; i < 14; i++) await books.save(Book.create({ title: `Book ${i}` }));

    const { trending, suggestions } = await service.overview();

    assert.deepEqual(trending, []);
    assert.equal(suggestions.length, 12);
    assert.equal(new Set(suggestions.map((b) => b.id.value)).size, 12);
  });

  test('suggests nothing once a book is trending', async () => {
    const dune = Book.create({ title: 'Dune' });
    const { service, books } = setup([], [{ bookId: dune.id.value, readers: 1 }]);
    await books.save(dune);
    await books.save(Book.create({ title: 'Emma' }));

    assert.deepEqual((await service.overview()).suggestions, []);
  });
});
