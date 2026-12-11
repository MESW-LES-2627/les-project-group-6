// @req F-EXP-06 F-LIB-03
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Book } from '../../src/features/book/book.js';
import { DrizzleSubjectRepository } from '../../src/features/book/subject-repository.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const TABLES = ['books', 'subjects'];

describe('DrizzleSubjectRepository', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const books = new DrizzleBookRepository(db);
  const store = new DrizzleSubjectRepository(db);

  beforeEach(() => truncateTables(pool, TABLES));
  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  const idfOf = async (name: string) =>
    Number(
      (await pool.query<{ idf: number }>('SELECT idf FROM subjects WHERE name = $1', [name]))
        .rows[0]!.idf,
    );

  test('links non-noise subjects and serves the genres and themes on the book', async () => {
    const book = Book.create({ title: 'The Hobbit', isbn13: '9780261103344' });
    await books.save(book);

    await store.linkSubjects(book.id.value, [
      'Fiction',
      'Fantasy fiction',
      'Juvenile fantasy',
      'Dragons',
      'Science fiction',
    ]);
    await store.linkSubjects(book.id.value, ['Dragons']); // again: no duplicate

    const links = await pool.query('SELECT count(*)::int AS n FROM book_subjects');
    assert.equal(links.rows[0].n, 4);
    const found = await books.findById(book.id);
    // Two subjects map to Fantasy, so it comes first.
    assert.deepEqual(found?.genres, ['Fantasy', 'Science Fiction']);
    // Subjects with no genre are the book's themes.
    assert.deepEqual(found?.subjects, ['dragons']);
  });

  test('serves the themes rarest first', async () => {
    const a = Book.create({ title: 'A' });
    const b = Book.create({ title: 'B' });
    await books.save(a);
    await books.save(b);
    await store.linkSubjects(a.id.value, ['Friendship', 'Dragons']);
    await store.linkSubjects(b.id.value, ['Friendship']);
    await store.recomputeIdf();

    const found = await books.findById(a.id);
    assert.deepEqual(found?.subjects, ['dragons', 'friendship']);
  });

  test('lists catalogue books with an ISBN and no subjects', async () => {
    const bare = Book.create({ title: 'Bare', isbn13: '9780441172719' });
    const linked = Book.create({ title: 'Linked', isbn13: '9780261103344' });
    await books.save(bare);
    await books.save(linked);
    await books.save(Book.create({ title: 'No ISBN' }));
    await books.save(
      Book.create({ title: 'Private', isCommunityAdded: true, isbn13: '9780441172696' }),
    );
    await store.linkSubjects(linked.id.value, ['Dragons']);

    assert.deepEqual(await store.booksWithoutSubjects(), [
      { id: bare.id.value, isbn13: '9780441172719' },
    ]);
  });

  test('recomputes idf as ln(catalogue books / books with the subject)', async () => {
    const a = Book.create({ title: 'A' });
    const b = Book.create({ title: 'B' });
    await books.save(a);
    await books.save(b);
    await books.save(Book.create({ title: 'Private', isCommunityAdded: true }));
    await store.linkSubjects(a.id.value, ['Dragons', 'Fantasy fiction']);
    await store.linkSubjects(b.id.value, ['Fantasy fiction']);

    await store.recomputeIdf();

    assert.ok(Math.abs((await idfOf('dragons')) - Math.log(2)) < 1e-6);
    assert.ok(Math.abs(await idfOf('fantasy fiction')) < 1e-6);
  });
});
