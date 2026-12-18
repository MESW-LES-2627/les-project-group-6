import { and, asc, desc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { readingGoals } from '../../../database/schema.js';
import { UserId } from '../../user/user.js';
import {
  GoalTakenError,
  GoalTarget,
  GoalYear,
  goalMetricOf,
  ReadingGoal,
  ReadingGoalId,
  type GoalMetric,
} from './reading-goal.js';

export interface IReadingGoalRepository {
  findById(id: ReadingGoalId): Promise<ReadingGoal | null>;
  /** The reader's goals, newest year first and books before minutes; one year when given. */
  findForUser(userId: UserId, year?: GoalYear): Promise<ReadingGoal[]>;
  findFor(userId: UserId, year: GoalYear, metric: GoalMetric): Promise<ReadingGoal | null>;
  /** Throws `GoalTakenError` when the reader already has a goal for that year and metric. */
  add(goal: ReadingGoal): Promise<void>;
  /** Same rule as `add`. */
  save(goal: ReadingGoal): Promise<void>;
  delete(id: ReadingGoalId): Promise<void>;
}

type GoalRow = typeof readingGoals.$inferSelect;

const isUniqueViolation = (error: unknown): boolean => {
  const cause = (error as { cause?: unknown })?.cause ?? error;
  return (cause as { code?: unknown })?.code === '23505';
};

// Data Mapper: the only place that knows both the reading_goals row and the aggregate.
function toDomain(row: GoalRow): ReadingGoal {
  return ReadingGoal.reconstitute({
    id: ReadingGoalId.of(row.id),
    userId: UserId.of(row.userId),
    year: GoalYear.of(row.year),
    metric: goalMetricOf(row.metric),
    target: GoalTarget.of(row.target),
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  });
}

export class DrizzleReadingGoalRepository implements IReadingGoalRepository {
  constructor(private readonly db: NodePgDatabase) {}

  async findById(id: ReadingGoalId): Promise<ReadingGoal | null> {
    const [row] = await this.db
      .select()
      .from(readingGoals)
      .where(eq(readingGoals.id, id.value))
      .limit(1);
    return row ? toDomain(row) : null;
  }

  async findForUser(userId: UserId, year?: GoalYear): Promise<ReadingGoal[]> {
    const rows = await this.db
      .select()
      .from(readingGoals)
      .where(
        and(
          eq(readingGoals.userId, userId.value),
          year ? eq(readingGoals.year, year.value) : undefined,
        ),
      )
      .orderBy(desc(readingGoals.year), asc(readingGoals.metric));
    return rows.map(toDomain);
  }

  async findFor(userId: UserId, year: GoalYear, metric: GoalMetric): Promise<ReadingGoal | null> {
    const [row] = await this.db
      .select()
      .from(readingGoals)
      .where(
        and(
          eq(readingGoals.userId, userId.value),
          eq(readingGoals.year, year.value),
          eq(readingGoals.metric, metric),
        ),
      )
      .limit(1);
    return row ? toDomain(row) : null;
  }

  async add(goal: ReadingGoal): Promise<void> {
    try {
      await this.db.insert(readingGoals).values({
        id: goal.id.value,
        userId: goal.userId.value,
        year: goal.year.value,
        metric: goal.metric,
        target: goal.target.value,
        createdAt: goal.createdAt.toISOString(),
        updatedAt: goal.updatedAt.toISOString(),
      });
    } catch (error) {
      throw isUniqueViolation(error) ? new GoalTakenError(goal.year, goal.metric) : error;
    }
  }

  async save(goal: ReadingGoal): Promise<void> {
    try {
      await this.db
        .update(readingGoals)
        .set({
          year: goal.year.value,
          metric: goal.metric,
          target: goal.target.value,
          updatedAt: goal.updatedAt.toISOString(),
        })
        .where(eq(readingGoals.id, goal.id.value));
    } catch (error) {
      throw isUniqueViolation(error) ? new GoalTakenError(goal.year, goal.metric) : error;
    }
  }

  async delete(id: ReadingGoalId): Promise<void> {
    await this.db.delete(readingGoals).where(eq(readingGoals.id, id.value));
  }
}
