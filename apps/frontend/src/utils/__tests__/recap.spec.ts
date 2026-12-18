// @req F-RET-01
import { describe, expect, it } from 'vitest';

import type { ApiRecap, ApiRecapSummary } from '@/services/api';
import {
  adjacentPeriods,
  formatReadingTime,
  arrivalDay,
  isUpcomingPeriod,
  monthsOfYear,
  periodName,
  yearGrid,
  longestRunDates,
  monthCalendar,
  monthName,
  periodLabel,
  recapBook,
  recapSlides,
  recapSummaryLine,
  recapYears,
} from '../recap';

const RECAP: ApiRecap = {
  period: '2026-11',
  kind: 'month',
  firstDay: '2026-11-01',
  lastDay: '2026-11-30',
  freshStart: false,
  booksFinished: [],
  pagesRead: 0,
  countedMinutes: 0,
  readingDays: 0,
  readingDates: [],
  longestStreak: 0,
  longestSessionMinutes: 0,
  averageRating: null,
  topRatedBook: null,
  challengesJoined: 0,
  challengesWon: 0,
  badges: [],
};

const summary = (period: string, countedMinutes: number, freshStart = false): ApiRecapSummary => ({
  period,
  kind: 'month',
  booksFinished: freshStart ? 0 : 1,
  countedMinutes,
  freshStart,
});

describe('recap periods', () => {
  it('names a month and its neighbours across the year', () => {
    expect(monthName('2026-11')).toBe('November');
    expect(periodLabel('2026-11')).toBe('November 2026');
    expect(adjacentPeriods('2026-11')).toEqual({ previous: '2026-10', next: '2026-12' });
    expect(adjacentPeriods('2027-01')).toEqual({ previous: '2026-12', next: '2027-02' });
    expect(adjacentPeriods('2026-12').next).toBe('2027-01');
  });

  it('knows which months and years have not arrived yet', () => {
    const today = new Date(2026, 11, 16);
    expect(isUpcomingPeriod('2026-12', today)).toBe(true);
    expect(isUpcomingPeriod('2027-01', today)).toBe(true);
    expect(isUpcomingPeriod('2026-11', today)).toBe(false);
    expect(isUpcomingPeriod('2026-13', today)).toBe(false);
    expect(isUpcomingPeriod('soon', today)).toBe(false);
    expect(isUpcomingPeriod('2026', today)).toBe(true);
    expect(isUpcomingPeriod('2025', today)).toBe(false);
  });

  it('names a year and its neighbours, and when its recap arrives', () => {
    expect(periodLabel('2026')).toBe('2026');
    expect(periodName('2026')).toBe('2026');
    expect(periodName('2026-11')).toBe('November');
    expect(adjacentPeriods('2026')).toEqual({ previous: '2025', next: '2027' });
    expect(arrivalDay('2026')).toBe('1 January 2027');
    expect(arrivalDay('2026-11')).toBe('1 December');
    expect(arrivalDay('2026-12')).toBe('1 January');
  });

  it('counts the reading days of a year per month, against its busiest month', () => {
    const months = monthsOfYear(2026, ['2026-03-01', '2026-03-02', '2026-07-04', '2025-03-01']);

    expect(months).toHaveLength(12);
    expect(months[2]).toMatchObject({
      period: '2026-03',
      name: 'March',
      days: 2,
      share: 1,
    });
    expect(months[6]).toMatchObject({ days: 1, share: 0.5 });
    expect(months[0]).toMatchObject({ days: 0, share: 0 });
    expect(monthsOfYear(2027, []).every((m) => m.share === 0)).toBe(true);
  });

  it('lays a year out as weeks of seven days, Sunday first, with its months labelled', () => {
    const grid = yearGrid(2026, ['2026-01-01', '2026-03-01', '2026-03-02', '2026-03-03']);
    const cells = grid.weeks.flat();

    // 1 January 2026 is a Thursday, so the first week starts with four blank cells.
    expect(grid.weeks).toHaveLength(53);
    expect(grid.weeks.every((week) => week.length === 7)).toBe(true);
    expect(grid.weeks[0]!.slice(0, 4)).toEqual([null, null, null, null]);
    expect(grid.weeks[0]![4]).toMatchObject({
      date: '2026-01-01',
      read: true,
      inLongestRun: false,
    });
    expect(cells.filter(Boolean)).toHaveLength(365);
    expect(cells.filter((day) => day?.inLongestRun).map((day) => day!.date)).toEqual([
      '2026-03-01',
      '2026-03-02',
      '2026-03-03',
    ]);
    expect(grid.labels).toHaveLength(12);
    expect(grid.labels[0]).toEqual({ name: 'January', short: 'Jan', week: 0 });
    expect(grid.labels[2]).toEqual({ name: 'March', short: 'Mar', week: 9 });
    expect(grid.labels[11]).toMatchObject({ short: 'Dec', week: 48 });
  });

  it('gives a leap year its 366 days', () => {
    expect(yearGrid(2028, []).weeks.flat().filter(Boolean)).toHaveLength(366);
  });
});

describe('formatReadingTime', () => {
  it('writes minutes, whole hours and hours with minutes', () => {
    expect(formatReadingTime(45)).toBe('45 min');
    expect(formatReadingTime(120)).toBe('2 h');
    expect(formatReadingTime(860)).toBe('14 h 20 min');
  });
});

describe('recapSummaryLine', () => {
  it('lists books, time and challenges, or calls an empty month a fresh start', () => {
    expect(recapSummaryLine({ booksFinished: 3, countedMinutes: 860, freshStart: false })).toBe(
      '3 books, 14 h 20 min read',
    );
    expect(
      recapSummaryLine({
        booksFinished: 1,
        countedMinutes: 0,
        freshStart: false,
        challengesWon: 1,
      }),
    ).toBe('1 book, 1 challenge won');
    expect(recapSummaryLine({ booksFinished: 0, countedMinutes: 0, freshStart: true })).toBe(
      'A fresh start',
    );
  });
});

describe('recapBook', () => {
  it('turns a recap book into a profile cover with its authors on one line', () => {
    const book = recapBook({
      id: 'emma',
      title: 'Emma',
      authors: ['Jane Austen'],
      coverUrl: null,
      finishedOn: '2026-11-09',
      rating: 5,
    });

    expect(book).toMatchObject({ id: 'emma', title: 'Emma', author: 'Jane Austen' });
    expect(book.cover.background).toMatch(/^#/);
  });
});

describe('the month calendar', () => {
  it('finds the longest run of reading days, the first one on a tie', () => {
    expect([...longestRunDates(['2026-11-03', '2026-11-01', '2026-11-02', '2026-11-10'])]).toEqual([
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
    ]);
    expect([...longestRunDates(['2026-11-05', '2026-11-08'])]).toEqual(['2026-11-05']);
    expect(longestRunDates([]).size).toBe(0);
  });

  it('lays the month out in weeks starting on Sunday, marking read days and the longest run', () => {
    // 1 November 2026 is a Sunday; 30 days end on a Monday.
    const weeks = monthCalendar('2026-11', ['2026-11-02', '2026-11-03', '2026-11-20']);

    expect(weeks).toHaveLength(5);
    expect(weeks[0]![0]).toMatchObject({ date: '2026-11-01', day: 1, read: false });
    expect(weeks[0]![1]).toMatchObject({ day: 2, read: true, inLongestRun: true });
    expect(weeks[2]![5]).toMatchObject({ day: 20, read: true, inLongestRun: false });
    expect(weeks[4]![1]).toMatchObject({ day: 30 });
    expect(weeks[4]![2]).toBeNull();
  });

  it('pads the first week before the 1st and marks no run of a single day', () => {
    // 1 October 2026 is a Thursday.
    const weeks = monthCalendar('2026-10', ['2026-10-01']);

    expect(weeks[0]!.slice(0, 4)).toEqual([null, null, null, null]);
    expect(weeks[0]![4]).toMatchObject({ day: 1, read: true, inLongestRun: false });
  });
});

describe('recapYears', () => {
  it('lays the recaps out as years of twelve months, newest year first', () => {
    const years = recapYears([
      summary('2026-11', 600),
      summary('2026-10', 300),
      summary('2026-09', 60),
      summary('2026-08', 0, true),
      summary('2025-12', 0),
    ]);

    expect(years.map((y) => y.year)).toEqual([2026, 2025]);
    expect(years[0]!.months).toHaveLength(12);
    const tiles = Object.fromEntries(years[0]!.months.map((m) => [m.shortName, m]));
    expect(tiles.Nov).toMatchObject({ name: 'November', intensity: 3 });
    expect(tiles.Oct!.intensity).toBe(2);
    expect(tiles.Sep!.intensity).toBe(1);
    expect(tiles.Aug!.intensity).toBe(0);
    expect(tiles.Dec).toMatchObject({ summary: null, intensity: 0 });
    // A year whose months only finished books, with no minutes, is still coloured.
    expect(years[1]!.months[11]!.intensity).toBe(1);
  });

  it('is empty without recaps', () => {
    expect(recapYears([])).toEqual([]);
  });
});

describe('recapSlides', () => {
  it('tells only what the month has, from the intro to the summary', () => {
    expect(recapSlides({ ...RECAP, freshStart: true })).toEqual(['fresh-start']);
    expect(recapSlides({ ...RECAP, countedMinutes: 30 })).toEqual(['intro', 'time', 'summary']);

    const book = {
      id: 'a',
      title: 'A',
      authors: [],
      coverUrl: null,
      finishedOn: '2026-11-02',
      rating: 4,
    };
    expect(
      recapSlides({
        ...RECAP,
        countedMinutes: 30,
        booksFinished: [book],
        pagesRead: 40,
        readingDays: 1,
        readingDates: ['2026-11-02'],
        topRatedBook: book,
        challengesWon: 1,
      }),
    ).toEqual(['intro', 'time', 'books', 'pages', 'days', 'favourite', 'wins', 'summary']);
    expect(
      recapSlides({
        ...RECAP,
        booksFinished: [book],
        badges: [{ id: 'b', name: 'Week Warrior', earnedOn: '2026-11-07' }],
      }),
    ).toEqual(['intro', 'books', 'wins', 'summary']);
    expect(recapSlides({ ...RECAP, booksFinished: [book], challengesJoined: 2 })).toEqual([
      'intro',
      'books',
      'wins',
      'summary',
    ]);
  });
});
