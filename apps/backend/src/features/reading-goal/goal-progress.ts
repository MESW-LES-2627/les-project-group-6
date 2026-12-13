import type { ReadingActivityQuery } from '../reading-session/reading-activity-query.js';
import type { ReadingProgressQuery } from '../reading-status/reading-progress-query.js';
import type { UserId } from '../user/user.js';
import type { GoalMetric, GoalYear } from './reading-goal.js';

/** How far a reader is in a goal's metric during its year. */
export interface GoalProgress {
  of(userId: UserId, year: GoalYear, metric: GoalMetric): Promise<number>;
}

/**
 * Progress from the reading modules' published read contracts, so the goal follows the
 * same rules as everything else (#263):
 * - books: books marked finished with a `finished_on` day in that year;
 * - minutes: counted minutes of the sessions that ended in that year.
 * Years are UTC calendar years, like challenge periods.
 */
export class ReadingGoalProgress implements GoalProgress {
  constructor(
    private readonly activity: ReadingActivityQuery,
    private readonly progress: ReadingProgressQuery,
  ) {}

  async of(userId: UserId, year: GoalYear, metric: GoalMetric): Promise<number> {
    const from = new Date(Date.UTC(year.value, 0, 1));
    const windows = [{ userId: userId.value, from }];
    if (metric === 'books') {
      const finished = await this.progress.booksFinished({
        windows,
        endDate: `${year.value}-12-31`,
      });
      return finished.length;
    }
    const read = await this.activity.countedMinutes({
      windows,
      to: new Date(Date.UTC(year.value + 1, 0, 1)),
    });
    return read.reduce((sum, r) => sum + r.minutes, 0);
  }
}
