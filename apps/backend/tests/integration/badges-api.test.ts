// @req F-GAM-01 F-PROF-02
import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { BookId } from '../../src/features/book/book.js';
import { ReadingSession } from '../../src/features/reading/session/reading-session.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { DrizzleReadingSessionRepository } from '../../src/features/reading/session/reading-session-repository.js';
import { ReadingStatus } from '../../src/features/reading/status/reading-status.js';
import { DrizzleReadingStatusRepository } from '../../src/features/reading/status/reading-status-repository.js';
import { DrizzleFriendRepository } from '../../src/features/social/friend/friend-repository.js';
import { Friendship } from '../../src/features/social/friend/friend.js';
import {
  DrizzleBadgeQuery,
  type BadgeCatalogueEntry,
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
const SECRET_IDS = ['night-reader', 'early-bird', 'comeback'];
const DAY_MS = 24 * 60 * 60 * 1000;
const LISBON_SUMMER = '2027-07-01';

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
    return (await response.json()) as BadgeCatalogueEntry[];
  };

  const badge = async (url: string, id: BadgeProgress['id']) => {
    const item = (await catalogue(url)).find((candidate) => candidate.id === id);
    assert.ok(item && 'progress' in item, `missing badge ${id}`);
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
      assert.equal(mine.length, 10);
      const first = await badge(url, 'first-book');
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
      assert.equal(strangersCatalogue.length, 10);
      assert.ok(
        strangersCatalogue.every(
          (entry) => entry.earnedAt === null && (!('progress' in entry) || entry.progress === 0),
        ),
      );

      assert.equal(
        (await call(url, 'PATCH', '/me', READER, { profileVisibility: 'public' })).status,
        200,
      );
      assert.deepEqual((await profile(url, STRANGER)).badges, expected);

      // #287: badges belong to the stats part, so they follow the reader's choice for it.
      const statsFor = (stats: string) =>
        call(url, 'PATCH', '/me', READER, { visibility: { stats } });
      assert.equal((await statsFor('friends')).status, 200);
      assert.equal((await profile(url, STRANGER)).badges, null);
      assert.deepEqual((await profile(url, FRIEND)).badges, expected);
      assert.equal((await statsFor('only_me')).status, 200);
      assert.equal((await profile(url, FRIEND)).badges, null);
      assert.deepEqual((await profile(url, READER)).badges, expected);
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

  const completedSession = async (bookId: string, endedAt: Date) => {
    const reader = UserId.of(READER);
    const session = ReadingSession.start(
      reader,
      BookId.of(bookId),
      new Date(endedAt.getTime() - 600_000),
    );
    const repository = new DrizzleReadingSessionRepository(db);
    await repository.save(session);
    session.finish(reader, endedAt);
    await repository.save(session);
  };

  const secretAwards = async () => {
    const { rows } = await pool.query<{ badge_id: string; earned_at: Date }>(
      'SELECT badge_id, earned_at FROM badge_awards WHERE user_id = $1 AND badge_id = ANY($2)',
      [READER, SECRET_IDS],
    );
    return rows;
  };

  for (const [time, expected] of [
    ['00:00', 'night-reader'],
    ['00:40', 'night-reader'],
    ['04:00', 'early-bird'],
    ['05:30', 'early-bird'],
    ['06:00', null],
  ] as const) {
    test(`a first session ending at ${time} in Lisbon earns ${expected ?? 'no secret badge'}`, async () => {
      const [bookId] = await addBooks(1);
      assert.ok(bookId);
      // These instants are one hour earlier in UTC during summer time.
      const endedAt = new Date(`${LISBON_SUMMER}T${time}:00+01:00`);
      await completedSession(bookId, endedAt);
      assert.deepEqual(
        await secretAwards(),
        expected ? [{ badge_id: expected, earned_at: endedAt }] : [],
      );
    });
  }

  test('Comeback awards a reader whose last session ended 31 days earlier', async () => {
    const [bookId] = await addBooks(1);
    assert.ok(bookId);
    const endedAt = new Date(Date.now() + DAY_MS);
    const previousEnd = new Date(endedAt.getTime() - 31 * DAY_MS);
    await completedSession(bookId, previousEnd);
    await completedSession(bookId, endedAt);
    assert.equal(
      (await secretAwards())
        .find(({ badge_id }) => badge_id === 'comeback')
        ?.earned_at.toISOString(),
      endedAt.toISOString(),
    );
  });

  test('Comeback measures from the most recent session and counts exactly 30 elapsed days', async () => {
    const [bookId] = await addBooks(1);
    assert.ok(bookId);
    const endedAt = new Date(Date.now() + DAY_MS);
    await completedSession(bookId, new Date(endedAt.getTime() - 31 * DAY_MS));
    await completedSession(bookId, new Date(endedAt.getTime() - 30 * DAY_MS + 1));
    await completedSession(bookId, endedAt);
    assert.ok(!(await secretAwards()).some(({ badge_id }) => badge_id === 'comeback'));
    await completedSession(bookId, new Date(endedAt.getTime() + 30 * DAY_MS));
    assert.ok((await secretAwards()).some(({ badge_id }) => badge_id === 'comeback'));
  });

  test('release backfill ignores historical secret eligibility and history establishes a later Comeback', async () => {
    const [bookId] = await addBooks(1);
    assert.ok(bookId);
    const endedAt = new Date('2027-07-01T12:00:00Z');
    await pool.query(
      `INSERT INTO reading_sessions (user_id, book_id, started_at, ended_at, counted_minutes)
       VALUES ($1, $2, '2027-04-01T00:00Z', '2027-04-01T00:10Z', 10),
              ($1, $2, '2027-05-31T04:00Z', '2027-05-31T04:10Z', 10)`,
      [READER, bookId],
    );
    for (let run = 0; run < 2; run++) {
      assert.deepEqual(await backfillBadges(db), { readers: 3, awards: 0 });
      assert.deepEqual(await secretAwards(), []);
    }

    const historical = ReadingSession.start(
      UserId.of(READER),
      BookId.of(bookId),
      new Date('2027-05-31T04:20Z'),
    );
    historical.finish(UserId.of(READER), new Date('2027-05-31T04:30Z'));
    await new DrizzleReadingSessionRepository(db).save(historical);
    assert.deepEqual(await secretAwards(), []);

    await completedSession(bookId, endedAt);
    assert.deepEqual(await secretAwards(), [{ badge_id: 'comeback', earned_at: endedAt }]);
  });

  test('the catalogue masks secrets until earned, and retrying a finish keeps the award', async (t) => {
    const [bookId] = await addBooks(1);
    const end = new Date(`${LISBON_SUMMER}T00:40:00+01:00`);
    const {
      rows: [session],
    } = await pool.query<{ id: string }>(
      `INSERT INTO reading_sessions (user_id, book_id, started_at)
       VALUES ($1, $2, $3::timestamptz - interval '10 minutes') RETURNING id`,
      [READER, bookId, end],
    );
    assert.ok(session);
    t.mock.timers.enable({ apis: ['Date'], now: end });

    await withApp(app, async (url) => {
      const locked = (await catalogue(url)).filter((entry) => !('progress' in entry));
      assert.equal(locked.length, 3);
      assert.equal(new Set(locked.map(({ id }) => id)).size, 3);
      for (const entry of locked) {
        assert.deepEqual(entry, { id: entry.id, name: '???', earnedAt: null });
        assert.match(entry.id, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
      }
      assert.deepEqual(
        (await catalogue(url)).filter((entry) => !('progress' in entry)),
        locked,
      );
      await call(url, 'PATCH', '/me', READER, { profileVisibility: 'public' });
      assert.deepEqual((await profile(url, STRANGER)).badges, []);

      const finish = () => call(url, 'PATCH', `/reading-sessions/${session.id}/finish`, READER);
      t.mock.method(console, 'error', () => {});
      await pool.query(
        "ALTER TABLE badge_awards ADD CONSTRAINT test_reject_night CHECK (badge_id <> 'night-reader')",
      );
      try {
        assert.equal((await finish()).status, 500);
        const { rows } = await pool.query('SELECT ended_at FROM reading_sessions WHERE id = $1', [
          session.id,
        ]);
        assert.equal(rows[0]?.ended_at, null);
        assert.deepEqual(await secretAwards(), []);
      } finally {
        await pool.query('ALTER TABLE badge_awards DROP CONSTRAINT test_reject_night');
      }
      const retries = await Promise.all([finish(), finish()]);
      assert.deepEqual(retries.map(({ status }) => status).sort(), [200, 409]);
      const unlocked = await badge(url, 'night-reader');
      assert.match(unlocked.iconUrl ?? '', /^data:image\/svg\+xml,%3Csvg/);
      const earned = {
        id: 'night-reader',
        name: 'Night Reader',
        description: 'Finish a timed reading session from 00:00 until 04:00 in your timezone.',
        icon: 'moon',
        iconUrl: unlocked.iconUrl,
        earnedAt: end.toISOString(),
      };
      assert.deepEqual(unlocked, {
        ...earned,
        progress: 1,
        target: 1,
        unit: 'sessions',
      });
      const stillLocked = (await catalogue(url)).filter((entry) => !('progress' in entry));
      assert.equal(stillLocked.length, 2);
      assert.ok(stillLocked.every((entry) => locked.some(({ id }) => entry.id === id)));
      assert.deepEqual((await profile(url, STRANGER)).badges, [earned]);

      t.mock.timers.setTime(end.getTime() + 60_000);
      assert.equal((await finish()).status, 409);
      assert.ok(bookId);
      await completedSession(bookId, new Date());
      assert.deepEqual(await secretAwards(), [{ badge_id: 'night-reader', earned_at: end }]);

      await call(url, 'PATCH', '/me', READER, { profileVisibility: 'private' });
      assert.equal((await profile(url, STRANGER)).badges, null);
    });
  });
});
