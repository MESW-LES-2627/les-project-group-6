// @req F-READ-05
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleReadingGoalRepository } from '../../src/features/reading/goal/reading-goal-repository.js';
import type { ReadingGoalView } from '../../src/features/reading/goal/reading-goal-service.js';
import { DrizzleReadingActivityQuery } from '../../src/features/reading/session/reading-activity-query.js';
import { DrizzleReadingProgressQuery } from '../../src/features/reading/status/reading-progress-query.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

// #263: a reader's yearly goals, at most one in books and one in minutes per year,
// with progress from the books they finished and the sessions they read that year.
const ANA = 'b2eebc99-9c0b-4ef8-bb6d-6bb9bd380d01';
const RUI = 'b2eebc99-9c0b-4ef8-bb6d-6bb9bd380d02';
const BOOK_A = 'b2eebc99-9c0b-4ef8-bb6d-6bb9bd380d11';
const BOOK_B = 'b2eebc99-9c0b-4ef8-bb6d-6bb9bd380d12';
const BOOK_C = 'b2eebc99-9c0b-4ef8-bb6d-6bb9bd380d13';
const MISSING = 'b2eebc99-9c0b-4ef8-bb6d-6bb9bd380d99';
const TABLES = ['users', 'books', 'reading_goals'];
const YEAR = new Date().getUTCFullYear();

describe('Reading goals API (/profile/goals)', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const userRepository = new DrizzleUserRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    userRepository,
    readingGoalRepository: new DrizzleReadingGoalRepository(db),
    readingActivityQuery: new DrizzleReadingActivityQuery(db),
    readingProgressQuery: new DrizzleReadingProgressQuery(db),
  });

  const call = async (
    url: string,
    as: string | null,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; body: unknown }> => {
    const response = await fetch(`${url}${path}`, {
      method,
      headers: { ...(as ? authHeader(as) : {}), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  };

  const create = async (url: string, as: string, body: object): Promise<ReadingGoalView> => {
    const res = await call(url, as, 'POST', '/profile/goals', body);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body as ReadingGoalView;
  };

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    for (const [id, name] of [
      [ANA, 'ana'],
      [RUI, 'rui'],
    ] as const) {
      await userRepository.save(
        User.register({
          id: UserId.of(id),
          email: Email.of(`${name}@example.com`),
          username: Username.of(`goal_${name}`),
          displayName: name,
        }),
      );
    }
    await pool.query(
      `INSERT INTO books (id, title) VALUES ($1, 'Book A'), ($2, 'Book B'), ($3, 'Book C')`,
      [BOOK_A, BOOK_B, BOOK_C],
    );
  });

  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('needs a session', async () => {
    await withApp(app, async (url) => {
      assert.equal((await call(url, null, 'GET', '/profile/goals')).status, 401);
      assert.equal(
        (await call(url, null, 'POST', '/profile/goals', { metric: 'books', target: 5 })).status,
        401,
      );
    });
  });

  test('creates, reads, edits and deletes a goal', async () => {
    await withApp(app, async (url) => {
      const goal = await create(url, ANA, { metric: 'books', target: 24 });
      assert.equal(goal.year, YEAR);
      assert.equal(goal.metric, 'books');
      assert.equal(goal.target, 24);
      assert.equal(goal.progress, 0);

      const read = await call(url, ANA, 'GET', `/profile/goals/${goal.id}`);
      assert.equal(read.status, 200);
      assert.deepEqual(read.body, goal);

      const edited = await call(url, ANA, 'PUT', `/profile/goals/${goal.id}`, { target: 30 });
      assert.equal(edited.status, 200);
      assert.equal((edited.body as ReadingGoalView).target, 30);

      const deleted = await call(url, ANA, 'DELETE', `/profile/goals/${goal.id}`);
      assert.equal(deleted.status, 204);
      assert.equal((await call(url, ANA, 'GET', `/profile/goals/${goal.id}`)).status, 404);
    });
  });

  test('at most one books goal and one minutes goal per year', async () => {
    await withApp(app, async (url) => {
      const books = await create(url, ANA, { year: YEAR, metric: 'books', target: 24 });
      await create(url, ANA, { year: YEAR, metric: 'minutes', target: 6000 });

      const again = await call(url, ANA, 'POST', '/profile/goals', {
        year: YEAR,
        metric: 'books',
        target: 12,
      });
      assert.equal(again.status, 409);
      assert.deepEqual(again.body, {
        error: `You already have a books goal for ${YEAR}`,
        code: 'GOAL_EXISTS',
      });

      const clash = await call(url, ANA, 'PUT', `/profile/goals/${books.id}`, {
        metric: 'minutes',
      });
      assert.equal(clash.status, 409);

      // Next year and another reader are free.
      await create(url, ANA, { year: YEAR + 1, metric: 'books', target: 30 });
      await create(url, RUI, { year: YEAR, metric: 'books', target: 10 });
    });
  });

  test("lists only the reader's goals, newest year first, and filters by year", async () => {
    await withApp(app, async (url) => {
      await create(url, ANA, { year: YEAR - 1, metric: 'books', target: 20 });
      await create(url, ANA, { year: YEAR, metric: 'minutes', target: 6000 });
      await create(url, ANA, { year: YEAR, metric: 'books', target: 24 });
      await create(url, RUI, { year: YEAR, metric: 'books', target: 10 });

      const all = await call(url, ANA, 'GET', '/profile/goals');
      assert.equal(all.status, 200);
      assert.deepEqual(
        (all.body as ReadingGoalView[]).map((g) => `${g.year} ${g.metric}`),
        [`${YEAR} books`, `${YEAR} minutes`, `${YEAR - 1} books`],
      );
      const thisYear = await call(url, ANA, 'GET', `/profile/goals?year=${YEAR}`);
      assert.equal((thisYear.body as ReadingGoalView[]).length, 2);
      assert.equal((await call(url, ANA, 'GET', '/profile/goals?year=soon')).status, 400);
    });
  });

  test("another reader's goal answers 404, and a bad id 400", async () => {
    await withApp(app, async (url) => {
      const goal = await create(url, ANA, { metric: 'books', target: 24 });
      const path = `/profile/goals/${goal.id}`;
      assert.equal((await call(url, RUI, 'GET', path)).status, 404);
      assert.equal((await call(url, RUI, 'PUT', path, { target: 1 })).status, 404);
      assert.equal((await call(url, RUI, 'DELETE', path)).status, 404);
      assert.equal((await call(url, ANA, 'GET', `/profile/goals/${MISSING}`)).status, 404);
      assert.equal((await call(url, ANA, 'GET', '/profile/goals/not-an-id')).status, 400);
      // Ana's goal is untouched.
      assert.equal(((await call(url, ANA, 'GET', path)).body as ReadingGoalView).target, 24);
    });
  });

  test('rejects a bad metric, target, year or an empty edit with 400', async () => {
    await withApp(app, async (url) => {
      for (const body of [
        { metric: 'pages', target: 5 },
        { metric: 'books', target: 0 },
        { metric: 'books', target: '5' },
        { metric: 'books' },
        { metric: 'books', target: 5, year: 1999 },
      ]) {
        const res = await call(url, ANA, 'POST', '/profile/goals', body);
        assert.equal(res.status, 400, JSON.stringify(body));
      }
      const goal = await create(url, ANA, { metric: 'books', target: 24 });
      assert.equal((await call(url, ANA, 'PUT', `/profile/goals/${goal.id}`, {})).status, 400);
    });
  });

  test('progress counts the books finished and the minutes read in that year only', async () => {
    // Books A and B finished this year, C last year.
    await pool.query(
      `INSERT INTO reading_status (user_id, book_id, status, finished_on) VALUES
         ($1, $2, 'finished', make_date($5, 1, 10)),
         ($1, $3, 'finished', make_date($5, 3, 1)),
         ($1, $4, 'finished', make_date($5 - 1, 12, 31))`,
      [ANA, BOOK_A, BOOK_B, BOOK_C, YEAR],
    );
    // 30 + 45 minutes this year; 100 last year; a running session does not count.
    await pool.query(
      `INSERT INTO reading_sessions (user_id, book_id, started_at, ended_at, counted_minutes) VALUES
         ($1, $2, make_timestamptz($3, 1, 2, 10, 0, 0, 'UTC'), make_timestamptz($3, 1, 2, 10, 30, 0, 'UTC'), 30),
         ($1, $2, make_timestamptz($3, 1, 3, 10, 0, 0, 'UTC'), make_timestamptz($3, 1, 3, 10, 45, 0, 'UTC'), 45),
         ($1, $2, make_timestamptz($3 - 1, 12, 31, 10, 0, 0, 'UTC'), make_timestamptz($3 - 1, 12, 31, 11, 40, 0, 'UTC'), 100),
         ($1, $2, make_timestamptz($3, 1, 4, 10, 0, 0, 'UTC'), NULL, 0)`,
      [ANA, BOOK_A, YEAR],
    );

    await withApp(app, async (url) => {
      const books = await create(url, ANA, { metric: 'books', target: 24 });
      const minutes = await create(url, ANA, { metric: 'minutes', target: 6000 });
      const lastYear = await create(url, ANA, { year: YEAR - 1, metric: 'minutes', target: 500 });
      assert.equal(books.progress, 2);
      assert.equal(minutes.progress, 75);
      assert.equal(lastYear.progress, 100);
      // Rui read nothing.
      assert.equal((await create(url, RUI, { metric: 'books', target: 5 })).progress, 0);
    });
  });

  test('deleting the reader deletes their goals', async () => {
    await withApp(app, async (url) => {
      await create(url, ANA, { metric: 'books', target: 24 });
    });
    await pool.query('DELETE FROM users WHERE id = $1', [ANA]);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM reading_goals');
    assert.equal(rows[0].n, 0);
  });
});
