import { parseIsoDay, previousIsoDay } from '../../utils/calendar.js';
import { InvalidValueError } from '../../utils/errors.js';
import type { UserId } from '../user/user.js';

export interface ReadingStreakState {
  userId: UserId;
  streakType: string;
  currentStreak: number;
  longestStreak: number;
  /** Last calendar day (`YYYY-MM-DD`, in the reader's timezone) that counted for the streak. */
  lastReadDate: string | null;
}

/** The streak as seen on a given day: a streak is alive while the reader read today or yesterday. */
export interface StreakSnapshot {
  currentStreak: number;
  longestStreak: number;
  readToday: boolean;
}

/**
 * Aggregate root of the Statistics context: a reader's daily reading streak (F-READ-04).
 * It references the reader by id only, so changing the streak never loads or saves the
 * profile, and a profile edit can never overwrite the streak.
 */
export class ReadingStreak {
  readonly userId: UserId;
  readonly streakType: string;
  private _currentStreak: number;
  private _longestStreak: number;
  private _lastReadDate: string | null;

  private constructor(state: ReadingStreakState) {
    this.userId = state.userId;
    this.streakType = state.streakType;
    this._currentStreak = state.currentStreak;
    this._longestStreak = state.longestStreak;
    this._lastReadDate = state.lastReadDate;
  }

  /** A reader who has not read yet: a daily streak at 0. */
  static startFor(userId: UserId): ReadingStreak {
    return new ReadingStreak({
      userId,
      streakType: 'daily',
      currentStreak: 0,
      longestStreak: 0,
      lastReadDate: null,
    });
  }

  /** Rebuilds a stored streak (used by the repository). */
  static reconstitute(state: ReadingStreakState): ReadingStreak {
    return new ReadingStreak(state);
  }

  get currentStreak(): number {
    return this._currentStreak;
  }

  get longestStreak(): number {
    return this._longestStreak;
  }

  get lastReadDate(): string | null {
    return this._lastReadDate;
  }

  /**
   * Counts `today` (`YYYY-MM-DD` in the reader's timezone) as a reading day:
   * - already counted today: nothing changes;
   * - last counted yesterday: the streak grows by one;
   * - otherwise (first read, or a day was missed): the streak restarts at 1.
   * The longest streak keeps its best value. Returns whether anything changed.
   */
  recordReadingDay(today: string): boolean {
    if (!parseIsoDay(today)) throw new InvalidValueError(`Invalid reading day: ${today}`);
    if (this._lastReadDate === today) return false;

    this._currentStreak =
      this._lastReadDate === previousIsoDay(today) ? this._currentStreak + 1 : 1;
    this._longestStreak = Math.max(this._longestStreak, this._currentStreak);
    this._lastReadDate = today;
    return true;
  }

  /**
   * The streak as it stands on `today`: the stored streak is still alive when the last
   * reading day is today or yesterday, and is 0 once a whole day has been missed.
   */
  on(today: string): StreakSnapshot {
    const readToday = this._lastReadDate === today;
    const alive = readToday || this._lastReadDate === previousIsoDay(today);
    return {
      currentStreak: alive ? this._currentStreak : 0,
      longestStreak: this._longestStreak,
      readToday,
    };
  }
}
