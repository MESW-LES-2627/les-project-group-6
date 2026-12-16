import type { Clock } from '../../utils/clock.js';
import { DAY_MS, isoDayInTimezone, previousIsoDay } from '../../utils/calendar.js';
import { NotFoundError } from '../../utils/errors.js';
import { dayMinutesCountForStreak, progressCountsForStreak } from './streak-rules.js';
import type {
  SessionCompleted,
  SessionCompletedListener,
} from '../reading/session/reading-session-service.js';
import type {
  ProgressRecorded,
  ProgressRecordedListener,
} from '../reading/status/reading-status.js';
import { UserId, type User } from '../user/user.js';
import type { IUserRepository } from '../user/user-repository.js';
import { ReadingStreak } from './reading-streak.js';
import type { IStreakRepository } from './streak-repository.js';

export interface StreakRoadmapResult {
  updated: boolean;
  streak: ReadingStreak;
}

export interface StreakStatusDto {
  currentStreak: number;
  longestStreak: number;
  /** Today already counts for the streak. */
  readToday: boolean;
  lastReadDate: string | null;
  streakType: string;
}

export interface StreakDayDto {
  date: string;
  read: boolean;
}

/**
 * The streak as every screen shows it: Home, the reader's own profile and another reader's
 * profile all get this shape, so they cannot disagree (F-READ-04, F-PROF-01).
 */
export interface StreakSummaryDto {
  current: number;
  longest: number;
  /** Today already counts for the streak. */
  readToday: boolean;
  lastReadDate: string | null;
  streakType: string;
  /** Streak freeze is an Extra (features_priority.md #9); always 0 until it exists. */
  freezesLeft: number;
  /** The last 28 days in the reader's timezone, oldest first; the last entry is today. */
  days: StreakDayDto[];
}

export interface IStreakSessionReader {
  findCompletedSessions(
    userId: UserId,
    since?: Date,
  ): Promise<{ endedAt: Date; countedMinutes: number }[]>;
}

/** Days shown in the streak calendar. */
export const STREAK_CALENDAR_DAYS = 28;

const asUserId = (userId: UserId | string): UserId =>
  typeof userId === 'string' ? UserId.of(userId) : userId;

// Application service for the daily reading streak (F-READ-04). The streak is the
// `ReadingStreak` aggregate; the reader is only read for their timezone. It observes the
// reading events (a finished session, a change in the library) and applies the rules of
// streak-rules.ts itself, so the reading features do not know them.
export class StreakService implements SessionCompletedListener, ProgressRecordedListener {
  constructor(
    private readonly users: IUserRepository,
    private readonly streaks: IStreakRepository,
    private readonly sessions?: IStreakSessionReader,
    private readonly now: Clock = () => new Date(),
  ) {}

  /** F-READ-04: a session counts once the reader's sessions that day add up to 5+ minutes. */
  async sessionCompleted(event: SessionCompleted): Promise<void> {
    if (event.countedMinutes > 0) {
      await this.recordSession(event.userId, event.endedAt, event.countedMinutes);
    }
  }

  /** Reading away from the app still counts: see `progressCountsForStreak` (F-READ-04). */
  async progressRecorded(event: ProgressRecorded): Promise<void> {
    if (progressCountsForStreak(event.before, event.after)) {
      await this.recordReadToday(event.userId);
    }
  }

  /** Counts today, in the reader's timezone, as a reading day and saves the streak if it changed. */
  async recordReadToday(
    userId: UserId | string,
    referenceDate?: Date,
  ): Promise<StreakRoadmapResult> {
    const user = await this.findUser(asUserId(userId));
    const streak = await this.streaks.findByUser(user.id);
    const today = isoDayInTimezone(referenceDate ?? this.now(), user.timezone);

    const updated = streak.recordReadingDay(today);
    if (updated) await this.streaks.save(streak);
    return { updated, streak };
  }

  /**
   * A timed session just finished (and was saved). Its day counts once the reader's sessions
   * that ended that day add up to 5+ counted minutes, so two short sessions count like one
   * long one. `countedMinutes` is only used when there is no session reader to add up from.
   */
  async recordSession(
    userId: UserId | string,
    endedAt: Date,
    countedMinutes: number,
  ): Promise<StreakRoadmapResult> {
    const user = await this.findUser(asUserId(userId));
    const streak = await this.streaks.findByUser(user.id);
    const day = isoDayInTimezone(endedAt, user.timezone);
    if (streak.lastReadDate === day) return { updated: false, streak };

    // Every session that ended on `day` ended at most a day before this one.
    const minutes = this.sessions
      ? ((await this.minutesByDay(user, new Date(endedAt.getTime() - DAY_MS))).get(day) ?? 0)
      : countedMinutes;
    if (!dayMinutesCountForStreak(minutes)) return { updated: false, streak };

    const updated = streak.recordReadingDay(day);
    if (updated) await this.streaks.save(streak);
    return { updated, streak };
  }

  /** The live streak: 0 once a whole day has passed without reading. */
  async calculateStreakStatus(
    userId: UserId | string,
    referenceDate?: Date,
  ): Promise<StreakStatusDto> {
    const user = await this.findUser(asUserId(userId));
    return this.statusFor(user, referenceDate ?? this.now());
  }

  /** The live streak of a reader already loaded. */
  async statusFor(user: User, at: Date = this.now()): Promise<StreakStatusDto> {
    return StreakService.statusOf(await this.streaks.findByUser(user.id), user.timezone, at);
  }

  /** The live streak as it stands at `at` in the reader's timezone. */
  static statusOf(streak: ReadingStreak, timezone: string, at: Date): StreakStatusDto {
    const snapshot = streak.on(isoDayInTimezone(at, timezone));
    return {
      currentStreak: snapshot.currentStreak,
      longestStreak: snapshot.longestStreak,
      readToday: snapshot.readToday,
      lastReadDate: streak.lastReadDate,
      streakType: streak.streakType,
    };
  }

  /** The live streak and its calendar. */
  static summaryOf(
    streak: ReadingStreak,
    timezone: string,
    at: Date,
    days: StreakDayDto[],
  ): StreakSummaryDto {
    const status = StreakService.statusOf(streak, timezone, at);
    return {
      current: status.currentStreak,
      longest: status.longestStreak,
      readToday: status.readToday,
      lastReadDate: status.lastReadDate,
      streakType: status.streakType,
      freezesLeft: 0,
      days,
    };
  }

  /** The summary of a reader with no streak service (nothing read yet, empty calendar). */
  static emptySummary(user: User, at: Date): StreakSummaryDto {
    return StreakService.summaryOf(ReadingStreak.startFor(user.id), user.timezone, at, []);
  }

  /** The streak summary with the 28-day calendar, as Home and every profile show it. */
  async summaryFor(user: User, at: Date = this.now()): Promise<StreakSummaryDto> {
    const streak = await this.streaks.findByUser(user.id);
    const days = await this.calendarOf(user, streak, STREAK_CALENDAR_DAYS, at);
    return StreakService.summaryOf(streak, user.timezone, at, days);
  }

  /** The last `daysCount` days (oldest first) of a reader, found by id. */
  async getStreakCalendar(
    userId: UserId | string,
    daysCount = STREAK_CALENDAR_DAYS,
    referenceDate?: Date,
  ): Promise<StreakDayDto[]> {
    const user = await this.findUser(asUserId(userId));
    const streak = await this.streaks.findByUser(user.id);
    return this.calendarOf(user, streak, daysCount, referenceDate ?? this.now());
  }

  /**
   * The last `daysCount` days (oldest first) for the streak calendar. A day is read when its
   * sessions add up to 5+ minutes or it belongs to the current run of the streak, which also
   * covers days counted from page progress or finishing a book.
   */
  private async calendarOf(
    user: User,
    streak: ReadingStreak,
    daysCount: number,
    at: Date,
  ): Promise<StreakDayDto[]> {
    const today = isoDayInTimezone(at, user.timezone);

    const dates: string[] = [];
    for (let day = today, i = 0; i < daysCount; i++, day = previousIsoDay(day)) {
      dates.unshift(day);
    }

    const readDates = new Set<string>();
    // One extra day on each side absorbs the reader's UTC offset.
    const since = new Date(at.getTime() - (daysCount + 1) * DAY_MS);
    for (const [day, minutes] of await this.minutesByDay(user, since)) {
      if (dayMinutesCountForStreak(minutes)) readDates.add(day);
    }
    // The current run: `currentStreak` consecutive days ending on `lastReadDate`.
    for (
      let day = streak.lastReadDate, i = 0;
      day !== null && i < Math.min(streak.currentStreak, daysCount);
      i++, day = previousIsoDay(day)
    ) {
      readDates.add(day);
    }

    return dates.map((date) => ({ date, read: readDates.has(date) }));
  }

  /** Counted minutes of finished sessions per day (`YYYY-MM-DD` in the reader's timezone). */
  private async minutesByDay(user: User, since: Date): Promise<Map<string, number>> {
    const totals = new Map<string, number>();
    if (!this.sessions) return totals;
    for (const session of await this.sessions.findCompletedSessions(user.id, since)) {
      const day = isoDayInTimezone(session.endedAt, user.timezone);
      totals.set(day, (totals.get(day) ?? 0) + session.countedMinutes);
    }
    return totals;
  }

  private async findUser(id: UserId): Promise<User> {
    const user = await this.users.findById(id);
    if (!user) throw new NotFoundError('User');
    return user;
  }
}
