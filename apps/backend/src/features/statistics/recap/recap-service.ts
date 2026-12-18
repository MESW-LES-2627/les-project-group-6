import { DAY_MS, isoDayInTimezone, parseIsoDay } from '../../../utils/calendar.js';
import type { Clock } from '../../../utils/clock.js';
import { NotFoundError } from '../../../utils/errors.js';
import type { User } from '../../user/user.js';
import { toRecapDto, type RecapDto, type RecapListDto, type RecapSummaryDto } from './recap-dto.js';
import { RecapPeriod, type RecapKind } from './recap-period.js';
import {
  NoChallengeResults,
  NoEarnedBadges,
  type ChallengeResults,
  type EarnedBadges,
} from './recap-ports.js';
import type { RecapQuery } from './recap-query.js';
import { isFreshStart, periodTotals, ReadingRecap, type RecapSession } from './reading-recap.js';

/** The recap is not ready: its month or year is not over yet in the reader's timezone. */
export class RecapNotReadyError extends NotFoundError {
  constructor(kind: RecapKind) {
    super('Recap');
    this.message = `This recap is not ready yet: it arrives once the ${kind} is over`;
  }
}

/**
 * Application service for the monthly and yearly recaps (F-RET-01). A recap is built when
 * it is asked for, from the sessions, the library and the reviews, so nothing is stored or
 * scheduled. Months and years follow the reader's timezone.
 */
export class RecapService {
  constructor(
    private readonly recaps: RecapQuery,
    private readonly challenges: ChallengeResults = new NoChallengeResults(),
    private readonly badges: EarnedBadges = new NoEarnedBadges(),
    private readonly now: Clock = () => new Date(),
  ) {}

  /**
   * The recaps that are ready, newest first, for months and for years: every period from
   * the one the reader joined in to the last one that is over, and any earlier period in
   * which they read.
   */
  async list(user: User): Promise<RecapListDto> {
    const [sessions, finishedDays] = await Promise.all([
      this.recaps.sessions(user.id),
      this.recaps.finishedDays(user.id),
    ]);
    return {
      monthly: this.summaries('month', user, sessions, finishedDays),
      yearly: this.summaries('year', user, sessions, finishedDays),
    };
  }

  /** The recap of one month (`2026-11`) or year (`2026`) that is over. */
  async get(user: User, rawPeriod: unknown): Promise<RecapDto> {
    const period = RecapPeriod.parse(rawPeriod);
    if (!period.isClosedOn(this.today(user))) throw new RecapNotReadyError(period.kind);

    // One extra day on each side absorbs the reader's UTC offset; the recap keeps only
    // the sessions that ended inside the period in their timezone.
    const window = {
      from: new Date(parseIsoDay(period.firstDay)!.getTime() - DAY_MS),
      to: new Date(parseIsoDay(period.lastDay)!.getTime() + 2 * DAY_MS),
    };
    const [sessions, booksFinished, challenges, badges] = await Promise.all([
      this.recaps.sessions(user.id, window),
      this.recaps.booksFinished(user.id, period.firstDay, period.lastDay),
      this.challenges.tally(user.id, period.firstDay, period.lastDay),
      this.badges.earnedIn(user.id, period.firstDay, period.lastDay),
    ]);
    return toRecapDto(
      ReadingRecap.from({
        period,
        timezone: user.timezone,
        sessions,
        booksFinished,
        challenges,
        badges,
      }),
    );
  }

  private summaries(
    kind: RecapKind,
    user: User,
    sessions: readonly RecapSession[],
    finishedDays: readonly string[],
  ): RecapSummaryDto[] {
    const last = RecapPeriod.lastClosedOn(this.today(user), kind);
    const joined = RecapPeriod.containing(isoDayInTimezone(user.createdAt, user.timezone), kind);
    const totals = periodTotals(sessions, finishedDays, user.timezone, kind);

    const keys = new Set<string>();
    for (let period = joined; !last.isBefore(period); period = period.next()) keys.add(period.key);
    for (const key of totals.keys()) {
      if (!last.isBefore(RecapPeriod.parse(key))) keys.add(key);
    }

    return [...keys]
      .sort()
      .reverse()
      .map((key) => {
        const period = totals.get(key) ?? { booksFinished: 0, countedMinutes: 0, pagesRead: 0 };
        return {
          period: key,
          kind,
          booksFinished: period.booksFinished,
          countedMinutes: period.countedMinutes,
          freshStart: isFreshStart(period),
        };
      });
  }

  private today(user: User): string {
    return isoDayInTimezone(this.now(), user.timezone);
  }
}
