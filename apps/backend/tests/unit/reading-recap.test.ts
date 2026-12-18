// @req F-RET-01
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { RecapPeriod } from '../../src/features/statistics/recap/recap-period.js';
import {
  isFreshStart,
  longestRun,
  periodTotals,
  ReadingRecap,
  type RecapBook,
  type RecapFacts,
  type RecapSession,
} from '../../src/features/statistics/recap/reading-recap.js';

const NOVEMBER = RecapPeriod.month(2026, 11);

const session = (endedAt: string, countedMinutes: number, pagesRead = 0): RecapSession => ({
  endedAt: new Date(endedAt),
  countedMinutes,
  pagesRead,
});

const book = (id: string, finishedOn: string, rating: number | null = null): RecapBook => ({
  id,
  title: `Book ${id}`,
  authors: ['An Author'],
  coverUrl: null,
  finishedOn,
  rating,
});

const facts = (overrides: Partial<RecapFacts> = {}): RecapFacts => ({
  period: NOVEMBER,
  timezone: 'Europe/Lisbon',
  sessions: [],
  booksFinished: [],
  challenges: { joined: 0, won: 0 },
  badges: [],
  ...overrides,
});

describe('longestRun', () => {
  test('is the longest run of consecutive days, in any order and without repeats', () => {
    assert.equal(longestRun([]), 0);
    assert.equal(longestRun(['2026-11-05']), 1);
    assert.equal(
      longestRun(['2026-11-03', '2026-11-01', '2026-11-02', '2026-11-02', '2026-11-10']),
      3,
    );
    assert.equal(longestRun(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-05']), 3);
  });
});

describe('ReadingRecap', () => {
  test('the November recap: books, pages, reading days, average rating and longest streak', () => {
    // 12 reading days: a 6-day run (1-6), then 3 (10-12) and 3 (20-22), 70 pages a day.
    const days = [1, 2, 3, 4, 5, 6, 10, 11, 12, 20, 21, 22];
    const sessions = days.map((d) =>
      session(`2026-11-${String(d).padStart(2, '0')}T21:00:00Z`, 30, 70),
    );

    const recap = ReadingRecap.from(
      facts({
        sessions,
        booksFinished: [
          book('a', '2026-11-04', 4),
          book('b', '2026-11-12', 5),
          book('c', '2026-11-22'),
        ],
        challenges: { joined: 3, won: 1 },
        badges: [{ id: 'week-warrior', name: 'Week Warrior', earnedOn: '2026-11-07' }],
      }),
    );

    assert.equal(recap.booksFinished.length, 3);
    assert.equal(recap.pagesRead, 840);
    assert.equal(recap.readingDays, 12);
    assert.equal(recap.averageRating, 4.5);
    assert.equal(recap.longestStreak, 6);
    assert.equal(recap.countedMinutes, 360);
    assert.equal(recap.longestSessionMinutes, 30);
    assert.equal(recap.topRatedBook?.id, 'b');
    assert.equal(recap.challengesJoined, 3);
    assert.equal(recap.challengesWon, 1);
    assert.deepEqual(
      recap.badges.map((b) => b.name),
      ['Week Warrior'],
    );
    assert.equal(recap.freshStart, false);
  });

  test('a day counts as a reading day once its sessions add up to 5 minutes', () => {
    const recap = ReadingRecap.from(
      facts({
        sessions: [
          session('2026-11-02T10:00:00Z', 3),
          session('2026-11-02T18:00:00Z', 2),
          session('2026-11-03T10:00:00Z', 4),
        ],
      }),
    );

    assert.equal(recap.readingDays, 1);
    assert.deepEqual(recap.readingDates, ['2026-11-02']);
    assert.equal(recap.longestStreak, 1);
    assert.equal(recap.countedMinutes, 9);
  });

  test('a session at 23:30 on 30 November in the reader timezone counts in November', () => {
    // 23:30 in New York on 30 November is 04:30 UTC on 1 December.
    const lateInNewYork = session('2026-12-01T04:30:00Z', 40, 25);
    const newYork = ReadingRecap.from(
      facts({ timezone: 'America/New_York', sessions: [lateInNewYork] }),
    );
    const lisbon = ReadingRecap.from(
      facts({ timezone: 'Europe/Lisbon', sessions: [session('2026-11-30T23:30:00Z', 40, 25)] }),
    );

    assert.equal(newYork.countedMinutes, 40);
    assert.equal(newYork.readingDays, 1);
    assert.equal(lisbon.pagesRead, 25);
    assert.equal(
      ReadingRecap.from(facts({ timezone: 'Europe/Lisbon', sessions: [lateInNewYork] }))
        .countedMinutes,
      0,
      'in Lisbon the same instant is already December',
    );
  });

  test('leaves out what happened outside the month', () => {
    const recap = ReadingRecap.from(
      facts({
        sessions: [session('2026-10-31T12:00:00Z', 60, 50)],
        booksFinished: [book('a', '2026-10-31', 5), book('b', '2026-12-01', 3)],
      }),
    );

    assert.equal(recap.countedMinutes, 0);
    assert.equal(recap.booksFinished.length, 0);
    assert.equal(recap.averageRating, null);
    assert.equal(recap.topRatedBook, null);
  });

  test('a month without reading is a fresh start', () => {
    const recap = ReadingRecap.from(facts());

    assert.equal(recap.freshStart, true);
    assert.equal(recap.readingDays, 0);
    assert.equal(recap.longestStreak, 0);
    assert.equal(recap.averageRating, null);
  });

  test('books come oldest first; the top-rated tie goes to the book finished last', () => {
    const recap = ReadingRecap.from(
      facts({
        booksFinished: [
          book('late', '2026-11-20', 5),
          book('early', '2026-11-02', 5),
          book('low', '2026-11-10', 2),
        ],
      }),
    );

    assert.deepEqual(
      recap.booksFinished.map((b) => b.id),
      ['early', 'low', 'late'],
    );
    assert.equal(recap.topRatedBook?.id, 'late');
    assert.equal(recap.averageRating, 4);
  });

  test('the average rating keeps one decimal', () => {
    const recap = ReadingRecap.from(
      facts({
        booksFinished: [
          book('a', '2026-11-01', 5),
          book('b', '2026-11-02', 4),
          book('c', '2026-11-03', 4),
        ],
      }),
    );

    assert.equal(recap.averageRating, 4.3);
  });
});

describe('periodTotals', () => {
  test('adds minutes, pages and finished books per month in the reader timezone', () => {
    const totals = periodTotals(
      [
        session('2026-11-10T10:00:00Z', 30, 20),
        session('2026-12-01T04:30:00Z', 15, 5), // 30 November in New York
        session('2026-10-02T10:00:00Z', 10, 0),
      ],
      ['2026-11-12', '2026-11-30', '2026-09-01'],
      'America/New_York',
    );

    assert.deepEqual(totals.get('2026-11'), {
      booksFinished: 2,
      countedMinutes: 45,
      pagesRead: 25,
    });
    assert.deepEqual(totals.get('2026-10'), {
      booksFinished: 0,
      countedMinutes: 10,
      pagesRead: 0,
    });
    assert.deepEqual(totals.get('2026-09'), {
      booksFinished: 1,
      countedMinutes: 0,
      pagesRead: 0,
    });
  });

  test('adds them per year too, with the new year starting in the reader timezone', () => {
    const totals = periodTotals(
      [
        session('2026-03-10T10:00:00Z', 30, 20),
        session('2027-01-01T04:30:00Z', 15, 5), // 31 December 2026 in New York
        session('2027-02-02T10:00:00Z', 10, 3),
      ],
      ['2026-11-12', '2025-06-01'],
      'America/New_York',
      'year',
    );

    assert.deepEqual(totals.get('2026'), { booksFinished: 1, countedMinutes: 45, pagesRead: 25 });
    assert.deepEqual(totals.get('2027'), { booksFinished: 0, countedMinutes: 10, pagesRead: 3 });
    assert.deepEqual(totals.get('2025'), { booksFinished: 1, countedMinutes: 0, pagesRead: 0 });
  });

  test('is a fresh start only when nothing at all was read', () => {
    assert.equal(isFreshStart({ booksFinished: 0, countedMinutes: 0, pagesRead: 0 }), true);
    assert.equal(isFreshStart({ booksFinished: 1, countedMinutes: 0, pagesRead: 0 }), false);
    assert.equal(isFreshStart({ booksFinished: 0, countedMinutes: 1, pagesRead: 0 }), false);
    assert.equal(isFreshStart({ booksFinished: 0, countedMinutes: 0, pagesRead: 3 }), false);
  });
});
