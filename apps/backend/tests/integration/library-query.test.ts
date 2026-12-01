// @req F-LIB-01 F-EXP-01
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Book } from '../../src/features/book/book.js';
import {
  DrizzleLibraryQuery,
  type LibraryItemView,
} from '../../src/features/library/library-query.js';
import type { ReadingStatusType } from '../../src/features/reading-status/reading-state.js';
import { UserId } from '../../src/features/user/user.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const READER = 'c3eebc99-9c0b-4ef8-bb6d-6bb9bd380a31';
const OTHER = 'c3eebc99-9c0b-4ef8-bb6d-6bb9bd380a32';
const STONE = "Harry Potter and the Philosopher's Stone";
const CHAMBER = 'Harry Potter and the Chamber of Secrets';

describe('DrizzleLibraryQuery search', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const books = new DrizzleBookRepository(db);
  const library = new DrizzleLibraryQuery(db);

  function addBook(title: string, authors: string[] = [], isbn13?: string): Promise<Book> {
    return books.saveWithAuthors(Book.create({ title, isbn13 }), authors);
  }

  async function shelve(
    userId: string,
    book: Book,
    status: ReadingStatusType = 'not-started',
  ): Promise<void> {
    await pool.query('INSERT INTO reading_status (user_id, book_id, status) VALUES ($1, $2, $3)', [
      userId,
      book.id.value,
      status,
    ]);
  }

  const search = (q: string, status?: ReadingStatusType) =>
    library.forUser(UserId.of(READER), { q, status });
  const titles = (items: LibraryItemView[]) => items.map((item) => item.book.title);

  beforeEach(async () => {
    await truncateTables(pool, ['users', 'books', 'authors']);
    for (const [id, name] of [
      [READER, 'reader'],
      [OTHER, 'other'],
    ]) {
      await pool.query(
        'INSERT INTO users (id, email, username, display_name) VALUES ($1, $2, $3, $4)',
        [id, `${name}@example.com`, name, name],
      );
    }
  });

  after(async () => {
    await truncateTables(pool, ['users', 'books', 'authors']);
    await pool.end();
  });

  test('finds a title despite a typo', async () => {
    await shelve(READER, await addBook(STONE, ['J.K. Rowling']));
    await shelve(READER, await addBook('Dune', ['Frank Herbert']));

    assert.deepEqual(titles(await search('hary poter')), [STONE]);
  });

  test('finds a title whose typo scores under the pg_trgm default of 0.6', async () => {
    await shelve(READER, await addBook(STONE, ['J.K. Rowling']));

    // word_similarity('hary potr', ...) is 0.583: only the 0.5 threshold lets it match.
    assert.deepEqual(titles(await search('hary potr')), [STONE]);
  });

  test("finds the reader's books by an author despite a missing letter", async () => {
    await shelve(READER, await addBook(STONE, ['J.K. Rowling']));
    await shelve(READER, await addBook(CHAMBER, ['J.K. Rowling']));
    await shelve(READER, await addBook('Dune', ['Frank Herbert']));

    const found = await search('rowlin');

    assert.deepEqual(titles(found), [CHAMBER, STONE]);
    assert.deepEqual(found[0]?.book.authors, ['J.K. Rowling']);
  });

  test("never shows another reader's books", async () => {
    await shelve(READER, await addBook(STONE, ['J.K. Rowling']));
    await shelve(OTHER, await addBook(CHAMBER, ['J.K. Rowling']));

    assert.deepEqual(titles(await search('harry potter')), [STONE]);
    assert.deepEqual(titles(await search('rowling')), [STONE]);
  });

  test('combines the status filter with the query', async () => {
    await shelve(READER, await addBook(STONE), 'finished');
    await shelve(READER, await addBook(CHAMBER), 'in-progress');

    assert.deepEqual(titles(await search('harry potter', 'finished')), [STONE]);
  });

  test('ranks the best match first', async () => {
    for (const title of ['The Dunes of Mars', 'Dune Messiah', 'Dune']) {
      await shelve(READER, await addBook(title));
    }

    assert.deepEqual(titles(await search('dune')), ['Dune', 'Dune Messiah', 'The Dunes of Mars']);
  });

  test('ranks the closest author above the alphabetical order', async () => {
    await shelve(READER, await addBook('An Atlas', ['Rowlins']));
    await shelve(READER, await addBook('Zebra Tales', ['J.K. Rowling']));

    // word_similarity('rowling', ...) is 1 for "j.k. rowling" and 0.75 for "rowlins".
    assert.deepEqual(titles(await search('rowling')), ['Zebra Tales', 'An Atlas']);
  });

  test('treats %, _ and their full-width forms literally', async () => {
    await shelve(READER, await addBook('Dune'));

    for (const q of ['%', '_', '％', '＿']) assert.deepEqual(await search(q), []);
  });

  test('orders books with the same title by id', async () => {
    const editions: Book[] = [];
    for (let i = 0; i < 6; i++) editions.push(await addBook('Dune'));
    for (const edition of editions) await shelve(READER, edition);
    const ids = editions.map((b) => b.id.value).sort();

    assert.deepEqual(
      (await search('dune')).map((item) => item.book.id),
      ids,
    );
  });

  test('matches only prefixes of titles and author words under 3 characters', async () => {
    await shelve(READER, await addBook('Dune'));
    await shelve(READER, await addBook('The Dunes of Mars'));
    await shelve(READER, await addBook('Blindness', ['José Saramago']));

    assert.deepEqual(titles(await search('du')), ['Dune']);
    assert.deepEqual(titles(await search('sa')), ['Blindness']);
  });

  test('matches an ISBN prefix', async () => {
    await shelve(READER, await addBook('Dune', [], '9780441172719'));
    await shelve(READER, await addBook('1984', [], '9780451524935'));

    assert.deepEqual(titles(await search('978-0-441')), ['Dune']);
  });

  test('returns the whole library for a blank query', async () => {
    await shelve(READER, await addBook('Dune'));
    await shelve(READER, await addBook('Emma'));

    assert.deepEqual(titles(await search('   ')).sort(), ['Dune', 'Emma']);
  });
});
