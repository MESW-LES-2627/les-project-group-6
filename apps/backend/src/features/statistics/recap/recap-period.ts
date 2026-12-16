import { InvalidValueError } from '../../../utils/errors.js';

export type RecapKind = 'month' | 'year';

const MONTH_KEY = /^(\d{4})-(\d{2})$/;
const YEAR_KEY = /^(\d{4})$/;
const ISO_DAY = /^(\d{4})-(\d{2})-\d{2}$/;

const pad = (value: number): string => String(value).padStart(2, '0');

function checkYear(year: number): void {
  if (!Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new InvalidValueError(`Invalid recap year: ${String(year)}`);
  }
}

/**
 * Value object: the calendar month or year a recap covers (F-RET-01). Its days are
 * calendar days in the reader's timezone, so a session that ended at 23:30 on 30 November
 * in Lisbon belongs to November. A period has a recap once it is over: on 1 December the
 * November recap is ready, and on 1 January the recap of the year before.
 *
 * Each kind knows its own key, bounds and neighbours (`MonthPeriod`, `YearPeriod`); the
 * rest of the recap only asks for `firstDay` and `lastDay`, so it serves both.
 */
export abstract class RecapPeriod {
  abstract readonly kind: RecapKind;

  protected constructor(readonly year: number) {
    checkYear(year);
  }

  static month(year: number, month: number): MonthPeriod {
    return new MonthPeriod(year, month);
  }

  static year(year: number): YearPeriod {
    return new YearPeriod(year);
  }

  /** A period as the API names it: `2026-11` for a month, `2026` for a year. */
  static parse(raw: unknown): RecapPeriod {
    const text = typeof raw === 'string' ? raw : '';
    const month = MONTH_KEY.exec(text);
    if (month) return RecapPeriod.month(Number(month[1]), Number(month[2]));
    const year = YEAR_KEY.exec(text);
    if (year) return RecapPeriod.year(Number(year[1]));
    throw new InvalidValueError(`Invalid recap period: ${String(raw)}`);
  }

  /** The month (or year) an ISO day (`2026-11-30`) belongs to. */
  static containing(isoDay: string, kind: RecapKind = 'month'): RecapPeriod {
    const match = ISO_DAY.exec(isoDay);
    if (!match) throw new InvalidValueError(`Invalid day: ${isoDay}`);
    return kind === 'year'
      ? RecapPeriod.year(Number(match[1]))
      : RecapPeriod.month(Number(match[1]), Number(match[2]));
  }

  /** The newest month (or year) that is over on `today`, an ISO day in the reader's timezone. */
  static lastClosedOn(today: string, kind: RecapKind = 'month'): RecapPeriod {
    return RecapPeriod.containing(today, kind).previous();
  }

  /** `2026-11` or `2026` */
  abstract get key(): string;

  /** `2026-11-01` or `2026-01-01` */
  abstract get firstDay(): string;

  /** `2026-11-30` or `2026-12-31` */
  abstract get lastDay(): string;

  abstract previous(): RecapPeriod;

  abstract next(): RecapPeriod;

  /** Whether an ISO day falls inside the period. */
  contains(isoDay: string): boolean {
    return isoDay >= this.firstDay && isoDay <= this.lastDay;
  }

  /** The period is over on `today`, so its recap is ready. */
  isClosedOn(today: string): boolean {
    return this.lastDay < today;
  }

  /** Earlier than a period of the same kind. */
  isBefore(other: RecapPeriod): boolean {
    return this.firstDay < other.firstDay;
  }

  equals(other: RecapPeriod): boolean {
    return this.kind === other.kind && this.key === other.key;
  }
}

/** One calendar month: `2026-11`. */
export class MonthPeriod extends RecapPeriod {
  readonly kind = 'month';

  constructor(
    year: number,
    /** 1 to 12. */
    readonly month: number,
  ) {
    super(year);
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      throw new InvalidValueError(`Invalid recap month: ${String(month)}`);
    }
  }

  get key(): string {
    return `${this.year}-${pad(this.month)}`;
  }

  get firstDay(): string {
    return `${this.key}-01`;
  }

  get lastDay(): string {
    // Day 0 of the next month is the last day of this one.
    const days = new Date(Date.UTC(this.year, this.month, 0)).getUTCDate();
    return `${this.key}-${pad(days)}`;
  }

  previous(): MonthPeriod {
    return this.month === 1
      ? RecapPeriod.month(this.year - 1, 12)
      : RecapPeriod.month(this.year, this.month - 1);
  }

  next(): MonthPeriod {
    return this.month === 12
      ? RecapPeriod.month(this.year + 1, 1)
      : RecapPeriod.month(this.year, this.month + 1);
  }
}

/** One calendar year: `2026`. */
export class YearPeriod extends RecapPeriod {
  readonly kind = 'year';

  constructor(year: number) {
    super(year);
  }

  get key(): string {
    return String(this.year);
  }

  get firstDay(): string {
    return `${this.year}-01-01`;
  }

  get lastDay(): string {
    return `${this.year}-12-31`;
  }

  previous(): YearPeriod {
    return RecapPeriod.year(this.year - 1);
  }

  next(): YearPeriod {
    return RecapPeriod.year(this.year + 1);
  }
}
