// @req F-GRP-04 F-READ-01 F-READ-02
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Book } from '../../src/features/book/book.js';
import { DrizzleLibraryQuery } from '../../src/features/library/library-query.js';
import { DrizzleReadingSessionRepository } from '../../src/features/reading/session/reading-session-repository.js';
import { DrizzleReadingStatusRepository } from '../../src/features/reading/status/reading-status-repository.js';
import type { PersonalReadingStats } from '../../src/features/statistics/reading-speed.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const USER_ID = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a71';
const OTHER_USER_ID = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a72';
const TABLES = ['users', 'books', 'reading_status', 'reading_sessions'];

interface SessionBody {
  id: string;
  startPage: number | null;
  pagesRead: number;
  countedMinutes: number;
  error?: string;
}

describe('Reading session API: pages read and personal reading speed', () => {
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

  const send = (baseUrl: string, method: string, path: string, body?: object, userId = USER_ID) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...authHeader(userId), 'Content-Type': 'application/json' },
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

  const addCompletedSessions = (
    count: number,
    countedMinutes: number,
    pagesRead: number,
    userId = USER_ID,
    durationMinutes = countedMinutes,
  ) =>
    pool.query(
      `INSERT INTO reading_sessions
         (user_id, book_id, started_at, ended_at, duration_seconds, counted_minutes, start_page, pages_read)
       SELECT $1, $2, ended_at - $5::int * interval '1 minute', ended_at, $5 * 60, $3, 0, $4
       FROM (
         SELECT '2026-10-01T10:00:00Z'::timestamptz + n * interval '1 day' AS ended_at
         FROM generate_series(1, $6) AS n
       ) AS history`,
      [userId, book.id.value, countedMinutes, pagesRead, durationMinutes, count],
    );

  const stats = async (
    baseUrl: string,
    userId = USER_ID,
    path = '/me/reading-stats',
  ): Promise<PersonalReadingStats> => {
    const response = await send(baseUrl, 'GET', path, undefined, userId);
    assert.strictEqual(response.status, 200);
    return (await response.json()) as PersonalReadingStats;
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

  test('five sessions with 120 pages over 150 counted minutes give 0.8 pages per minute', async () => {
    await addCompletedSessions(5, 30, 24);
    await withApp(app, async (url) => {
      assert.deepStrictEqual(await stats(url), {
        totalMinutes: 150,
        sessionsCount: 5,
        readingSpeed: {
          pagesPerMinute: 0.8,
          displayPagesPerMinute: 0.8,
          eligibleSessions: 5,
          additionalSessionsRequired: 0,
        },
      });
    });
  });

  test('three eligible sessions need two more and the speed appears on the fifth completed session', async (t) => {
    const start = new Date('2026-11-01T10:00:00Z');
    t.mock.timers.enable({ apis: ['Date'], now: start });
    await withApp(app, async (url) => {
      const assertPending = async (count: number, additional: number) => {
        assert.deepStrictEqual((await stats(url)).readingSpeed, {
          pagesPerMinute: null,
          displayPagesPerMinute: null,
          eligibleSessions: count,
          additionalSessionsRequired: additional,
        });
      };
      await assertPending(0, 5);
      await addCompletedSessions(3, 30, 24);
      await assertPending(3, 2);
      await addCompletedSessions(1, 30, 24);
      await assertPending(4, 1);

      const session = await startOnPage10(url);
      assert.strictEqual((await stats(url)).readingSpeed.additionalSessionsRequired, 1);
      t.mock.timers.setTime(start.getTime() + 30 * 60_000);
      const finished = await send(url, 'PATCH', `/reading-sessions/${session.id}/finish`, {
        endPage: 34,
      });
      assert.strictEqual(finished.status, 200);
      assert.deepStrictEqual((await stats(url)).readingSpeed, {
        pagesPerMinute: 0.8,
        displayPagesPerMinute: 0.8,
        eligibleSessions: 5,
        additionalSessionsRequired: 0,
      });
    });
  });

  test('sessions without pages are included in reading totals and excluded from speed', async () => {
    await addCompletedSessions(5, 30, 24);
    await addCompletedSessions(2, 60, 0);
    await withApp(app, async (url) => {
      assert.deepStrictEqual(await stats(url), {
        totalMinutes: 270,
        sessionsCount: 7,
        readingSpeed: {
          pagesPerMinute: 0.8,
          displayPagesPerMinute: 0.8,
          eligibleSessions: 5,
          additionalSessionsRequired: 0,
        },
      });
    });
  });

  test('finishing another 30-minute session with 45 pages immediately recalculates the speed', async (t) => {
    await addCompletedSessions(5, 30, 24);
    const start = new Date('2026-11-01T10:00:00Z');
    t.mock.timers.enable({ apis: ['Date'], now: start });
    await withApp(app, async (url) => {
      assert.strictEqual((await stats(url)).readingSpeed.pagesPerMinute, 0.8);
      const session = await startOnPage10(url);
      t.mock.timers.setTime(start.getTime() + 30 * 60_000);
      const finished = await send(url, 'PATCH', `/reading-sessions/${session.id}/finish`, {
        endPage: 55,
      });
      assert.strictEqual(finished.status, 200);
      assert.deepStrictEqual(await stats(url), {
        totalMinutes: 180,
        sessionsCount: 6,
        readingSpeed: {
          pagesPerMinute: 165 / 180,
          displayPagesPerMinute: 0.92,
          eligibleSessions: 6,
          additionalSessionsRequired: 0,
        },
      });
    });
  });

  test('a session with logged pages and zero counted minutes cannot unlock the speed', async (t) => {
    await addCompletedSessions(4, 30, 24);
    const start = new Date('2026-11-01T10:00:00Z');
    t.mock.timers.enable({ apis: ['Date'], now: start });
    await withApp(app, async (url) => {
      const session = await startOnPage10(url);
      t.mock.timers.setTime(start.getTime() + 30_000);
      const finished = await send(url, 'PATCH', `/reading-sessions/${session.id}/finish`, {
        endPage: 50,
      });
      assert.strictEqual(finished.status, 200);
      const body = (await finished.json()) as SessionBody;
      assert.strictEqual(body.pagesRead, 40);
      assert.strictEqual(body.countedMinutes, 0);
      assert.deepStrictEqual(await stats(url), {
        totalMinutes: 120,
        sessionsCount: 5,
        readingSpeed: {
          pagesPerMinute: null,
          displayPagesPerMinute: null,
          eligibleSessions: 4,
          additionalSessionsRequired: 1,
        },
      });
      await addCompletedSessions(1, 30, 24);
      assert.deepStrictEqual((await stats(url)).readingSpeed, {
        pagesPerMinute: 0.8,
        displayPagesPerMinute: 0.8,
        eligibleSessions: 5,
        additionalSessionsRequired: 0,
      });
    });
  });

  test('speed is weighted by counted minutes, including the duration cap', async () => {
    await addCompletedSessions(4, 10, 10);
    await addCompletedSessions(1, 720, 200, USER_ID, 800);
    await withApp(app, async (url) => {
      assert.deepStrictEqual(await stats(url), {
        totalMinutes: 760,
        sessionsCount: 5,
        readingSpeed: {
          pagesPerMinute: 240 / 760,
          displayPagesPerMinute: 0.32,
          eligibleSessions: 5,
          additionalSessionsRequired: 0,
        },
      });
    });
  });

  test('active and cancelled sessions leave the completed-session statistics unchanged', async (t) => {
    await addCompletedSessions(5, 30, 24);
    const start = new Date('2026-11-01T10:00:00Z');
    t.mock.timers.enable({ apis: ['Date'], now: start });
    await withApp(app, async (url) => {
      const before = await stats(url);
      const session = await startOnPage10(url);
      t.mock.timers.setTime(start.getTime() + 30 * 60_000);
      assert.deepStrictEqual(await stats(url), before);
      assert.strictEqual(
        (await send(url, 'DELETE', `/reading-sessions/${session.id}`)).status,
        204,
      );
      assert.deepStrictEqual(await stats(url), before);
    });
  });

  test('personal reading speed is restricted to the authenticated reader, even for public profiles', async () => {
    await userRepository.save(
      User.register({
        id: UserId.of(OTHER_USER_ID),
        email: Email.of('other@example.com'),
        username: Username.of('other_reader'),
        displayName: 'Other Reader',
      }),
    );
    await addCompletedSessions(5, 30, 24);
    await addCompletedSessions(5, 10, 20, OTHER_USER_ID);
    await withApp(app, async (url) => {
      assert.strictEqual((await fetch(`${url}/me/reading-stats`)).status, 401);
      assert.strictEqual((await stats(url)).readingSpeed.pagesPerMinute, 0.8);
      const otherStats = await stats(url, OTHER_USER_ID, `/me/reading-stats?userId=${USER_ID}`);
      assert.strictEqual(otherStats.readingSpeed.pagesPerMinute, 2);
      assert.strictEqual(
        (await send(url, 'PATCH', '/me', { profileVisibility: 'public' })).status,
        200,
      );
      const profile = await send(url, 'GET', '/users/pages_reader', undefined, OTHER_USER_ID);
      assert.strictEqual(profile.status, 200);
      const body = (await profile.json()) as Record<string, unknown>;
      assert.strictEqual(body.isVisible, true);
      assert.strictEqual(body.totalMinutes, 150);
      assert.ok(!('readingSpeed' in body));
    });
  });
});
