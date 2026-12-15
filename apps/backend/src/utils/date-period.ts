import { DAY_MS, parseIsoDay } from './calendar.js';
import type { InvalidValueError } from './errors.js';

/** What a kind of period allows, and how its errors read. */
export interface DatePeriodRules {
  /** Longest period allowed, in days (the first and last day included). */
  maxDays: number;
  /** What lasts, for messages: `A ${thing} lasts at most ...`. */
  thing: string;
  /** What the last day is called, for messages (`end date`, `deadline`). */
  endLabel: string;
  /** The error an invalid period throws, so each context keeps its own type. */
  invalid: new (message: string) => InvalidValueError;
}

// Value object: the inclusive calendar days from a start day to an end day, in UTC.
// The rules (valid days, end not before start, a maximum length) live here once;
// ChallengePeriod and RoundPeriod only name their kind and add their own questions.
export abstract class DatePeriod {
  protected constructor(
    readonly startDate: string,
    readonly endDate: string,
  ) {}

  /** Checks a start and an end day against the rules and returns them as ISO days. */
  protected static validate(
    start: unknown,
    end: unknown,
    rules: DatePeriodRules,
  ): [startDate: string, endDate: string] {
    const from = DatePeriod.day(start, 'start date', rules);
    const to = DatePeriod.day(end, rules.endLabel, rules);
    const days = (to.getTime() - from.getTime()) / DAY_MS + 1;
    if (days < 1) throw new rules.invalid(`The ${rules.endLabel} is before the start date`);
    if (days > rules.maxDays) {
      throw new rules.invalid(`A ${rules.thing} lasts at most ${rules.maxDays} days`);
    }
    return [start as string, end as string];
  }

  /** The last day of a period of `days` days that starts on `start`. */
  protected static endOf(start: unknown, days: unknown, rules: DatePeriodRules): string {
    const from = DatePeriod.day(start, 'start date', rules);
    if (!Number.isInteger(days) || (days as number) < 1) {
      throw new rules.invalid(`Invalid duration: ${String(days)}`);
    }
    return new Date(from.getTime() + ((days as number) - 1) * DAY_MS).toISOString().slice(0, 10);
  }

  private static day(raw: unknown, label: string, rules: DatePeriodRules): Date {
    const date = parseIsoDay(raw);
    if (!date) throw new rules.invalid(`Invalid ${label}: ${String(raw)}`);
    return date;
  }

  /** Midnight UTC of the first day. */
  get startsAt(): Date {
    return new Date(`${this.startDate}T00:00:00Z`);
  }

  /** First instant after the last day, for half-open time ranges. */
  get endsAt(): Date {
    return new Date(new Date(`${this.endDate}T00:00:00Z`).getTime() + DAY_MS);
  }

  /** Whole days until the period ends, counting today; 0 once it is over. */
  daysLeft(now: Date): number {
    return Math.max(0, Math.ceil((this.endsAt.getTime() - now.getTime()) / DAY_MS));
  }
}
