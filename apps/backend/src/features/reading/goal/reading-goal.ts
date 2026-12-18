import crypto from 'node:crypto';
import { BusinessRuleViolationError, InvalidValueError } from '../../../utils/errors.js';
import { Uuid } from '../../../utils/uuid.js';
import type { UserId } from '../../user/user.js';

export class ReadingGoalId extends Uuid {
  declare private readonly brand: 'ReadingGoalId';

  static of(raw: unknown): ReadingGoalId {
    return new ReadingGoalId(Uuid.parse(raw, 'goal id'));
  }

  static generate(): ReadingGoalId {
    return new ReadingGoalId(crypto.randomUUID());
  }
}

/** What a goal counts: books finished, or counted minutes of reading sessions. */
export const GOAL_METRICS = ['books', 'minutes'] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];

export function goalMetricOf(raw: unknown): GoalMetric {
  if (typeof raw === 'string' && (GOAL_METRICS as readonly string[]).includes(raw)) {
    return raw as GoalMetric;
  }
  throw new InvalidValueError(`Goal metric must be "books" or "minutes", got ${String(raw)}`);
}

export const MIN_GOAL_YEAR = 2000;
export const MAX_GOAL_YEAR = 2100;

/** The calendar year a goal is for. */
export class GoalYear {
  private constructor(readonly value: number) {}

  static of(raw: unknown): GoalYear {
    if (
      !Number.isInteger(raw) ||
      (raw as number) < MIN_GOAL_YEAR ||
      (raw as number) > MAX_GOAL_YEAR
    ) {
      throw new InvalidValueError(
        `Goal year must be a whole number from ${MIN_GOAL_YEAR} to ${MAX_GOAL_YEAR}, got ${String(raw)}`,
      );
    }
    return new GoalYear(raw as number);
  }

  /** The UTC calendar year of an instant. */
  static at(date: Date): GoalYear {
    return GoalYear.of(date.getUTCFullYear());
  }
}

export const MAX_GOAL_TARGET = 1_000_000;

/** How many books or minutes the reader aims for: a whole number above 0. */
export class GoalTarget {
  private constructor(readonly value: number) {}

  static of(raw: unknown): GoalTarget {
    if (!Number.isInteger(raw) || (raw as number) < 1 || (raw as number) > MAX_GOAL_TARGET) {
      throw new InvalidValueError(
        `Goal target must be a whole number from 1 to ${MAX_GOAL_TARGET}, got ${String(raw)}`,
      );
    }
    return new GoalTarget(raw as number);
  }
}

/** A reader has at most one goal per metric and year (#263). */
export class GoalTakenError extends BusinessRuleViolationError {
  constructor(year: GoalYear, metric: GoalMetric) {
    super(`You already have a ${metric} goal for ${year.value}`, 'GOAL_EXISTS');
  }
}

export interface ReadingGoalState {
  id: ReadingGoalId;
  userId: UserId;
  year: GoalYear;
  metric: GoalMetric;
  target: GoalTarget;
  createdAt: Date;
  updatedAt: Date;
}

export interface GoalChange {
  year?: GoalYear;
  metric?: GoalMetric;
  target?: GoalTarget;
}

// Aggregate root: one reader's goal for one year (#263, F-READ-05). It holds only the
// target; progress comes from the reading modules when the goal is read.
export class ReadingGoal {
  readonly id: ReadingGoalId;
  readonly userId: UserId;
  private _year: GoalYear;
  private _metric: GoalMetric;
  private _target: GoalTarget;
  readonly createdAt: Date;
  private _updatedAt: Date;

  private constructor(state: ReadingGoalState) {
    this.id = state.id;
    this.userId = state.userId;
    this._year = state.year;
    this._metric = state.metric;
    this._target = state.target;
    this.createdAt = state.createdAt;
    this._updatedAt = state.updatedAt;
  }

  static create(
    props: { userId: UserId; year: GoalYear; metric: GoalMetric; target: GoalTarget },
    now: Date = new Date(),
  ): ReadingGoal {
    return new ReadingGoal({
      id: ReadingGoalId.generate(),
      ...props,
      createdAt: now,
      updatedAt: now,
    });
  }

  /** Rebuilds a goal that already exists (used by the repository). */
  static reconstitute(state: ReadingGoalState): ReadingGoal {
    return new ReadingGoal(state);
  }

  get year(): GoalYear {
    return this._year;
  }

  get metric(): GoalMetric {
    return this._metric;
  }

  get target(): GoalTarget {
    return this._target;
  }

  get updatedAt(): Date {
    return this._updatedAt;
  }

  isOwnedBy(userId: UserId): boolean {
    return this.userId.equals(userId);
  }

  /** Whether this goal is the reader's one for that year and metric. */
  covers(year: GoalYear, metric: GoalMetric): boolean {
    return this._year.value === year.value && this._metric === metric;
  }

  /** Changes what the request gives; the rest keeps its value. */
  change(change: GoalChange, now: Date = new Date()): void {
    if (change.year) this._year = change.year;
    if (change.metric) this._metric = change.metric;
    if (change.target) this._target = change.target;
    this._updatedAt = now;
  }
}
