// @req F-RET-01
import { after, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Book } from '../../src/features/book/book.js';
import { DrizzleChallengeGroupRepository } from '../../src/features/groups/challenge/challenge-group-repository.js';
import type { RecapDto, RecapListDto } from '../../src/features/statistics/recap/recap-dto.js';
import { RecapPeriod } from '../../src/features/statistics/recap/recap-period.js';
import { DrizzleRecapQuery } from '../../src/features/statistics/recap/recap-query.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { isoDayInTimezone, nextIsoDay } from '../../src/utils/calendar.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { drizzleStandingsQuery } from '../helpers/reading-queries.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const READER = 'f2eebc99-9c0b-4ef8-bb6d-6bb9bd380a81';
const OTHER = 'f3eebc99-9c0b-4ef8-bb6d-6bb9bd380a82';
const TIMEZONE = 'America/New_York';
const TABLES = ['users', 'books', 'authors', 'reading_status', 'reading_sessions', 'reviews'];

// The API reads the real clock, so the recap under test is the last month that is over.
const today = isoDayInTimezone(new Date(), TIMEZONE);
const MONTH = RecapPeriod.lastClosedOn(today);
const CURRENT = RecapPeriod.containing(today);
const YEAR = RecapPeriod.lastClosedOn(today, 'year');
const THIS_YEAR = RecapPeriod.containing(today, 'year');
const day = (n: number) => `${MONTH.key}-${String(n).padStart(2, '0')}`;

describe('Recap API (F-RET-01)', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const users = new DrizzleUserRepository(db);
  const books = new DrizzleBookRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    userRepository: users,
    recapQuery: new DrizzleRecapQuery(db),
    challengeGroupRepository: new DrizzleChallengeGroupRepository(db),
    standingsQuery: drizzleStandingsQuery(db),
  });
  let circe: Book;
  let emma: Book;
  let dune: Book;

  const get = (url: string, path: string, userId = READER) =>
    fetch(`${url}${path}`, { headers: authHeader(userId) });

  const session = (userId: string, book: Book, endedAt: string, minutes: number, pages = 0) =>
    pool.query(
      `INSERT INTO reading_sessions (user_id, book_id, started_at, ended_at, duration_seconds, counted_minutes, pages_read)
       VALUES ($1, $2, $3, $3, $4, $5, $6)`,
      [userId, book.id.value, endedAt, minutes * 60, minutes, pages],
    );

  const finished = (userId: string, book: Book, finishedOn: string, rating?: number) =>
    Promise.all([
      pool.query(
        `INSERT INTO reading_status (user_id, book_id, status, finished_on) VALUES ($1, $2, 'finished', $3)`,
        [userId, book.id.value, finishedOn],
      ),
      rating === undefined
        ? undefined
        : pool.query(`INSERT INTO reviews (user_id, book_id, rating) VALUES ($1, $2, $3)`, [
            userId,
            book.id.value,
            rating,
          ]),
    ]);

  const register = (id: string, name: string) =>
    users.save(
      User.register({
        id: UserId.of(id),
        email: Email.of(`${name}@example.com`),
        username: Username.of(name),
        displayName: name,
        timezone: TIMEZONE,
      }),
    );

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    await register(READER, 'recap_reader');
    await register(OTHER, 'other_reader');
    circe = await books.saveWithAuthors(Book.create({ title: 'Circe' }), ['Madeline Miller']);
    emma = await books.saveWithAuthors(Book.create({ title: 'Emma' }), ['Jane Austen']);
    dune = await books.saveWithAuthors(Book.create({ title: 'Dune' }), ['Frank Herbert']);
  });

  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('the recap of last month: books, ratings, pages, reading days and streak', async () => {
    await finished(READER, circe, day(3), 4);
    await finished(READER, emma, day(9), 5);
    await finished(READER, dune, `${CURRENT.key}-01`, 3); // this month: not in the recap
    await finished(OTHER, emma, day(9), 1);
    await session(READER, circe, `${day(1)}T15:00:00Z`, 30, 20);
    await session(READER, circe, `${day(2)}T15:00:00Z`, 25, 15);
    await session(READER, emma, `${day(3)}T15:00:00Z`, 3, 2); // under 5 minutes that day
    // 03:30 UTC the next day is still the last evening of the month in New York.
    await session(READER, emma, `${nextIsoDay(MONTH.lastDay)}T03:30:00Z`, 40, 30);
    await session(OTHER, emma, `${day(2)}T15:00:00Z`, 90, 80);

    await withApp(app, async (url) => {
      const res = await get(url, `/me/recaps/${MONTH.key}`);
      assert.equal(res.status, 200);
      const recap = (await res.json()) as RecapDto;

      assert.equal(recap.period, MONTH.key);
      assert.equal(recap.kind, 'month');
      assert.equal(recap.freshStart, false);
      assert.deepEqual(
        recap.booksFinished.map((b) => [b.title, b.authors, b.rating]),
        [
          ['Circe', ['Madeline Miller'], 4],
          ['Emma', ['Jane Austen'], 5],
        ],
      );
      assert.equal(recap.averageRating, 4.5);
      assert.equal(recap.topRatedBook?.title, 'Emma');
      assert.equal(recap.countedMinutes, 98);
      assert.equal(recap.pagesRead, 67);
      assert.equal(recap.readingDays, 3);
      assert.deepEqual(recap.readingDates, [day(1), day(2), MONTH.lastDay]);
      assert.equal(recap.longestStreak, 2);
      assert.equal(recap.longestSessionMinutes, 40);
      assert.equal(recap.challengesJoined, 0);
      assert.equal(recap.challengesWon, 0);
      assert.deepEqual(recap.badges, []);
    });
  });

  test('lists the months that are over with what was read in them', async () => {
    await finished(READER, circe, day(3), 4);
    await session(READER, circe, `${day(1)}T15:00:00Z`, 30, 20);
    await session(READER, emma, `${CURRENT.firstDay}T15:00:00Z`, 30, 20);

    await withApp(app, async (url) => {
      const res = await get(url, '/me/recaps');
      assert.equal(res.status, 200);
      const { monthly } = (await res.json()) as RecapListDto;

      assert.deepEqual(monthly, [
        {
          period: MONTH.key,
          kind: 'month',
          booksFinished: 1,
          countedMinutes: 30,
          freshStart: false,
        },
      ]);
    });
  });

  test('a month without reading is a fresh start', async () => {
    await withApp(app, async (url) => {
      const recap = (await (await get(url, `/me/recaps/${MONTH.key}`)).json()) as RecapDto;

      assert.equal(recap.freshStart, true);
      assert.deepEqual(recap.booksFinished, []);
      assert.equal(recap.averageRating, null);
    });
  });

  test('the recap of last year adds up the year, and the list carries it', async () => {
    await finished(READER, circe, `${YEAR.key}-02-10`, 3);
    await finished(READER, emma, `${YEAR.key}-11-20`, 5);
    await finished(READER, dune, `${THIS_YEAR.key}-01-01`, 4); // this year: not in the recap
    await session(READER, circe, `${YEAR.key}-02-09T15:00:00Z`, 30, 25);
    await session(READER, circe, `${YEAR.key}-02-10T15:00:00Z`, 20, 15);
    // 03:30 UTC on 1 January is still New Year's Eve in New York.
    await session(READER, emma, `${THIS_YEAR.key}-01-01T03:30:00Z`, 45, 40);

    await withApp(app, async (url) => {
      const res = await get(url, `/me/recaps/${YEAR.key}`);
      assert.equal(res.status, 200);
      const recap = (await res.json()) as RecapDto;

      assert.equal(recap.kind, 'year');
      assert.equal(recap.firstDay, `${YEAR.key}-01-01`);
      assert.equal(recap.lastDay, `${YEAR.key}-12-31`);
      assert.deepEqual(
        recap.booksFinished.map((b) => b.title),
        ['Circe', 'Emma'],
      );
      assert.equal(recap.countedMinutes, 95);
      assert.equal(recap.pagesRead, 80);
      assert.deepEqual(recap.readingDates, [
        `${YEAR.key}-02-09`,
        `${YEAR.key}-02-10`,
        `${YEAR.key}-12-31`,
      ]);
      assert.equal(recap.longestStreak, 2);
      assert.equal(recap.topRatedBook?.title, 'Emma');
      assert.equal(recap.averageRating, 4);

      const { yearly } = (await (await get(url, '/me/recaps')).json()) as RecapListDto;
      assert.deepEqual(yearly, [
        { period: YEAR.key, kind: 'year', booksFinished: 2, countedMinutes: 95, freshStart: false },
      ]);
    });
  });

  test('the current month has no recap, a malformed period is refused, a guest is not let in', async () => {
    await withApp(app, async (url) => {
      assert.equal((await get(url, `/me/recaps/${CURRENT.key}`)).status, 404);
      assert.equal((await get(url, `/me/recaps/${THIS_YEAR.key}`)).status, 404);
      assert.equal((await get(url, '/me/recaps/last-month')).status, 400);
      assert.equal((await fetch(`${url}/me/recaps`)).status, 401);
    });
  });
});
