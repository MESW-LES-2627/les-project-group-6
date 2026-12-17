// @req F-BOOK-02 F-GRP-04 F-GRP-03
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { DrizzleChallengeGroupRepository } from '../../src/features/groups/challenge/challenge-group-repository.js';
import type { StandingView } from '../../src/features/groups/challenge/standings-query.js';
import { DrizzleGroupBookRepository } from '../../src/features/groups/book-requests/group-book-repository.js';
import { DrizzleGroupRosterRepository } from '../../src/features/groups/group/group-roster-repository.js';
import { DrizzleReadingStatusRepository } from '../../src/features/reading/status/reading-status-repository.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';
import { drizzleStandingsQuery } from '../helpers/reading-queries.js';

// #178: a member asks the admin of a challenge to let one of their reader-added books count;
// the admin sees only what the reader typed in (title, authors, description) and answers.
const ADMIN = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a01';
const READER = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a02';
const OUTSIDER = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a03';
const TABLES = ['users', 'books', 'groups', 'reading_sessions'];
const DAY = 24 * 60 * 60 * 1000;
/** The challenge started ten days ago and lasts a year, so it is running whenever this runs. */
const STARTED = new Date(Date.now() - 10 * DAY);

describe('Asking for a reader-added book to count in a challenge', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const userRepository = new DrizzleUserRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    userRepository,
    bookRepository: new DrizzleBookRepository(db),
    readingStatusRepository: new DrizzleReadingStatusRepository(db),
    challengeGroupRepository: new DrizzleChallengeGroupRepository(db),
    standingsQuery: drizzleStandingsQuery(db),
    groupRosterRepository: new DrizzleGroupRosterRepository(db),
    groupBookRepository: new DrizzleGroupBookRepository(db),
  });
  let groupId: string;
  let notebook: string;

  const call = async (
    baseUrl: string,
    as: string,
    method: string,
    path: string,
    body?: object,
  ): Promise<{ status: number; body: unknown }> => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...authHeader(as), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  };

  const addBook = async (baseUrl: string, as: string, book: object): Promise<string> =>
    ((await call(baseUrl, as, 'POST', '/book', book)).body as { id: string }).id;

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    for (const [id, name] of [
      [ADMIN, 'admin'],
      [READER, 'reader'],
      [OUTSIDER, 'outsider'],
    ] as const) {
      await userRepository.save(
        User.register({
          id: UserId.of(id),
          email: Email.of(`${name}@example.com`),
          username: Username.of(`asking_${name}`),
          displayName: name,
        }),
      );
    }
    await withApp(app, async (baseUrl) => {
      const created = await call(baseUrl, ADMIN, 'POST', '/groups/challenges', {
        name: 'All year',
        startDate: STARTED.toISOString().slice(0, 10),
        durationDays: 365,
        winMetric: 'minutes',
      });
      groupId = (created.body as { id: string }).id;
      notebook = await addBook(baseUrl, READER, {
        title: 'The Lost Notebook',
        authors: ['Ana Lima'],
        description: 'Found in an attic.',
        coverUrl: 'https://covers.example.com/private-notebook.jpg',
      });
    });
    await pool.query(
      "INSERT INTO member (group_id, user_id, role, joined_at) VALUES ($1, $2, 'member', $3)",
      [groupId, READER, STARTED.toISOString()],
    );
  });

  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('a member is offered only their reader-added books they have not finished', async () => {
    await withApp(app, async (baseUrl) => {
      const halfRead = await addBook(baseUrl, READER, { title: 'Half Read' });
      await call(baseUrl, READER, 'PUT', `/library/${halfRead}`, { status: 'in-progress' });
      const finished = await addBook(baseUrl, READER, { title: 'All Read' });
      await call(baseUrl, READER, 'PUT', `/library/${finished}`, { status: 'finished' });
      const dune = (
        await pool.query<{ id: string }>("INSERT INTO books (title) VALUES ('Dune') RETURNING id")
      ).rows[0]!.id;
      await call(baseUrl, READER, 'PUT', `/library/${dune}`, { status: 'not-started' });
      await addBook(baseUrl, ADMIN, { title: "The Admin's Diary" });

      const path = `/groups/${groupId}/book-requests`;
      const options = await call(baseUrl, READER, 'GET', `${path}/options`);
      assert.equal(options.status, 200);
      assert.deepEqual(options.body, [
        { bookId: halfRead, title: 'Half Read', authors: [], description: null },
        {
          bookId: notebook,
          title: 'The Lost Notebook',
          authors: ['Ana Lima'],
          description: 'Found in an attic.',
        },
      ]);

      for (const bookId of [finished, dune]) {
        assert.equal((await call(baseUrl, READER, 'POST', path, { bookId })).status, 409);
      }
      const asked = await call(baseUrl, READER, 'POST', path, { bookId: halfRead });
      assert.equal(asked.status, 201);
    });
  });

  test('a book is asked for once, and leaves the list of options', async () => {
    await withApp(app, async (baseUrl) => {
      const path = `/groups/${groupId}/book-requests`;
      const asked = await call(baseUrl, READER, 'POST', path, { bookId: notebook });
      assert.equal(asked.status, 201);
      assert.deepEqual(asked.body, { bookId: notebook, status: 'requested' });

      assert.equal((await call(baseUrl, READER, 'POST', path, { bookId: notebook })).status, 409);
      const options = await call(baseUrl, READER, 'GET', `${path}/options`);
      assert.deepEqual(options.body, []);
      const mine = await call(baseUrl, READER, 'GET', `${path}/mine`);
      assert.deepEqual(mine.body, [
        {
          bookId: notebook,
          title: 'The Lost Notebook',
          authors: ['Ana Lima'],
          status: 'requested',
        },
      ]);
    });
  });

  test('the admin sees only the title, authors and description, and approves or rejects', async () => {
    await withApp(app, async (baseUrl) => {
      const path = `/groups/${groupId}/book-requests`;
      const diary = await addBook(baseUrl, READER, { title: 'My Diary' });
      await call(baseUrl, READER, 'POST', path, { bookId: notebook });
      await call(baseUrl, READER, 'POST', path, { bookId: diary });

      const pending = await call(baseUrl, ADMIN, 'GET', path);
      assert.equal(pending.status, 200);
      assert.deepEqual(pending.body, [
        {
          bookId: notebook,
          title: 'The Lost Notebook',
          authors: ['Ana Lima'],
          description: 'Found in an attic.',
        },
        { bookId: diary, title: 'My Diary', authors: [], description: null },
      ]);

      const approved = await call(baseUrl, ADMIN, 'POST', `${path}/${notebook}/approve`);
      assert.deepEqual(approved.body, { bookId: notebook, status: 'approved' });
      const rejected = await call(baseUrl, ADMIN, 'POST', `${path}/${diary}/reject`);
      assert.deepEqual(rejected.body, { bookId: diary, status: 'rejected' });

      assert.deepEqual((await call(baseUrl, ADMIN, 'GET', path)).body, []);
      // The reader sees each answer next to their requests, newest first.
      const mine = (await call(baseUrl, READER, 'GET', `${path}/mine`)).body as {
        title: string;
        status: string;
      }[];
      assert.deepEqual(mine.map((r) => [r.title, r.status]).sort(), [
        ['My Diary', 'rejected'],
        ['The Lost Notebook', 'approved'],
      ]);
      // Answered once; a rejected book cannot be asked for again either.
      assert.equal((await call(baseUrl, ADMIN, 'POST', `${path}/${diary}/approve`)).status, 409);
      assert.equal((await call(baseUrl, READER, 'POST', path, { bookId: diary })).status, 409);
    });
  });

  test('only the admin reads and answers requests; outsiders cannot ask', async () => {
    await withApp(app, async (baseUrl) => {
      const path = `/groups/${groupId}/book-requests`;
      await call(baseUrl, READER, 'POST', path, { bookId: notebook });

      assert.equal((await call(baseUrl, READER, 'GET', path)).status, 403);
      assert.equal(
        (await call(baseUrl, READER, 'POST', `${path}/${notebook}/approve`)).status,
        403,
      );
      assert.equal((await call(baseUrl, OUTSIDER, 'GET', `${path}/options`)).status, 403);
      assert.equal((await call(baseUrl, OUTSIDER, 'GET', `${path}/mine`)).status, 403);
      const outsiderBook = await addBook(baseUrl, OUTSIDER, { title: 'Outside' });
      assert.equal(
        (await call(baseUrl, OUTSIDER, 'POST', path, { bookId: outsiderBook })).status,
        403,
      );
    });
  });

  test("the admin's own request is approved at once and never waits in the list", async () => {
    await withApp(app, async (baseUrl) => {
      const path = `/groups/${groupId}/book-requests`;
      const adminBook = await addBook(baseUrl, ADMIN, { title: 'Admin Book' });
      const asked = await call(baseUrl, ADMIN, 'POST', path, { bookId: adminBook });
      assert.equal(asked.status, 201);
      assert.deepEqual(asked.body, { bookId: adminBook, status: 'approved' });
      assert.deepEqual((await call(baseUrl, ADMIN, 'GET', path)).body, []);
      assert.deepEqual((await call(baseUrl, ADMIN, 'GET', `${path}/options`)).body, []);
    });
  });

  test('standings expose catalogue covers and redact reader-added book details by approval', async () => {
    const catalogueCover = 'https://covers.example.com/dune.jpg';
    const { rows } = await pool.query<{ id: string }>(
      "INSERT INTO books (title, cover_url) VALUES ('Dune', $1) RETURNING id",
      [catalogueCover],
    );
    const dune = rows[0]!.id;
    const readFor = (bookId: string, minutes: number, endedDaysAgo: number) =>
      pool.query(
        `INSERT INTO reading_sessions (user_id, book_id, started_at, ended_at, counted_minutes)
         VALUES ($1, $2, $3, $3, $4)`,
        [READER, bookId, new Date(Date.now() - endedDaysAgo * DAY).toISOString(), minutes],
      );
    await readFor(notebook, 30, 5);
    await readFor(dune, 10, 5);
    await withApp(app, async (baseUrl) => {
      const standingOfReader = async (as = READER) => {
        const group = await call(baseUrl, as, 'GET', `/groups/challenges/${groupId}`);
        assert.equal(group.status, 200);
        const { standings } = group.body as { standings: StandingView[] };
        const reader = standings.find((s) => s.userId === READER)!;
        return { score: reader.score, books: reader.books };
      };
      const path = `/groups/${groupId}/book-requests`;
      const diary = await addBook(baseUrl, READER, {
        title: 'My Diary',
        coverUrl: 'https://covers.example.com/private-diary.jpg',
      });
      await call(baseUrl, READER, 'POST', path, { bookId: diary });
      assert.equal((await call(baseUrl, ADMIN, 'POST', `${path}/${diary}/reject`)).status, 200);
      await readFor(diary, 50, 0);

      const catalogueBook = { bookId: dune, title: 'Dune', coverUrl: catalogueCover, minutes: 10 };
      const catalogueOnly = { score: 10, books: [catalogueBook] };
      assert.deepEqual(await standingOfReader(), catalogueOnly);
      await call(baseUrl, READER, 'POST', path, { bookId: notebook });
      assert.deepEqual(await standingOfReader(ADMIN), catalogueOnly);

      await call(baseUrl, ADMIN, 'POST', `${path}/${notebook}/approve`);
      // The 30 minutes read before the approval do not count.
      assert.deepEqual(await standingOfReader(), catalogueOnly);

      await readFor(notebook, 20, 0);
      const expected = {
        score: 30,
        books: [
          { bookId: notebook, title: 'The Lost Notebook', coverUrl: null, minutes: 20 },
          catalogueBook,
        ],
      };
      assert.deepEqual(await standingOfReader(), expected);
      // The other members see the title, but still cannot open the book.
      assert.deepEqual(await standingOfReader(ADMIN), expected);
      assert.equal((await call(baseUrl, ADMIN, 'GET', `/book/${notebook}`)).status, 404);
    });
  });
});
