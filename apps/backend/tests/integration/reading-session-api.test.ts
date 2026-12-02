// @req F-GRP-04 F-READ-01
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Book } from '../../src/features/book/book.js';
import { DrizzleLibraryQuery } from '../../src/features/library/library-query.js';
import { DrizzleReadingSessionRepository } from '../../src/features/reading-session/reading-session-repository.js';
import { DrizzleReadingStatusRepository } from '../../src/features/reading-status/reading-status-repository.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const USER_ID = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a71';
const TABLES = ['users', 'books', 'reading_status', 'reading_sessions'];

interface SessionBody {
  id: string;
  startPage: number | null;
  pagesRead: number;
  countedMinutes: number;
  error?: string;
}

describe('Reading session API: pages read (F-GRP-04)', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const bookRepository = new DrizzleBookRepository(db);
  const userRepository = new DrizzleUserRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    userRepository,
    bookRepository,
    readingStatusRepository: new DrizzleReadingStatusRepository(db),
    readingSessionRepository: new DrizzleReadingSessionRepository(db),
    libraryQuery: new DrizzleLibraryQuery(db),
  });
  let book: Book;

  const send = (baseUrl: string, method: string, path: string, body?: object) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...authHeader(USER_ID), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  /** Puts the book on page 10 in the library and starts a session on it. */
  const startOnPage10 = async (baseUrl: string): Promise<SessionBody> => {
    const status = await send(baseUrl, 'PUT', '/reading-status', {
      bookId: book.id.value,
      status: 'in-progress',
      currentPage: 10,
    });
    assert.strictEqual(status.status, 200);
    const started = await send(baseUrl, 'POST', '/reading-sessions', { bookId: book.id.value });
    assert.strictEqual(started.status, 201);
    return (await started.json()) as SessionBody;
  };

  const libraryPage = async (baseUrl: string): Promise<number> => {
    const response = await send(baseUrl, 'GET', '/me/library');
    const items = (await response.json()) as { book: { id: string }; currentPage: number }[];
    return items.find((item) => item.book.id === book.id.value)!.currentPage;
  };

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    await userRepository.save(
      User.register({
        id: UserId.of(USER_ID),
        email: Email.of('pages@example.com'),
        username: Username.of('pages_reader'),
        displayName: 'Pages Reader',
      }),
    );
    book = Book.create({ title: 'Circe', pageCount: 393 });
    await bookRepository.save(book);
  });

  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('finishing with an end page saves the pages read and moves the library page', async () => {
    await withApp(app, async (baseUrl) => {
      const session = await startOnPage10(baseUrl);
      assert.strictEqual(session.startPage, 10);

      const response = await send(baseUrl, 'PATCH', `/reading-sessions/${session.id}/finish`, {
        endPage: 50,
      });
      assert.strictEqual(response.status, 200);
      const finished = (await response.json()) as SessionBody;

      assert.strictEqual(finished.pagesRead, 40);
      assert.strictEqual(finished.startPage, 10);
      assert.strictEqual(await libraryPage(baseUrl), 50);
      const { rows } = await pool.query('SELECT start_page, pages_read FROM reading_sessions');
      assert.deepStrictEqual(rows, [{ start_page: 10, pages_read: 40 }]);
    });
  });

  test('a lower page, a page above the book or a non-integer page returns 400', async () => {
    await withApp(app, async (baseUrl) => {
      const session = await startOnPage10(baseUrl);

      for (const endPage of [5, 9999, 12.5]) {
        const response = await send(baseUrl, 'PATCH', `/reading-sessions/${session.id}/finish`, {
          endPage,
        });
        assert.strictEqual(response.status, 400, `end page ${endPage}`);
        assert.ok(((await response.json()) as SessionBody).error);
      }
      const active = await send(baseUrl, 'GET', '/me/reading-sessions/active');
      assert.strictEqual(active.status, 200, 'the session keeps running');
      assert.strictEqual(await libraryPage(baseUrl), 10);
    });
  });

  test('finishing without an end page saves 0 pages', async () => {
    await withApp(app, async (baseUrl) => {
      const session = await startOnPage10(baseUrl);

      const response = await send(baseUrl, 'PATCH', `/reading-sessions/${session.id}/finish`);
      assert.strictEqual(response.status, 200);

      assert.strictEqual(((await response.json()) as SessionBody).pagesRead, 0);
      assert.strictEqual(await libraryPage(baseUrl), 10);
    });
  });

  test('finishing on the start page saves 0 pages', async () => {
    await withApp(app, async (baseUrl) => {
      const session = await startOnPage10(baseUrl);

      const response = await send(baseUrl, 'PATCH', `/reading-sessions/${session.id}/finish`, {
        endPage: 10,
      });
      assert.strictEqual(response.status, 200);

      assert.strictEqual(((await response.json()) as SessionBody).pagesRead, 0);
      assert.strictEqual(await libraryPage(baseUrl), 10);
    });
  });
});
