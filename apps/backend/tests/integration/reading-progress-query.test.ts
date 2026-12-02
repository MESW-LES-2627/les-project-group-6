// @req F-EXP-04 F-GRP-04
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Book } from '../../src/features/book/book.js';
import {
  DrizzleReadingProgressQuery,
  MOST_ADDED_CEILING_FACTOR,
} from '../../src/features/reading-status/reading-progress-query.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const ANA = 'a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const BEN = 'b2eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
const CAL = 'c3eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
// A 30-day window, as the Explore page asks for (#197).
const FROM = new Date('2026-10-09T00:00:00Z');
const TO = new Date('2026-11-08T00:00:00Z');

describe('DrizzleReadingProgressQuery Integration', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const progress = new DrizzleReadingProgressQuery(db);
  let dune: Book;
  let emma: Book;
  let circe: Book;

  const added = async (userId: string, book: Book, createdAt: string): Promise<void> => {
    await pool.query(
      `INSERT INTO reading_status (user_id, book_id, status, created_at, updated_at)
       VALUES ($1, $2, 'not-started', $3, $3)`,
      [userId, book.id.value, createdAt],
    );
  };

  const finished = async (userId: string, book: Book, finishedOn: string): Promise<void> => {
    await pool.query(
      `INSERT INTO reading_status (user_id, book_id, status, finished_on)
       VALUES ($1, $2, 'finished', $3)`,
      [userId, book.id.value, finishedOn],
    );
  };
  const sorted = <T extends { userId: string; bookId: string }>(rows: T[]): T[] =>
    [...rows].sort((a, b) => (a.userId + a.bookId).localeCompare(b.userId + b.bookId));

  beforeEach(async () => {
    await truncateTables(pool, ['users', 'books', 'reading_status']);
    const users = new DrizzleUserRepository(db);
    const readers: [string, string][] = [
      [ANA, 'ana'],
      [BEN, 'ben'],
      [CAL, 'cal'],
    ];
    for (const [id, name] of readers) {
      await users.save(
        User.register({
          id: UserId.of(id),
          email: Email.of(`${name}@example.com`),
          username: Username.of(name),
          displayName: name,
        }),
      );
    }
    dune = Book.create({ title: 'Dune' });
    emma = Book.create({ title: 'Emma' });
    circe = Book.create({ title: 'Circe' });
    const books = new DrizzleBookRepository(db);
    await books.save(dune);
    await books.save(emma);
    await books.save(circe);
  });

  after(async () => {
    await truncateTables(pool, ['users', 'books', 'reading_status']);
    await pool.end();
  });

  test('ranks books by readers who added them in the window', async () => {
    await added(ANA, emma, '2026-10-20T10:00:00Z');
    await added(BEN, emma, '2026-11-03T10:00:00Z');
    await added(CAL, dune, '2026-11-07T23:59:59Z');

    assert.deepEqual(await progress.mostAdded({ from: FROM, to: TO, limit: 10 }), [
      { bookId: emma.id.value, readers: 2 },
      { bookId: dune.id.value, readers: 1 },
    ]);
  });

  test('counts additions from the start of the window, not at its end', async () => {
    await added(ANA, emma, '2026-10-09T00:00:00Z');
    await added(BEN, emma, '2026-11-07T23:59:59Z');
    await added(CAL, dune, '2026-10-08T23:59:59Z');
    await added(ANA, dune, '2026-11-08T00:00:00Z');

    assert.deepEqual(await progress.mostAdded({ from: FROM, to: TO, limit: 10 }), [
      { bookId: emma.id.value, readers: 2 },
    ]);
  });

  test('returns every book tied at the last place and caps the rest', async () => {
    assert.deepEqual(await progress.mostAdded({ from: FROM, to: TO, limit: 10 }), []);
    await added(ANA, emma, '2026-11-02T10:00:00Z');
    await added(BEN, emma, '2026-11-02T10:00:00Z');
    await added(ANA, dune, '2026-11-02T10:00:00Z');
    await added(BEN, circe, '2026-11-02T10:00:00Z');

    assert.deepEqual(await progress.mostAdded({ from: FROM, to: TO, limit: 1 }), [
      { bookId: emma.id.value, readers: 2 },
    ]);
    const topTwo = await progress.mostAdded({ from: FROM, to: TO, limit: 2 });
    assert.deepEqual(topTwo[0], { bookId: emma.id.value, readers: 2 });
    assert.deepEqual(
      topTwo
        .slice(1)
        .map((r) => r.bookId)
        .sort(),
      [dune.id.value, circe.id.value].sort(),
    );
    assert.deepEqual(await progress.mostAdded({ from: FROM, to: TO, limit: 0 }), []);
  });

  test('cuts ties at a ceiling of 20 times the limit', async () => {
    assert.equal(MOST_ADDED_CEILING_FACTOR, 20);
    const books = new DrizzleBookRepository(db);
    for (let i = 0; i < 22; i++) {
      const book = Book.create({ title: `Tied ${i}` });
      await books.save(book);
      await added(ANA, book, '2026-11-02T10:00:00Z');
    }

    const rows = await progress.mostAdded({ from: FROM, to: TO, limit: 1 });

    assert.equal(rows.length, 20);
    assert.ok(rows.every((r) => r.readers === 1));
  });

  test('booksFinished counts a book finished on the join day and ignores the day before', async () => {
    await finished(ANA, dune, '2026-11-03'); // the day Ana joined
    await finished(ANA, emma, '2026-11-02'); // the day before
    await finished(BEN, emma, '2026-11-07'); // last day of the period
    await finished(CAL, dune, '2026-11-08'); // after the period
    await pool.query(
      `INSERT INTO reading_status (user_id, book_id, status, finished_on)
       VALUES ($1, $2, 'did-not-finish', '2026-11-04')`,
      [CAL, emma.id.value],
    );

    const books = await progress.booksFinished({
      windows: [
        { userId: ANA, from: new Date('2026-11-03T18:00:00Z') },
        { userId: BEN, from: FROM },
        { userId: CAL, from: FROM },
      ],
      endDate: '2026-11-07',
    });

    assert.deepEqual(
      sorted(books),
      sorted([
        { userId: ANA, bookId: dune.id.value },
        { userId: BEN, bookId: emma.id.value },
      ]),
    );
  });

  test('booksFinished is empty without readers and ignores readers outside the windows', async () => {
    await finished(BEN, emma, '2026-11-04');
    assert.deepEqual(await progress.booksFinished({ windows: [], endDate: '2026-11-07' }), []);
    assert.deepEqual(
      await progress.booksFinished({
        windows: [{ userId: ANA, from: FROM }],
        endDate: '2026-11-07',
      }),
      [],
    );
  });
});
