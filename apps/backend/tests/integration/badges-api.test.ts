// @req F-GAM-01 F-PROF-02
import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { BookId } from '../../src/features/book/book.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { DrizzleReadingSessionRepository } from '../../src/features/reading/session/reading-session-repository.js';
import { ReadingStatus } from '../../src/features/reading/status/reading-status.js';
import { DrizzleReadingStatusRepository } from '../../src/features/reading/status/reading-status-repository.js';
import { DrizzleFriendRepository } from '../../src/features/social/friend/friend-repository.js';
import { Friendship } from '../../src/features/social/friend/friend.js';
import {
  DrizzleBadgeQuery,
  type BadgeProgress,
} from '../../src/features/statistics/badge-query.js';
import { backfillBadges } from '../../src/features/statistics/badge-award-repository.js';
import { ReadingStreak } from '../../src/features/statistics/reading-streak.js';
import { DrizzleStreakRepository } from '../../src/features/statistics/streak-repository.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import type { UserProfileView } from '../../src/features/user/user-service.js';
import { UserId } from '../../src/features/user/user.js';
import { isoDayInTimezone, previousIsoDay } from '../../src/utils/calendar.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const READER = '21900000-0000-4000-8000-000000000001';
const FRIEND = '21900000-0000-4000-8000-000000000002';
const STRANGER = '21900000-0000-4000-8000-000000000003';
const TABLES = ['users', 'books', 'groups'];

describe('Reading badges (F-GAM-01)', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const friendRepository = new DrizzleFriendRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    badgeQuery: new DrizzleBadgeQuery(db),
    bookRepository: new DrizzleBookRepository(db),
    friendRepository,
    readingSessionRepository: new DrizzleReadingSessionRepository(db),
    readingStatusRepository: new DrizzleReadingStatusRepository(db),
    streakRepository: new DrizzleStreakRepository(db),
    userRepository: new DrizzleUserRepository(db),
  });

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    await pool.query(
      `INSERT INTO users (id, email, username, display_name, timezone) VALUES
        ($1, 'reader@example.test', 'reader', 'Reader', 'Europe/Lisbon'),
        ($2, 'friend@example.test', 'friend', 'Friend', 'Europe/Lisbon'),
        ($3, 'stranger@example.test', 'stranger', 'Stranger', 'Europe/Lisbon')`,
      [READER, FRIEND, STRANGER],
    );
  });

  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  const call = (url: string, method: string, path: string, userId: string, body?: object) =>
    fetch(`${url}${path}`, {
      method,
      headers: { ...authHeader(userId), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const addBooks = async (count: number) => {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO books (title, page_count)
       SELECT 'Badge test book ' || n, 200 FROM generate_series(1, $1) AS n
       RETURNING id`,
      [count],
    );
    return rows.map(({ id }) => id);
  };

  const catalogue = async (url: string, readerId = READER, path = '/me/badges') => {
    const response = await call(url, 'GET', path, readerId);
    assert.equal(response.status, 200);
    return (await response.json()) as BadgeProgress[];
  };

  const badge = async (url: string, id: BadgeProgress['id']) => {
    const item = (await catalogue(url)).find((candidate) => candidate.id === id);
    assert.ok(item, `missing badge ${id}`);
    return item;
  };

  const profile = async (url: string, viewer: string) => {
    const response = await call(url, 'GET', '/users/reader', viewer);
    assert.equal(response.status, 200);
    return (await response.json()) as UserProfileView;
  };

  test('the tenth finished book awards Ten Books once and keeps its earned date on retries and removal', async () => {
    const books = await addBooks(10);
    await pool.query(
      `INSERT INTO reading_status (user_id, book_id, status)
       SELECT $1, book_id, 'finished' FROM unnest($2::uuid[]) AS book_id`,
      [READER, books.slice(0, 9)],
    );
    const tenth = books[9];

    await withApp(app, async (url) => {
      const before = await badge(url, 'ten-books');
      assert.equal(before.progress, 9);
      assert.equal(before.target, 10);
      assert.equal(before.earnedAt, null);

      const finish = () => call(url, 'PUT', `/library/${tenth}`, READER, { status: 'finished' });
      assert.equal((await finish()).status, 200);
      const earned = await badge(url, 'ten-books');
      assert.ok(earned.earnedAt);
      assert.equal(earned.progress, 10);
      assert.equal(
        (await profile(url, READER)).badges?.find((b) => b.id === earned.id)?.earnedAt,
        earned.earnedAt,
      );

      assert.equal((await finish()).status, 200);
      assert.equal((await call(url, 'DELETE', `/library/${tenth}`, READER)).status, 204);
      assert.deepEqual(await badge(url, 'ten-books'), { ...earned, progress: 9 });
      const { rowCount } = await pool.query(
        `SELECT 1 FROM badge_awards WHERE user_id = $1 AND badge_id = 'ten-books'`,
        [READER],
      );
      assert.equal(rowCount, 1);
    });
  });

  test('a six-day streak becomes Week Warrior and the award survives a missed day', async () => {
    const [bookId] = await addBooks(1);
    const yesterday = previousIsoDay(isoDayInTimezone(new Date(), 'Europe/Lisbon'));
    await pool.query(
      'UPDATE users SET current_streak = 6, longest_streak = 6, last_read_date = $2 WHERE id = $1',
      [READER, yesterday],
    );

    await withApp(app, async (url) => {
      const before = await badge(url, 'week-warrior');
      assert.equal(before.progress, 6);
      assert.equal(before.target, 7);
      assert.equal(before.earnedAt, null);

      assert.equal(
        (await call(url, 'PUT', `/library/${bookId}`, READER, { status: 'in-progress' })).status,
        200,
      );
      assert.equal(
        (await call(url, 'PUT', `/library/${bookId}`, READER, { status: 'finished' })).status,
        200,
      );
      const earned = await badge(url, 'week-warrior');
      assert.ok(earned.earnedAt);
      assert.equal(earned.progress, 7);

      await pool.query('UPDATE users SET last_read_date = $2 WHERE id = $1', [
        READER,
        previousIsoDay(yesterday),
      ]);
      assert.deepEqual(await badge(url, 'week-warrior'), { ...earned, progress: 0 });
    });
  });

  test('the catalogue is private and profiles only show awards to viewers with access', async () => {
    const [bookId] = await addBooks(1);
    const friendship = Friendship.request(UserId.of(READER), UserId.of(FRIEND), new Date());
    friendship.accept(UserId.of(FRIEND), new Date());
    await friendRepository.save(friendship);

    await withApp(app, async (url) => {
      assert.equal((await fetch(`${url}/me/badges`)).status, 401);
      assert.equal(
        (await call(url, 'PUT', `/library/${bookId}`, READER, { status: 'finished' })).status,
        200,
      );
      const mine = await catalogue(url);
      assert.equal(mine.length, 7);
      const first = mine.find(({ id }) => id === 'first-book')!;
      assert.ok(first.earnedAt);
      assert.equal((await profile(url, STRANGER)).badges, null);
      const expected = [
        {
          id: first.id,
          name: first.name,
          description: first.description,
          earnedAt: first.earnedAt,
        },
      ];
      assert.deepEqual((await profile(url, FRIEND)).badges, expected);
      const strangersCatalogue = await catalogue(url, STRANGER, `/me/badges?userId=${READER}`);
      assert.equal(strangersCatalogue.length, 7);
      assert.ok(
        strangersCatalogue.every(({ earnedAt, progress }) => earnedAt === null && progress === 0),
      );

      assert.equal(
        (await call(url, 'PATCH', '/me', READER, { profileVisibility: 'public' })).status,
        200,
      );
      assert.deepEqual((await profile(url, STRANGER)).badges, expected);
    });
  });

  test('finishing a timed session can award Marathon, Thousand Minutes and Group Reader', async () => {
    const [bookId] = await addBooks(1);
    const {
      rows: [club],
    } = await pool.query<{ id: string }>(
      `INSERT INTO groups (name, description, kind, admin_id) VALUES ('Club', '', 'book-club', $1)
       RETURNING id`,
      [READER],
    );
    assert.ok(club);
    await pool.query('INSERT INTO book_clubs (group_id) VALUES ($1)', [club.id]);
    await pool.query('INSERT INTO member (group_id, user_id) VALUES ($1, $2)', [club.id, READER]);
    await pool.query(
      `INSERT INTO book_club_rounds (book_club_id, book_id, round_number, start, deadline)
       VALUES ($1, $2, 1, (now() AT TIME ZONE 'UTC')::date, (now() AT TIME ZONE 'UTC')::date + 7)`,
      [club.id, bookId],
    );
    await pool.query(
      `INSERT INTO reading_sessions (user_id, book_id, started_at, ended_at, counted_minutes)
       SELECT $1, $2, now() - n * interval '1 day' - interval '165 minutes',
              now() - n * interval '1 day', 165
       FROM generate_series(1, 5) AS n`,
      [READER, bookId],
    );
    const {
      rows: [session],
    } = await pool.query<{ id: string }>(
      `INSERT INTO reading_sessions (user_id, book_id, started_at, start_page)
       VALUES ($1, $2, now() - interval '3 hours 1 minute', 0) RETURNING id`,
      [READER, bookId],
    );
    assert.ok(session);

    await withApp(app, async (url) => {
      assert.equal(
        (await call(url, 'PUT', `/library/${bookId}`, READER, { status: 'in-progress' })).status,
        200,
      );
      assert.equal((await badge(url, 'thousand-minutes')).earnedAt, null);
      assert.equal((await badge(url, 'marathon')).earnedAt, null);
      assert.equal((await badge(url, 'group-reader')).earnedAt, null);
      assert.equal(
        (
          await call(url, 'PATCH', `/reading-sessions/${session.id}/finish`, READER, {
            endPage: 200,
          })
        ).status,
        200,
      );
      for (const id of ['marathon', 'thousand-minutes', 'group-reader'] as const) {
        assert.ok((await badge(url, id)).earnedAt, `${id} should be awarded`);
      }
    });
  });

  test('two concurrent finishes that together reach ten books record one award', async () => {
    const books = await addBooks(10);
    await pool.query(
      `INSERT INTO reading_status (user_id, book_id, status)
       SELECT $1, book_id, 'finished' FROM unnest($2::uuid[]) AS book_id`,
      [READER, books.slice(0, 8)],
    );

    await withApp(app, async (url) => {
      const results = await Promise.all(
        books
          .slice(8)
          .map((bookId) => call(url, 'PUT', `/library/${bookId}`, READER, { status: 'finished' })),
      );
      assert.deepEqual(
        results.map(({ status }) => status),
        [200, 200],
      );
      const tenBooks = await badge(url, 'ten-books');
      assert.equal(tenBooks.progress, 10);
      assert.ok(tenBooks.earnedAt);
      assert.equal(
        (await profile(url, READER)).badges?.filter(({ id }) => id === 'ten-books').length,
        1,
      );
    });
  });

  test('a finished book and its award roll back together', async () => {
    const [bookId] = await addBooks(1);
    const reader = UserId.of(READER);
    const book = BookId.of(bookId);
    const status = ReadingStatus.create(reader, book);
    status.changeStatus('finished', null);

    await assert.rejects(
      db.transaction(async (tx) => {
        await new DrizzleReadingStatusRepository(tx).save(status);
        assert.equal(
          (await new DrizzleReadingStatusRepository(tx).findByUserAndBook(reader, book))?.status,
          'finished',
        );
        assert.equal((await new DrizzleBadgeQuery(tx).earnedFor(reader))[0]?.id, 'first-book');
        throw new Error('test rollback');
      }),
      /test rollback/,
    );
    assert.equal(
      await new DrizzleReadingStatusRepository(db).findByUserAndBook(reader, book),
      null,
    );
    assert.deepEqual(await new DrizzleBadgeQuery(db).earnedFor(reader), []);
  });

  test('a rejected session award rolls back the finish and allows a retry', async (t) => {
    t.mock.method(console, 'error', () => {});
    const [bookId] = await addBooks(1);
    const {
      rows: [session],
    } = await pool.query<{ id: string }>(
      `INSERT INTO reading_sessions (user_id, book_id, started_at)
       VALUES ($1, $2, now() - interval '3 hours 1 minute') RETURNING id`,
      [READER, bookId],
    );
    assert.ok(session);
    await withApp(app, async (url) => {
      const finish = () => call(url, 'PATCH', `/reading-sessions/${session.id}/finish`, READER);
      await pool.query(
        "ALTER TABLE badge_awards ADD CONSTRAINT test_reject_marathon CHECK (badge_id <> 'marathon')",
      );
      try {
        assert.equal((await finish()).status, 500);
        const { rows } = await pool.query<{ ended_at: Date | null }>(
          'SELECT ended_at FROM reading_sessions WHERE id = $1',
          [session.id],
        );
        assert.equal(rows[0]?.ended_at, null);
        assert.equal((await badge(url, 'marathon')).earnedAt, null);
      } finally {
        await pool.query('ALTER TABLE badge_awards DROP CONSTRAINT test_reject_marathon');
      }
      const retries = await Promise.all([finish(), finish()]);
      assert.deepEqual(retries.map(({ status }) => status).sort(), [200, 409]);
      const award = await badge(url, 'marathon');
      assert.ok(award.earnedAt);
      assert.equal((await finish()).status, 409);
      assert.deepEqual(await badge(url, 'marathon'), award);
    });
  });

  test('a streak and its badge both roll back with the streak save transaction', async () => {
    const reader = UserId.of(READER);
    const streak = ReadingStreak.reconstitute({
      userId: reader,
      streakType: 'daily',
      currentStreak: 7,
      longestStreak: 7,
      lastReadDate: '2026-11-15',
    });
    await assert.rejects(
      db.transaction(async (tx) => {
        await new DrizzleStreakRepository(tx).save(streak);
        assert.equal((await new DrizzleBadgeQuery(tx).earnedFor(reader))[0]?.id, 'week-warrior');
        throw new Error('test rollback');
      }),
      /test rollback/,
    );
    assert.equal((await new DrizzleStreakRepository(db).findByUser(reader)).longestStreak, 0);
    assert.deepEqual(await new DrizzleBadgeQuery(db).earnedFor(reader), []);
  });

  test('the TypeScript backfill awards historical progress once and preserves legacy earned dates', async () => {
    const books = await addBooks(12);
    await pool.query(
      `INSERT INTO reading_status (user_id, book_id, status, finished_on)
       SELECT $1, book_id, 'finished', '2026-11-15' FROM unnest($2::uuid[]) AS book_id`,
      [READER, books],
    );
    await pool.query(
      `WITH club_group AS (
         INSERT INTO groups (name, description, kind, admin_id) VALUES ('Club', '', 'book-club', $1)
         RETURNING id
       ), club AS (
         INSERT INTO book_clubs (group_id) SELECT id FROM club_group RETURNING group_id
       ), membership AS (
         INSERT INTO member (group_id, user_id, joined_at)
         SELECT group_id, $1, '2026-11-12 12:00Z' FROM club
       )
       INSERT INTO book_club_rounds (book_club_id, book_id, round_number, start, deadline)
       SELECT group_id, $2, 1, '2026-11-10', '2026-11-17' FROM club`,
      [READER, books[0]],
    );
    await pool.query(
      `UPDATE users SET current_streak = 0, longest_streak = 30,
       last_read_date = (now() AT TIME ZONE 'UTC')::date - 10 WHERE id = $1`,
      [READER],
    );
    await pool.query(
      `INSERT INTO reading_sessions (user_id, book_id, started_at, ended_at, counted_minutes)
       VALUES ($1, $3, now() - interval '23 hours', now() - interval '11 hours', 720),
              ($1, $3, now() - interval '6 hours', now(), 280),
              ($2, $3, now(), NULL, 1000)`,
      [READER, STRANGER, books[0]],
    );
    const legacyDate = new Date('2026-11-17T00:00:00Z');
    await pool.query(
      "INSERT INTO badge_awards (user_id, badge_id, earned_at) VALUES ($1, 'first-book', $2)",
      [READER, legacyDate],
    );
    const awards = () =>
      pool.query<{ badge_id: string; earned_at: Date; user_id: string }>(
        'SELECT badge_id, earned_at, user_id FROM badge_awards ORDER BY badge_id',
      );
    assert.equal((await awards()).rowCount, 1);

    assert.deepEqual(await backfillBadges(db), { readers: 3, awards: 6 });
    const firstRun = (await awards()).rows;
    assert.deepEqual(
      firstRun.map(({ badge_id }) => badge_id),
      [
        'first-book',
        'group-reader',
        'marathon',
        'month-master',
        'ten-books',
        'thousand-minutes',
        'week-warrior',
      ],
    );
    assert.ok(
      firstRun.every(({ earned_at, user_id }) => earned_at instanceof Date && user_id === READER),
    );
    assert.deepEqual(firstRun[0]?.earned_at, legacyDate);

    assert.deepEqual(await backfillBadges(db), { readers: 3, awards: 0 });
    assert.deepEqual((await awards()).rows, firstRun);
  });
});
