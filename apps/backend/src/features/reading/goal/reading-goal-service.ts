import type { Clock } from '../../../utils/clock.js';
import { InvalidValueError, NotFoundError } from '../../../utils/errors.js';
import { UserId } from '../../user/user.js';
import type { GoalProgress } from './goal-progress.js';
import {
  GoalTakenError,
  GoalTarget,
  GoalYear,
  goalMetricOf,
  ReadingGoal,
  ReadingGoalId,
  type GoalChange,
} from './reading-goal.js';
import type { IReadingGoalRepository } from './reading-goal-repository.js';

/** A goal as the API returns it, with how far the reader is. */
export interface ReadingGoalView {
  id: string;
  year: number;
  metric: 'books' | 'minutes';
  target: number;
  /** Books finished or minutes read in that year so far. */
  progress: number;
  createdAt: string;
  updatedAt: string;
}

export interface GoalInput {
  year?: unknown;
  metric?: unknown;
  target?: unknown;
}

// Application service for personal reading goals (#263, F-READ-05). A reader sees and
// changes only their own goals: another reader's goal answers "not found".
export class ReadingGoalService {
  constructor(
    private readonly goals: IReadingGoalRepository,
    private readonly progress: GoalProgress,
    private readonly now: Clock = () => new Date(),
  ) {}

  async list(rawUserId: unknown, rawYear?: unknown): Promise<ReadingGoalView[]> {
    const userId = UserId.of(rawUserId);
    const year = rawYear === undefined ? undefined : GoalYear.of(Number(rawYear));
    const goals = await this.goals.findForUser(userId, year);
    return Promise.all(goals.map((goal) => this.view(goal)));
  }

  async get(rawUserId: unknown, rawGoalId: unknown): Promise<ReadingGoalView> {
    return this.view(await this.own(rawUserId, rawGoalId));
  }

  /** The year defaults to the current one. */
  async create(rawUserId: unknown, input: GoalInput): Promise<ReadingGoalView> {
    const userId = UserId.of(rawUserId);
    const now = this.now();
    const year = input.year === undefined ? GoalYear.at(now) : GoalYear.of(input.year);
    const metric = goalMetricOf(input.metric);
    const target = GoalTarget.of(input.target);

    if (await this.goals.findFor(userId, year, metric)) throw new GoalTakenError(year, metric);
    const goal = ReadingGoal.create({ userId, year, metric, target }, now);
    await this.goals.add(goal);
    return this.view(goal);
  }

  /** Changes the year, metric and/or target; at least one must be given. */
  async update(rawUserId: unknown, rawGoalId: unknown, input: GoalInput): Promise<ReadingGoalView> {
    const goal = await this.own(rawUserId, rawGoalId);
    const change: GoalChange = {
      year: input.year === undefined ? undefined : GoalYear.of(input.year),
      metric: input.metric === undefined ? undefined : goalMetricOf(input.metric),
      target: input.target === undefined ? undefined : GoalTarget.of(input.target),
    };
    if (!change.year && !change.metric && !change.target) {
      throw new InvalidValueError('Give the year, metric or target to change');
    }

    const year = change.year ?? goal.year;
    const metric = change.metric ?? goal.metric;
    if (!goal.covers(year, metric)) {
      const other = await this.goals.findFor(goal.userId, year, metric);
      if (other) throw new GoalTakenError(year, metric);
    }
    goal.change(change, this.now());
    await this.goals.save(goal);
    return this.view(goal);
  }

  async remove(rawUserId: unknown, rawGoalId: unknown): Promise<void> {
    const goal = await this.own(rawUserId, rawGoalId);
    await this.goals.delete(goal.id);
  }

  private async own(rawUserId: unknown, rawGoalId: unknown): Promise<ReadingGoal> {
    const userId = UserId.of(rawUserId);
    const goal = await this.goals.findById(ReadingGoalId.of(rawGoalId));
    if (!goal || !goal.isOwnedBy(userId)) throw new NotFoundError('Reading goal');
    return goal;
  }

  private async view(goal: ReadingGoal): Promise<ReadingGoalView> {
    return {
      id: goal.id.value,
      year: goal.year.value,
      metric: goal.metric,
      target: goal.target.value,
      progress: await this.progress.of(goal.userId, goal.year, goal.metric),
      createdAt: goal.createdAt.toISOString(),
      updatedAt: goal.updatedAt.toISOString(),
    };
  }
}
