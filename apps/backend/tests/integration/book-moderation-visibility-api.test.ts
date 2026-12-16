// @req F-BOOK-02
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { BookId } from '../../src/features/book/book.js';
import { DrizzleLibraryQuery } from '../../src/features/library/library-query.js';
import { DrizzleReadingSessionRepository } from '../../src/features/reading/session/reading-session-repository.js';
import { DrizzleReadingStatusRepository } from '../../src/features/reading/status/reading-status-repository.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

// #180: an approved reader-added book is a catalogue book for everyone; a rejected or
// pending one stays private to its creator ("not found" for anyone else).
const CREATOR = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380b01';
const STRANGER = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380b02';
const ISBN = '9780306406157';
const TABLES = ['users', 'books'];

describe('Visibility of a moderated reader-added book', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const userRepository = new DrizzleUserRepository(db);
  const bookRepository = new DrizzleBookRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    userRepository,
    bookRepository,
    readingStatusRepository: new DrizzleReadingStatusRepository(db),
    readingSessionRepository: new DrizzleReadingSessionRepository(db),
    libraryQuery: new DrizzleLibraryQuery(db),
  });
  let bookId: string;

  const call = (baseUrl: string, as: string, method: string, path: string, body?: object) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...authHeader(as), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  async function moderate(change: 'approve' | 'reject'): Promise<void> {
    const book = (await bookRepository.findById(BookId.of(bookId)))!;
    await bookRepository.save(change === 'approve' ? book.approve() : book.reject('Spam'));
  }

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    for (const [id, name] of [
      [CREATOR, 'creator'],
      [STRANGER, 'stranger'],
    ] as const) {
      await userRepository.save(
        User.register({
          id: UserId.of(id),
          email: Email.of(`${name}@example.com`),
          username: Username.of(`moderated_${name}`),
          displayName: name,
        }),
      );
    }
    await withApp(app, async (baseUrl) => {
      const created = await call(baseUrl, CREATOR, 'POST', '/book', {
        title: 'The Lost Notebook',
        isbn13: ISBN,
      });
      assert.equal(created.status, 201);
      bookId = ((await created.json()) as { id: string }).id;
    });
  });

  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('a new book is pending review, records its creator and is hidden from others', async () => {
    const stored = (await bookRepository.findById(BookId.of(bookId)))!;
    // The pre-moderation checks run after the response, so they may already have passed.
    assert.ok(
      ['pending-review', 'checks-passed'].includes(stored.moderation?.type ?? ''),
      `moderation is ${stored.moderation?.type}`,
    );
    assert.equal(stored.isPublic, false);
    assert.equal(stored.createdBy?.value, CREATOR);
    await withApp(app, async (baseUrl) => {
      assert.equal((await call(baseUrl, STRANGER, 'GET', `/book/${bookId}`)).status, 404);
      const found = await call(baseUrl, STRANGER, 'GET', '/book?q=Lost%20Notebook');
      assert.deepEqual(await found.json(), []);
    });
  });

  test('an approved book can be found, opened and shelved by every reader', async () => {
    await moderate('approve');
    await withApp(app, async (baseUrl) => {
      assert.equal((await call(baseUrl, STRANGER, 'GET', `/book/${bookId}`)).status, 200);
      const found = (await (
        await call(baseUrl, STRANGER, 'GET', '/book?q=Lost%20Notebook')
      ).json()) as { id: string }[];
      assert.deepEqual(
        found.map((b) => b.id),
        [bookId],
      );
      const shelved = await call(baseUrl, STRANGER, 'PUT', `/library/${bookId}`, {
        status: 'not-started',
      });
      assert.ok(shelved.status < 300, `shelving answered ${shelved.status}`);
    });
  });

  test('adding the ISBN of an approved book shelves that book instead of refusing it', async () => {
    await moderate('approve');
    await withApp(app, async (baseUrl) => {
      const again = await call(baseUrl, STRANGER, 'POST', '/book', {
        title: 'Another title',
        isbn13: ISBN,
      });
      assert.equal(again.status, 201);
      assert.equal(((await again.json()) as { id: string }).id, bookId);
    });
  });

  test('adding the ISBN of a book still in review is refused, as before', async () => {
    await withApp(app, async (baseUrl) => {
      const again = await call(baseUrl, STRANGER, 'POST', '/book', { title: 'X', isbn13: ISBN });
      assert.equal(again.status, 409);
    });
  });

  test('a rejected book stays with its creator and answers "not found" to others', async () => {
    await moderate('reject');
    await withApp(app, async (baseUrl) => {
      assert.equal((await call(baseUrl, CREATOR, 'GET', `/book/${bookId}`)).status, 200);
      const stranger = await call(baseUrl, STRANGER, 'GET', `/book/${bookId}`);
      assert.equal(stranger.status, 404);
      assert.ok(!(await stranger.text()).includes('The Lost Notebook'));
    });
  });

  test('an approved book is kept when its creator removes it from their library', async () => {
    await moderate('approve');
    await withApp(app, async (baseUrl) => {
      const removed = await call(baseUrl, CREATOR, 'DELETE', `/library/${bookId}`);
      assert.ok(removed.status < 300, `removing answered ${removed.status}`);
      assert.equal((await call(baseUrl, STRANGER, 'GET', `/book/${bookId}`)).status, 200);
    });
  });

  test('a book still in review is deleted when its creator removes it, as before', async () => {
    await withApp(app, async (baseUrl) => {
      await call(baseUrl, CREATOR, 'DELETE', `/library/${bookId}`);
    });
    assert.equal(await bookRepository.findById(BookId.of(bookId)), null);
  });
});
