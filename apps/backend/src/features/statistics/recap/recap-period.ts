import { InvalidValueError } from '../../../utils/errors.js';

export type RecapKind = 'month';

const MONTH_KEY = /^(\d{4})-(\d{2})$/;
const ISO_DAY = /^(\d{4})-(\d{2})-\d{2}$/;

const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * Value object: the calendar month a recap covers (F-RET-01). Its days are calendar days
 * in the reader's timezone, so a session that ended at 23:30 on 30 November in Lisbon
 * belongs to November. A month has a recap once it is over: on 1 December the November
 * recap is ready, and December has none until 1 January.
 */
export class RecapPeriod {
  readonly kind: RecapKind = 'month';

  private constructor(
    readonly year: number,
    /** 1 to 12. */
    readonly month: number,
  ) {}

  static month(year: number, month: number): RecapPeriod {
    if (!Number.isInteger(year) || year < 1000 || year > 9999) {
      throw new InvalidValueError(`Invalid recap year: ${String(year)}`);
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      throw new InvalidValueError(`Invalid recap month: ${String(month)}`);
    }
    return new RecapPeriod(year, month);
  }

  /** A period as the API names it: `2026-11`. */
  static parse(raw: unknown): RecapPeriod {
    const match = typeof raw === 'string' ? MONTH_KEY.exec(raw) : null;
    if (!match) throw new InvalidValueError(`Invalid recap period: ${String(raw)}`);
    return RecapPeriod.month(Number(match[1]), Number(match[2]));
  }

  /** The month an ISO day (`2026-11-30`) belongs to. */
  static containing(isoDay: string): RecapPeriod {
    const match = ISO_DAY.exec(isoDay);
    if (!match) throw new InvalidValueError(`Invalid day: ${isoDay}`);
    return RecapPeriod.month(Number(match[1]), Number(match[2]));
  }

  /** The newest month that is over on `today` (an ISO day in the reader's timezone). */
  static lastClosedOn(today: string): RecapPeriod {
    return RecapPeriod.containing(today).previous();
  }

  /** `2026-11` */
  get key(): string {
    return `${this.year}-${pad(this.month)}`;
  }

  /** `2026-11-01` */
  get firstDay(): string {
    return `${this.key}-01`;
  }

  /** `2026-11-30` */
  get lastDay(): string {
    // Day 0 of the next month is the last day of this one.
    const days = new Date(Date.UTC(this.year, this.month, 0)).getUTCDate();
    return `${this.key}-${pad(days)}`;
  }

  previous(): RecapPeriod {
    return this.month === 1
      ? RecapPeriod.month(this.year - 1, 12)
      : RecapPeriod.month(this.year, this.month - 1);
  }

  next(): RecapPeriod {
    return this.month === 12
      ? RecapPeriod.month(this.year + 1, 1)
      : RecapPeriod.month(this.year, this.month + 1);
  }

  /** Whether an ISO day falls inside the month. */
  contains(isoDay: string): boolean {
    return isoDay >= this.firstDay && isoDay <= this.lastDay;
  }

  /** The month is over on `today`, so its recap is ready. */
  isClosedOn(today: string): boolean {
    return this.lastDay < today;
  }

  isBefore(other: RecapPeriod): boolean {
    return this.key < other.key;
  }

  equals(other: RecapPeriod): boolean {
    return this.key === other.key;
  }
}
