// @req F-RET-01
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type {
  ChallengeResults,
  EarnedBadges,
} from '../../src/features/statistics/recap/recap-ports.js';
import type { RecapQuery, SessionWindow } from '../../src/features/statistics/recap/recap-query.js';
import {
  RecapNotReadyError,
  RecapService,
} from '../../src/features/statistics/recap/recap-service.js';
import type { RecapBook, RecapSession } from '../../src/features/statistics/recap/reading-recap.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { InvalidValueError, NotFoundError } from '../../src/utils/errors.js';

const READER = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a51';

const reader = (joined: string, timezone = 'Europe/Lisbon'): User =>
  User.reconstitute({
    id: UserId.of(READER),
    email: Email.of('recap@example.com'),
    username: Username.of('recap_reader'),
    displayName: 'Recap Reader',
    photoUrl: null,
    bio: null,
    timezone,
    profileVisibility: 'private',
    createdAt: new Date(joined),
  });

class FakeRecapQuery implements RecapQuery {
  windows: (SessionWindow | undefined)[] = [];

  constructor(
    private readonly allSessions: RecapSession[] = [],
    private readonly books: RecapBook[] = [],
  ) {}

  async sessions(_userId: UserId, window?: SessionWindow): Promise<RecapSession[]> {
    this.windows.push(window);
    return this.allSessions.filter(
      (s) => !window || (s.endedAt >= window.from && s.endedAt < window.to),
    );
  }

  async finishedDays(): Promise<string[]> {
    return this.books.map((b) => b.finishedOn);
  }

  async booksFinished(_userId: UserId, firstDay: string, lastDay: string): Promise<RecapBook[]> {
    return this.books.filter((b) => b.finishedOn >= firstDay && b.finishedOn <= lastDay);
  }
}

const book = (id: string, finishedOn: string, rating: number | null): RecapBook => ({
  id,
  title: id,
  authors: [],
  coverUrl: null,
  finishedOn,
  rating,
});

const at = (iso: string) => () => new Date(iso);

describe('RecapService', () => {
  test('on 1 December the November recap is ready, with challenges won and badges', async () => {
    const asked: string[] = [];
    const wins: ChallengeResults = {
      tally: async (_userId, first, last) => {
        asked.push(`${first}..${last}`);
        return { joined: 5, won: 2 };
      },
    };
    const badges: EarnedBadges = {
      earnedIn: async () => [{ id: 'week-warrior', name: 'Week Warrior', earnedOn: '2026-11-07' }],
    };
    const query = new FakeRecapQuery(
      [{ endedAt: new Date('2026-11-10T20:00:00Z'), countedMinutes: 30, pagesRead: 40 }],
      [book('a', '2026-11-10', 4), book('b', '2026-11-20', 5)],
    );
    const service = new RecapService(query, wins, badges, at('2026-12-01T09:00:00Z'));

    const recap = await service.get(reader('2026-01-15T10:00:00Z'), '2026-11');

    assert.equal(recap.period, '2026-11');
    assert.equal(recap.kind, 'month');
    assert.equal(recap.firstDay, '2026-11-01');
    assert.equal(recap.lastDay, '2026-11-30');
    assert.equal(recap.booksFinished.length, 2);
    assert.equal(recap.pagesRead, 40);
    assert.equal(recap.averageRating, 4.5);
    assert.equal(recap.challengesJoined, 5);
    assert.equal(recap.challengesWon, 2);
    assert.deepEqual(asked, ['2026-11-01..2026-11-30']);
    assert.deepEqual(
      recap.badges.map((b) => b.name),
      ['Week Warrior'],
    );
    // The window reaches a day past each end of the month, for the reader's UTC offset.
    assert.deepEqual(query.windows[0], {
      from: new Date('2026-10-31T00:00:00Z'),
      to: new Date('2026-12-02T00:00:00Z'),
    });
  });

  test('the current month has no recap yet', async () => {
    const service = new RecapService(
      new FakeRecapQuery(),
      undefined,
      undefined,
      at('2026-12-15T12:00:00Z'),
    );

    await assert.rejects(
      service.get(reader('2026-01-15T10:00:00Z'), '2026-12'),
      RecapNotReadyError,
    );
    await assert.rejects(service.get(reader('2026-01-15T10:00:00Z'), '2027-01'), NotFoundError);
    await assert.rejects(
      service.get(reader('2026-01-15T10:00:00Z'), 'december'),
      InvalidValueError,
    );
  });

  test('without challenges or badges wired, a recap shows none', async () => {
    const service = new RecapService(
      new FakeRecapQuery(),
      undefined,
      undefined,
      at('2026-12-15T12:00:00Z'),
    );

    const recap = await service.get(reader('2026-01-15T10:00:00Z'), '2026-11');

    assert.equal(recap.challengesJoined, 0);
    assert.equal(recap.challengesWon, 0);
    assert.deepEqual(recap.badges, []);
    assert.equal(recap.freshStart, true);
  });

  test('the month is over in the reader timezone, not in UTC', async () => {
    // 1 December 03:00 UTC is still 30 November in New York.
    const service = new RecapService(
      new FakeRecapQuery(),
      undefined,
      undefined,
      at('2026-12-01T03:00:00Z'),
    );

    await assert.rejects(
      service.get(reader('2026-01-15T10:00:00Z', 'America/New_York'), '2026-11'),
    );
    const recaps = await service.list(reader('2026-01-15T10:00:00Z', 'America/New_York'));
    assert.equal(recaps.monthly[0]?.period, '2026-10');
  });

  test('lists every month from the one the reader joined, newest first', async () => {
    const query = new FakeRecapQuery(
      [{ endedAt: new Date('2026-10-03T10:00:00Z'), countedMinutes: 45, pagesRead: 30 }],
      [book('a', '2026-10-03', null)],
    );
    const service = new RecapService(query, undefined, undefined, at('2026-12-15T12:00:00Z'));

    const { monthly } = await service.list(reader('2026-09-20T10:00:00Z'));

    assert.deepEqual(monthly, [
      { period: '2026-11', kind: 'month', booksFinished: 0, countedMinutes: 0, freshStart: true },
      { period: '2026-10', kind: 'month', booksFinished: 1, countedMinutes: 45, freshStart: false },
      { period: '2026-09', kind: 'month', booksFinished: 0, countedMinutes: 0, freshStart: true },
    ]);
  });

  test('also lists earlier months with reading, but never the current one', async () => {
    const query = new FakeRecapQuery(
      [{ endedAt: new Date('2026-12-05T10:00:00Z'), countedMinutes: 20, pagesRead: 0 }],
      [book('old', '2025-03-10', 5)],
    );
    const service = new RecapService(query, undefined, undefined, at('2026-12-15T12:00:00Z'));

    const { monthly } = await service.list(reader('2026-11-02T10:00:00Z'));

    assert.deepEqual(
      monthly.map((m) => m.period),
      ['2026-11', '2025-03'],
    );
  });

  test('a reader who joined this month has no recap yet', async () => {
    const service = new RecapService(
      new FakeRecapQuery(),
      undefined,
      undefined,
      at('2026-12-15T12:00:00Z'),
    );

    const { monthly } = await service.list(reader('2026-12-02T10:00:00Z'));

    assert.deepEqual(monthly, []);
  });

  test('on 1 January 2027 the 2026 recap adds up the whole year', async () => {
    const asked: string[] = [];
    const wins: ChallengeResults = {
      tally: async (_userId, first, last) => {
        asked.push(`${first}..${last}`);
        return { joined: 5, won: 2 };
      },
    };
    const badges: EarnedBadges = {
      earnedIn: async (_userId, first, last) =>
        first === '2026-01-01' && last === '2026-12-31'
          ? [{ id: 'bookworm', name: 'Bookworm', earnedOn: '2026-08-02' }]
          : [],
    };
    const query = new FakeRecapQuery(
      [
        { endedAt: new Date('2026-02-10T20:00:00Z'), countedMinutes: 60, pagesRead: 50 },
        { endedAt: new Date('2026-02-11T20:00:00Z'), countedMinutes: 30, pagesRead: 20 },
        { endedAt: new Date('2026-12-31T22:00:00Z'), countedMinutes: 20, pagesRead: 10 },
        { endedAt: new Date('2027-01-01T10:00:00Z'), countedMinutes: 99, pagesRead: 99 },
      ],
      [book('a', '2026-02-11', 3), book('b', '2026-09-20', 5), book('c', '2027-01-01', 1)],
    );
    const service = new RecapService(query, wins, badges, at('2027-01-01T09:00:00Z'));

    const recap = await service.get(reader('2025-05-01T10:00:00Z'), '2026');

    assert.equal(recap.period, '2026');
    assert.equal(recap.kind, 'year');
    assert.equal(recap.firstDay, '2026-01-01');
    assert.equal(recap.lastDay, '2026-12-31');
    assert.deepEqual(
      recap.booksFinished.map((b) => b.id),
      ['a', 'b'],
    );
    assert.equal(recap.countedMinutes, 110);
    assert.equal(recap.pagesRead, 80);
    assert.equal(recap.longestStreak, 2);
    assert.equal(recap.topRatedBook?.id, 'b');
    assert.equal(recap.challengesJoined, 5);
    assert.equal(recap.challengesWon, 2);
    assert.deepEqual(asked, ['2026-01-01..2026-12-31']);
    assert.deepEqual(
      recap.badges.map((b) => b.name),
      ['Bookworm'],
    );
    assert.deepEqual(query.windows[0], {
      from: new Date('2025-12-31T00:00:00Z'),
      to: new Date('2027-01-02T00:00:00Z'),
    });
  });

  test('on 15 June 2027 the newest yearly recap is 2026, and 2027 is not ready', async () => {
    const service = new RecapService(
      new FakeRecapQuery(),
      undefined,
      undefined,
      at('2027-06-15T12:00:00Z'),
    );
    const ana = reader('2025-05-01T10:00:00Z');

    const { yearly } = await service.list(ana);

    assert.deepEqual(
      yearly.map((y) => y.period),
      ['2026', '2025'],
    );
    assert.ok(yearly.every((y) => y.kind === 'year'));
    await assert.rejects(service.get(ana, '2027'), {
      name: 'RecapNotReadyError',
      message: 'This recap is not ready yet: it arrives once the year is over',
    });
  });

  test('past yearly recaps stay available, and a year without reading is a fresh start', async () => {
    const query = new FakeRecapQuery(
      [{ endedAt: new Date('2026-04-03T10:00:00Z'), countedMinutes: 45, pagesRead: 30 }],
      [book('a', '2025-10-03', 4)],
    );
    const service = new RecapService(query, undefined, undefined, at('2028-03-01T12:00:00Z'));
    const ana = reader('2025-09-20T10:00:00Z');

    const { yearly } = await service.list(ana);

    assert.deepEqual(yearly, [
      { period: '2027', kind: 'year', booksFinished: 0, countedMinutes: 0, freshStart: true },
      { period: '2026', kind: 'year', booksFinished: 0, countedMinutes: 45, freshStart: false },
      { period: '2025', kind: 'year', booksFinished: 1, countedMinutes: 0, freshStart: false },
    ]);
    assert.equal((await service.get(ana, '2026')).countedMinutes, 45);
    assert.equal((await service.get(ana, '2025')).booksFinished.length, 1);
    assert.equal((await service.get(ana, '2027')).freshStart, true);
  });
});
