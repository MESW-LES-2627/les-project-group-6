import { DAY_MS, isoDayInTimezone, parseIsoDay } from '../../../utils/calendar.js';
import type { Clock } from '../../../utils/clock.js';
import { NotFoundError } from '../../../utils/errors.js';
import type { User } from '../../user/user.js';
import { toRecapDto, type RecapDto, type RecapListDto, type RecapSummaryDto } from './recap-dto.js';
import { RecapPeriod } from './recap-period.js';
import {
  NoChallengeWins,
  NoEarnedBadges,
  type ChallengeWins,
  type EarnedBadges,
} from './recap-ports.js';
import type { RecapQuery } from './recap-query.js';
import { isFreshStart, monthlyTotals, ReadingRecap } from './reading-recap.js';

/** The recap is not ready: its month is not over yet in the reader's timezone. */
export class RecapNotReadyError extends NotFoundError {
  constructor() {
    super('Recap');
    this.message = 'This recap is not ready yet: it arrives once the month is over';
  }
}

/**
 * Application service for the monthly recap (F-RET-01). A recap is built when it is asked
 * for, from the sessions, the library and the reviews, so nothing is stored or scheduled.
 * Months follow the reader's timezone.
 */
export class RecapService {
  constructor(
    private readonly recaps: RecapQuery,
    private readonly challengeWins: ChallengeWins = new NoChallengeWins(),
    private readonly badges: EarnedBadges = new NoEarnedBadges(),
    private readonly now: Clock = () => new Date(),
  ) {}

  /**
   * The recaps that are ready, newest first: every month from the one the reader joined
   * in to the last one that is over, and any earlier month in which they read.
   */
  async list(user: User): Promise<RecapListDto> {
    const last = RecapPeriod.lastClosedOn(this.today(user));
    const joined = RecapPeriod.containing(isoDayInTimezone(user.createdAt, user.timezone));
    const [sessions, finishedDays] = await Promise.all([
      this.recaps.sessions(user.id),
      this.recaps.finishedDays(user.id),
    ]);
    const totals = monthlyTotals(sessions, finishedDays, user.timezone);

    const keys = new Set<string>();
    for (let month = joined; !last.isBefore(month); month = month.next()) keys.add(month.key);
    for (const key of totals.keys()) {
      if (!last.isBefore(RecapPeriod.parse(key))) keys.add(key);
    }

    const monthly = [...keys]
      .sort()
      .reverse()
      .map((key): RecapSummaryDto => {
        const month = totals.get(key) ?? { booksFinished: 0, countedMinutes: 0, pagesRead: 0 };
        return {
          period: key,
          kind: 'month',
          booksFinished: month.booksFinished,
          countedMinutes: month.countedMinutes,
          freshStart: isFreshStart(month),
        };
      });
    return { monthly };
  }

  /** The recap of one month that is over (`2026-11`). */
  async get(user: User, rawPeriod: unknown): Promise<RecapDto> {
    const period = RecapPeriod.parse(rawPeriod);
    if (!period.isClosedOn(this.today(user))) throw new RecapNotReadyError();

    // One extra day on each side absorbs the reader's UTC offset; the recap keeps only
    // the sessions that ended inside the month in their timezone.
    const window = {
      from: new Date(parseIsoDay(period.firstDay)!.getTime() - DAY_MS),
      to: new Date(parseIsoDay(period.lastDay)!.getTime() + 2 * DAY_MS),
    };
    const [sessions, booksFinished, challengesWon, badges] = await Promise.all([
      this.recaps.sessions(user.id, window),
      this.recaps.booksFinished(user.id, period.firstDay, period.lastDay),
      this.challengeWins.countWon(user.id, period.firstDay, period.lastDay),
      this.badges.earnedIn(user.id, period.firstDay, period.lastDay),
    ]);
    return toRecapDto(
      ReadingRecap.from({
        period,
        timezone: user.timezone,
        sessions,
        booksFinished,
        challengesWon,
        badges,
      }),
    );
  }

  private today(user: User): string {
    return isoDayInTimezone(this.now(), user.timezone);
  }
}
