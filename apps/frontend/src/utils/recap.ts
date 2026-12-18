import type { ApiRecap, ApiRecapBook, ApiRecapSummary } from '@/services/api';
import type { Book } from '@/types/profile';
import { authorLine } from '@/services/api';
import { generatedCover } from '@/utils/profile';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** `2026-11` → `{ year: 2026, month: 11 }` (month 1 to 12); a year (`2026`) has month 1. */
export function parsePeriod(period: string): { year: number; month: number } {
  const [year = 0, month = 1] = period.split('-').map(Number);
  return { year, month };
}

/** `2026` is a year; `2026-11` is a month. */
export function isYearPeriod(period: string): boolean {
  return /^\d{4}$/.test(period);
}

const periodKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;

/** This month or year, or a later one, on the reader's clock: its recap has not arrived yet. */
export function isUpcomingPeriod(period: string, today = new Date()): boolean {
  if (isYearPeriod(period)) return Number(period) >= today.getFullYear();
  return (
    /^\d{4}-(0[1-9]|1[0-2])$/.test(period) &&
    period >= periodKey(today.getFullYear(), today.getMonth() + 1)
  );
}

/** `2026-11` → "November" */
export function monthName(period: string): string {
  return MONTH_NAMES[parsePeriod(period).month - 1] ?? period;
}

/** How a period is named on its own: "November" for a month, "2026" for a year. */
export function periodName(period: string): string {
  return isYearPeriod(period) ? period : monthName(period);
}

/** `2026-11` → "November 2026"; `2026` → "2026" */
export function periodLabel(period: string): string {
  return isYearPeriod(period) ? period : `${monthName(period)} ${parsePeriod(period).year}`;
}

/** The month (or year) before and after `2026-11` (or `2026`). */
export function adjacentPeriods(period: string): { previous: string; next: string } {
  const { year, month } = parsePeriod(period);
  if (isYearPeriod(period)) return { previous: String(year - 1), next: String(year + 1) };
  return {
    previous: month === 1 ? periodKey(year - 1, 12) : periodKey(year, month - 1),
    next: month === 12 ? periodKey(year + 1, 1) : periodKey(year, month + 1),
  };
}

/** The day a recap arrives: "1 December" for a month, "1 January 2027" for a year. */
export function arrivalDay(period: string): string {
  const { next } = adjacentPeriods(period);
  return isYearPeriod(period) ? `1 January ${next}` : `1 ${monthName(next)}`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Counted minutes as the recap writes them: "45 min", "2 h", "14 h 20 min". */
export function formatReadingTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** One line for a month or a year: "3 books, 14 h read" or "A fresh start". */
export function recapSummaryLine(recap: {
  booksFinished: number;
  countedMinutes: number;
  freshStart: boolean;
  challengesWon?: number;
}): string {
  if (recap.freshStart) return 'A fresh start';
  const parts = [plural(recap.booksFinished, 'book')];
  if (recap.countedMinutes > 0) parts.push(`${formatReadingTime(recap.countedMinutes)} read`);
  if (recap.challengesWon) parts.push(`${plural(recap.challengesWon, 'challenge')} won`);
  return parts.join(', ');
}

/** A recap book as the profile's covers draw it. */
export function recapBook(book: ApiRecapBook): Book {
  return {
    id: book.id,
    title: book.title,
    author: authorLine(book.authors),
    cover: generatedCover(book.id),
    coverUrl: book.coverUrl,
  };
}

/** The days of the longest run of consecutive reading days (the first one on a tie). */
export function longestRunDates(readingDates: readonly string[]): Set<string> {
  const sorted = [...new Set(readingDates)].sort();
  let best: string[] = [];
  let run: string[] = [];
  for (const date of sorted) {
    const previous = run[run.length - 1];
    run = previous && nextDay(previous) === date ? [...run, date] : [date];
    if (run.length > best.length) best = run;
  }
  return new Set(best);
}

function nextDay(iso: string): string {
  const [y = 2000, m = 1, d = 1] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

export interface CalendarDay {
  date: string;
  day: number;
  read: boolean;
  /** Part of the month's longest run of reading days. */
  inLongestRun: boolean;
}

/**
 * The month as weeks of seven cells, Sunday first like the streak calendar; cells
 * before the first day and after the last day are null.
 */
export function monthCalendar(
  period: string,
  readingDates: readonly string[],
): (CalendarDay | null)[][] {
  const { year, month } = parsePeriod(period);
  const first = new Date(Date.UTC(year, month - 1, 1));
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const read = new Set(readingDates);
  const run = longestRunDates(readingDates);

  const cells: (CalendarDay | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (let day = 1; day <= days; day++) {
    const date = `${periodKey(year, month)}-${String(day).padStart(2, '0')}`;
    cells.push({ date, day, read: read.has(date), inLongestRun: run.size > 1 && run.has(date) });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (CalendarDay | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** How much a month was read, for the colour of its tile: 0 (nothing) to 3 (the most). */
export type Intensity = 0 | 1 | 2 | 3;

export interface MonthTile {
  period: string;
  /** "Nov" */
  shortName: string;
  name: string;
  /** null when the month has no recap: not over yet, or before the reader joined. */
  summary: ApiRecapSummary | null;
  intensity: Intensity;
}

export interface YearOfRecaps {
  year: number;
  /** The year's own recap; null while the year is not over. */
  recap: ApiRecapSummary | null;
  months: MonthTile[];
}

/**
 * The recaps as years of twelve months, newest year first, each with its yearly recap
 * once the year is over. A month's colour follows its counted minutes against the busiest
 * month of the same year.
 */
export function recapYears(
  monthly: readonly ApiRecapSummary[],
  yearly: readonly ApiRecapSummary[] = [],
): YearOfRecaps[] {
  const byPeriod = new Map(monthly.map((s) => [s.period, s]));
  const byYear = new Map(yearly.map((s) => [Number(s.period), s]));
  const years = [
    ...new Set([...monthly.map((s) => parsePeriod(s.period).year), ...byYear.keys()]),
  ].sort((a, b) => b - a);
  return years.map((year) => {
    const months = MONTH_NAMES.map((name, i) => byPeriod.get(periodKey(year, i + 1)) ?? null);
    const busiest = Math.max(0, ...months.map((s) => s?.countedMinutes ?? 0));
    return {
      year,
      recap: byYear.get(year) ?? null,
      months: months.map((summary, i) => ({
        period: periodKey(year, i + 1),
        shortName: MONTH_NAMES[i]!.slice(0, 3),
        name: MONTH_NAMES[i]!,
        summary,
        intensity: intensityOf(summary, busiest),
      })),
    };
  });
}

function intensityOf(summary: ApiRecapSummary | null, busiest: number): Intensity {
  if (!summary || summary.freshStart) return 0;
  if (busiest === 0) return 1;
  const share = summary.countedMinutes / busiest;
  if (share > 2 / 3) return 3;
  return share > 1 / 3 ? 2 : 1;
}

export interface YearGrid {
  /** Columns of seven days, Sunday first; cells outside the year are null. */
  weeks: (CalendarDay | null)[][];
  /** Each month's label, placed over the week its first day falls in (0-based). */
  labels: { name: string; short: string; week: number }[];
}

/**
 * The whole year as one strip of squares, a column per week (Sunday first), with the
 * reading days and the year's longest run marked.
 */
export function yearGrid(year: number, readingDates: readonly string[]): YearGrid {
  const read = new Set(readingDates);
  const run = longestRunDates(readingDates);
  const first = new Date(Date.UTC(year, 0, 1));
  const cells: (CalendarDay | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  const labels: YearGrid['labels'] = [];
  for (const day = first; day.getUTCFullYear() === year; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    if (day.getUTCDate() === 1) {
      const name = MONTH_NAMES[day.getUTCMonth()]!;
      labels.push({ name, short: name.slice(0, 3), week: Math.floor(cells.length / 7) });
    }
    cells.push({
      date,
      day: day.getUTCDate(),
      read: read.has(date),
      inLongestRun: run.size > 1 && run.has(date),
    });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (CalendarDay | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return { weeks, labels };
}

export interface MonthOfYear {
  period: string;
  name: string;
  /** Reading days in the month. */
  days: number;
  /** Share of the year's busiest month, 0 to 1; the busiest month has 1. */
  share: number;
}

/** A year's reading days per month, to name its busiest month and read the grid aloud. */
export function monthsOfYear(year: number, readingDates: readonly string[]): MonthOfYear[] {
  const days = MONTH_NAMES.map(
    (_, i) => readingDates.filter((date) => date.startsWith(`${periodKey(year, i + 1)}-`)).length,
  );
  const busiest = Math.max(0, ...days);
  return MONTH_NAMES.map((name, i) => ({
    period: periodKey(year, i + 1),
    name,
    days: days[i]!,
    share: busiest === 0 ? 0 : days[i]! / busiest,
  }));
}

export type SlideKind =
  'intro' | 'time' | 'books' | 'pages' | 'days' | 'favourite' | 'wins' | 'summary' | 'fresh-start';

/** The plates of a recap story, in order; a plate with nothing to say is left out. */
export function recapSlides(recap: ApiRecap): SlideKind[] {
  if (recap.freshStart) return ['fresh-start'];
  const slides: SlideKind[] = ['intro'];
  if (recap.countedMinutes > 0) slides.push('time');
  if (recap.booksFinished.length > 0) slides.push('books');
  if (recap.pagesRead > 0) slides.push('pages');
  if (recap.readingDays > 0) slides.push('days');
  if (recap.topRatedBook) slides.push('favourite');
  if (recap.challengesJoined > 0 || recap.challengesWon > 0 || recap.badges.length > 0) {
    slides.push('wins');
  }
  slides.push('summary');
  return slides;
}
