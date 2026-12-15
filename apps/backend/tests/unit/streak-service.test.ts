// @req F-READ-04
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Book } from '../../src/features/book/book.js';
import { ReadingSessionService } from '../../src/features/reading/session/reading-session-service.js';
import { ReadingStatusService } from '../../src/features/reading/status/reading-status-service.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { ReadingStreak } from '../../src/features/statistics/reading-streak.js';
import { StreakService } from '../../src/features/statistics/streak-service.js';
import {
  dayMinutesCountForStreak,
  progressCountsForStreak,
} from '../../src/features/statistics/streak-rules.js';
import { InvalidValueError, NotFoundError } from '../../src/utils/errors.js';
import {
  InMemoryBookRepository,
  InMemoryReadingSessionRepository,
  InMemoryReadingStatusRepository,
  InMemoryStreakRepository,
  InMemoryUserRepository,
} from '../helpers/in-memory-repositories.js';

const USER_ID = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

interface StreakOverrides {
  currentStreak?: number;
  longestStreak?: number;
  lastReadDate?: string | null;
  timezone?: string;
}

const makeUser = (overrides?: StreakOverrides) =>
  User.reconstitute({
    id: UserId.of(USER_ID),
    email: Email.of('reader@example.com'),
    username: Username.of('reader'),
    displayName: 'Reader',
    photoUrl: null,
    bio: null,
    timezone: overrides?.timezone ?? 'Europe/Lisbon',
    profileVisibility: 'private',
    createdAt: new Date('2026-01-01T00:00:00Z'),
  });

const makeStreak = (overrides?: StreakOverrides) =>
  ReadingStreak.reconstitute({
    userId: UserId.of(USER_ID),
    streakType: 'daily',
    currentStreak: overrides?.currentStreak ?? 0,
    longestStreak: overrides?.longestStreak ?? 0,
    lastReadDate: overrides?.lastReadDate ?? null,
  });

/** Stores the reader and their streak, as two separate aggregates. */
const seedReader = async (
  users: InMemoryUserRepository,
  streaks: InMemoryStreakRepository,
  overrides?: StreakOverrides,
) => {
  const user = makeUser(overrides);
  await users.save(user);
  await streaks.save(makeStreak(overrides));
  return user;
};

/** Noon in Lisbon (UTC+0 in November), so the day is the same in UTC and in the reader's zone. */
const noon = (day: string) => new Date(`${day}T12:00:00Z`);

describe('ReadingStreak aggregate', () => {
  test('first reading day starts the streak at 1', () => {
    const streak = makeStreak();
    assert.strictEqual(streak.recordReadingDay('2026-11-16'), true);
    assert.strictEqual(streak.currentStreak, 1);
    assert.strictEqual(streak.longestStreak, 1);
    assert.strictEqual(streak.lastReadDate, '2026-11-16');
  });

  test('reading again on the same day changes nothing', () => {
    const streak = makeStreak({ currentStreak: 5, longestStreak: 10, lastReadDate: '2026-11-16' });
    assert.strictEqual(streak.recordReadingDay('2026-11-16'), false);
    assert.strictEqual(streak.currentStreak, 5);
    assert.strictEqual(streak.longestStreak, 10);
  });

  test('reading the day after the last reading day grows the streak', () => {
    const streak = makeStreak({ currentStreak: 3, longestStreak: 5, lastReadDate: '2026-11-15' });
    assert.strictEqual(streak.recordReadingDay('2026-11-16'), true);
    assert.strictEqual(streak.currentStreak, 4);
    assert.strictEqual(streak.longestStreak, 5);
  });

  test('the longest streak follows the current one when it is beaten', () => {
    const streak = makeStreak({ currentStreak: 5, longestStreak: 5, lastReadDate: '2026-11-15' });
    streak.recordReadingDay('2026-11-16');
    assert.strictEqual(streak.currentStreak, 6);
    assert.strictEqual(streak.longestStreak, 6);
  });

  test('a missed day restarts the streak at 1 and keeps the longest', () => {
    const streak = makeStreak({ currentStreak: 9, longestStreak: 14, lastReadDate: '2026-11-13' });
    streak.recordReadingDay('2026-11-16');
    assert.strictEqual(streak.currentStreak, 1);
    assert.strictEqual(streak.longestStreak, 14);
  });

  test('the streak grows across month boundaries', () => {
    const streak = makeStreak({ currentStreak: 2, longestStreak: 2, lastReadDate: '2026-10-31' });
    streak.recordReadingDay('2026-11-01');
    assert.strictEqual(streak.currentStreak, 3);
  });

  test('rejects a day that is not YYYY-MM-DD', () => {
    assert.throws(() => makeStreak().recordReadingDay('16/11/2026'), InvalidValueError);
  });

  test('on keeps the streak alive until the end of the day after the last read', () => {
    const streak = makeStreak({ currentStreak: 3, longestStreak: 7, lastReadDate: '2026-11-15' });
    assert.deepStrictEqual(streak.on('2026-11-15'), {
      currentStreak: 3,
      longestStreak: 7,
      readToday: true,
    });
    assert.deepStrictEqual(streak.on('2026-11-16'), {
      currentStreak: 3,
      longestStreak: 7,
      readToday: false,
    });
    assert.deepStrictEqual(streak.on('2026-11-17'), {
      currentStreak: 0,
      longestStreak: 7,
      readToday: false,
    });
  });

  test('a new reader has no streak', () => {
    assert.deepStrictEqual(makeStreak().on('2026-11-16'), {
      currentStreak: 0,
      longestStreak: 0,
      readToday: false,
    });
  });
});

describe('Streak rules', () => {
  test('a day counts from 5 counted minutes in total', () => {
    assert.strictEqual(dayMinutesCountForStreak(4), false);
    assert.strictEqual(dayMinutesCountForStreak(5), true);
    assert.strictEqual(dayMinutesCountForStreak(45), true);
  });

  test('progress on a book being read counts from 5 pages forward', () => {
    const reading = (page: number) => ({ status: 'in-progress' as const, page });
    assert.strictEqual(progressCountsForStreak(reading(10), reading(14)), false);
    assert.strictEqual(progressCountsForStreak(reading(10), reading(15)), true);
    assert.strictEqual(progressCountsForStreak(reading(50), reading(30)), false);
  });

  test('finishing a book that was being read counts', () => {
    assert.strictEqual(
      progressCountsForStreak(
        { status: 'in-progress', page: 300 },
        { status: 'finished', page: 302 },
      ),
      true,
    );
  });

  test('changes that do not come from reading do not count', () => {
    // Marking a shelved book as finished, or starting a book at a later page.
    assert.strictEqual(
      progressCountsForStreak({ status: 'not-started', page: 0 }, { status: 'finished', page: 0 }),
      false,
    );
    assert.strictEqual(
      progressCountsForStreak(
        { status: 'not-started', page: 0 },
        { status: 'in-progress', page: 120 },
      ),
      false,
    );
    assert.strictEqual(
      progressCountsForStreak(
        { status: 'in-progress', page: 10 },
        { status: 'did-not-finish', page: 10 },
      ),
      false,
    );
  });
});

describe('StreakService', () => {
  let users: InMemoryUserRepository;
  let stored: InMemoryStreakRepository;
  let now: Date;
  let streaks: StreakService;
  const seed = (overrides?: StreakOverrides) => seedReader(users, stored, overrides);
  const storedStreak = () => stored.findByUser(UserId.of(USER_ID));

  beforeEach(() => {
    users = new InMemoryUserRepository();
    stored = new InMemoryStreakRepository();
    now = noon('2026-11-16');
    streaks = new StreakService(users, stored, undefined, () => now);
  });

  test('recordReadToday saves the new streak', async () => {
    await seed({ currentStreak: 7, longestStreak: 7, lastReadDate: '2026-11-15' });

    const result = await streaks.recordReadToday(USER_ID);

    assert.strictEqual(result.updated, true);
    const saved = await storedStreak();
    assert.strictEqual(saved.currentStreak, 8);
    assert.strictEqual(saved.longestStreak, 8);
    assert.strictEqual(saved.lastReadDate, '2026-11-16');
  });

  test('recordReadToday uses the day in the reader timezone', async () => {
    await seed({
      currentStreak: 1,
      longestStreak: 1,
      lastReadDate: '2026-11-16',
      timezone: 'Asia/Tokyo',
    });

    // 16:00 UTC on the 16th is already the 17th in Tokyo.
    const result = await streaks.recordReadToday(USER_ID, new Date('2026-11-16T16:00:00Z'));

    assert.strictEqual(result.streak.lastReadDate, '2026-11-17');
    assert.strictEqual(result.streak.currentStreak, 2);
  });

  test('recordReadToday for an unknown user throws NotFoundError', async () => {
    await assert.rejects(streaks.recordReadToday(USER_ID), NotFoundError);
  });

  // Regression for PR #160: the streak got stuck at 1 because the "already hit today"
  // flag was never reset, and the "skipped days" case never recovered.
  test('reading on consecutive days grows the streak and a gap restarts it', async () => {
    await seed();
    const readOn = async (day: string) => {
      now = noon(day);
      await streaks.recordReadToday(USER_ID);
      // A second read on the same day must not change anything.
      await streaks.recordReadToday(USER_ID);
      return streaks.calculateStreakStatus(USER_ID);
    };

    assert.strictEqual((await readOn('2026-11-16')).currentStreak, 1); // Mon
    assert.strictEqual((await readOn('2026-11-17')).currentStreak, 2); // Tue
    assert.strictEqual((await readOn('2026-11-18')).currentStreak, 3); // Wed

    // Thu: not read yet, the streak is still alive.
    now = noon('2026-11-19');
    assert.strictEqual((await streaks.calculateStreakStatus(USER_ID)).currentStreak, 3);
    // Fri: Thursday was missed, the streak is broken.
    now = noon('2026-11-20');
    const friday = await streaks.calculateStreakStatus(USER_ID);
    assert.deepStrictEqual([friday.currentStreak, friday.longestStreak], [0, 3]);

    const saturday = await readOn('2026-11-21'); // Sat
    assert.strictEqual(saturday.currentStreak, 1);
    assert.strictEqual(saturday.longestStreak, 3);
    assert.strictEqual(saturday.readToday, true);
  });

  test('calculateStreakStatus reports the live streak', async () => {
    await seed({ currentStreak: 3, longestStreak: 5, lastReadDate: '2026-11-15' });

    assert.deepStrictEqual(await streaks.calculateStreakStatus(USER_ID), {
      currentStreak: 3,
      longestStreak: 5,
      readToday: false,
      lastReadDate: '2026-11-15',
      streakType: 'daily',
    });
  });

  test('the calendar marks days with 5+ minutes in total and the current run', async () => {
    // Current run: 14, 15, 16 (the 14th came from page progress, so it has no session).
    await seed({ currentStreak: 3, longestStreak: 5, lastReadDate: '2026-11-16' });
    const sessions = {
      async findCompletedSessions() {
        return [
          { endedAt: noon('2026-11-16'), countedMinutes: 15 },
          { endedAt: noon('2026-11-15'), countedMinutes: 25 },
          { endedAt: noon('2026-11-10'), countedMinutes: 3 }, // too short on its own
          { endedAt: noon('2026-11-08'), countedMinutes: 3 }, // 3 + 2 = 5 on the 8th
          { endedAt: new Date('2026-11-08T21:00:00Z'), countedMinutes: 2 },
          { endedAt: noon('2026-11-01'), countedMinutes: 30 },
        ];
      },
    };
    const calendar = await new StreakService(users, stored, sessions, () => now).getStreakCalendar(
      USER_ID,
    );

    assert.strictEqual(calendar.length, 28);
    assert.deepStrictEqual(calendar.at(-1), { date: '2026-11-16', read: true });
    const read = calendar.filter((d) => d.read).map((d) => d.date);
    assert.deepStrictEqual(read, [
      '2026-11-01',
      '2026-11-08',
      '2026-11-14',
      '2026-11-15',
      '2026-11-16',
    ]);
  });

  test('summaryFor gives the live streak and the 28-day calendar in one shape', async () => {
    const user = await seed({ currentStreak: 2, longestStreak: 9, lastReadDate: '2026-11-15' });

    const summary = await streaks.summaryFor(user);

    assert.deepStrictEqual(
      { ...summary, days: summary.days.length },
      {
        current: 2,
        longest: 9,
        readToday: false,
        lastReadDate: '2026-11-15',
        streakType: 'daily',
        freezesLeft: 0,
        days: 28,
      },
    );
    assert.deepStrictEqual(
      summary.days.filter((d) => d.read).map((d) => d.date),
      ['2026-11-14', '2026-11-15'],
    );
  });

  test('recordSession counts the day once its sessions add up to 5 minutes', async () => {
    await seed({ currentStreak: 1, longestStreak: 1, lastReadDate: '2026-11-15' });
    const ended: { endedAt: Date; countedMinutes: number }[] = [];
    const withSessions = new StreakService(
      users,
      stored,
      { findCompletedSessions: async () => [...ended] },
      () => now,
    );
    const finish = (at: string, minutes: number) => {
      ended.push({ endedAt: new Date(at), countedMinutes: minutes });
      return withSessions.recordSession(USER_ID, new Date(at), minutes);
    };

    // The 15th's 4 minutes do not help the 16th.
    ended.push({ endedAt: new Date('2026-11-15T22:00:00Z'), countedMinutes: 4 });
    assert.strictEqual((await finish('2026-11-16T09:00:00Z', 3)).updated, false);
    const second = await finish('2026-11-16T18:00:00Z', 2);

    assert.strictEqual(second.updated, true);
    assert.strictEqual(second.streak.currentStreak, 2);
    assert.strictEqual(second.streak.lastReadDate, '2026-11-16');
  });

  test('recordSession without a session reader uses the minutes of that session', async () => {
    await seed();

    assert.strictEqual((await streaks.recordSession(USER_ID, now, 4)).updated, false);
    assert.strictEqual((await streaks.recordSession(USER_ID, now, 5)).streak.currentStreak, 1);
  });

  test('the calendar does not mark today before the reader reads', async () => {
    await seed({ currentStreak: 2, longestStreak: 2, lastReadDate: '2026-11-15' });
    const calendar = await streaks.getStreakCalendar(USER_ID);
    assert.deepStrictEqual(calendar.at(-1), { date: '2026-11-16', read: false });
    assert.deepStrictEqual(calendar.at(-2), { date: '2026-11-15', read: true });
  });
});

// The triggers use the real services, so the order "save the session, then update the
// streak" is covered (PR #160: the saved session made the streak skip the update).
describe('Streak triggers', () => {
  let users: InMemoryUserRepository;
  let books: InMemoryBookRepository;
  let sessions: InMemoryReadingSessionRepository;
  let statuses: ReadingStatusService;
  let readingSessions: ReadingSessionService;
  let book: Book;
  let now: Date;

  const advanceMinutes = (minutes: number) => {
    now = new Date(now.getTime() + minutes * 60_000);
  };
  let stored: InMemoryStreakRepository;
  const streak = () => stored.findByUser(UserId.of(USER_ID));

  beforeEach(async () => {
    users = new InMemoryUserRepository();
    stored = new InMemoryStreakRepository();
    books = new InMemoryBookRepository();
    sessions = new InMemoryReadingSessionRepository();
    now = noon('2026-11-16');
    const streaks = new StreakService(users, stored, sessions, () => now);
    statuses = new ReadingStatusService(new InMemoryReadingStatusRepository(), books, [streaks]);
    readingSessions = new ReadingSessionService(sessions, books, () => now, statuses, [
      statuses,
      streaks,
    ]);
    book = Book.create({ title: 'Dune', pageCount: 688 });
    await books.save(book);
    await seedReader(users, stored, {
      currentStreak: 2,
      longestStreak: 2,
      lastReadDate: '2026-11-15',
    });
  });

  test('finishing a session of 5+ minutes counts today, even though it was saved first', async () => {
    const session = await readingSessions.start({ userId: USER_ID, bookId: book.id.value });
    advanceMinutes(5);
    await readingSessions.finish({ id: session.id.value, userId: USER_ID });

    assert.strictEqual((await streak()).currentStreak, 3);
    assert.strictEqual((await streak()).lastReadDate, '2026-11-16');
  });

  test('finishing a session shorter than 5 minutes does not count', async () => {
    const session = await readingSessions.start({ userId: USER_ID, bookId: book.id.value });
    advanceMinutes(4);
    await readingSessions.finish({ id: session.id.value, userId: USER_ID });

    assert.strictEqual((await streak()).lastReadDate, '2026-11-15');
  });

  // #193: "I read at least 5 minutes yesterday and today" counts even in short sessions.
  test('two short sessions on the same day that add up to 5 minutes count it', async () => {
    const readFor = async (minutes: number) => {
      const session = await readingSessions.start({ userId: USER_ID, bookId: book.id.value });
      advanceMinutes(minutes);
      await readingSessions.finish({ id: session.id.value, userId: USER_ID });
    };

    await readFor(3);
    assert.strictEqual((await streak()).lastReadDate, '2026-11-15');
    advanceMinutes(60);
    await readFor(2);

    assert.strictEqual((await streak()).currentStreak, 3);
    assert.strictEqual((await streak()).lastReadDate, '2026-11-16');
  });

  test('logging 5+ pages on a book being read counts today', async () => {
    const entry = await statuses.set({
      userId: USER_ID,
      bookId: book.id.value,
      status: 'in-progress',
      currentPage: 10,
    });
    assert.strictEqual((await streak()).lastReadDate, '2026-11-15');

    await statuses.update({ id: entry.id.value, userId: USER_ID, currentPage: 14 });
    assert.strictEqual((await streak()).lastReadDate, '2026-11-15');

    await statuses.update({ id: entry.id.value, userId: USER_ID, currentPage: 19 });
    assert.strictEqual((await streak()).currentStreak, 3);
    assert.strictEqual((await streak()).lastReadDate, '2026-11-16');
  });

  test('finishing a book that was being read counts today', async () => {
    await statuses.set({
      userId: USER_ID,
      bookId: book.id.value,
      status: 'in-progress',
      currentPage: 680,
    });
    await statuses.set({ userId: USER_ID, bookId: book.id.value, status: 'finished' });

    assert.strictEqual((await streak()).currentStreak, 3);
  });
});
