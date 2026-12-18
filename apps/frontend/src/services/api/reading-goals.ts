// Personal reading goals (#263, F-READ-05).
import { apiFetch, ensureOk, getJson, id, sendJson } from './http';

/** What a goal counts: books finished, or counted minutes of reading sessions. */
export type ApiGoalMetric = 'books' | 'minutes';

/** One of the reader's yearly goals; at most one per metric and year. */
export interface ApiReadingGoal {
  id: string;
  year: number;
  metric: ApiGoalMetric;
  target: number;
  /** Books finished or minutes read in that year so far. */
  progress: number;
  createdAt: string;
  updatedAt: string;
}

/** The reader's goals, newest year first; only one year when given. */
export async function getReadingGoals(year?: number): Promise<ApiReadingGoal[]> {
  const query = year === undefined ? '' : `?year=${year}`;
  return getJson(`/profile/goals${query}`, 'Failed to load your reading goals');
}

/**
 * Creates a goal for the current year (the server picks the year);
 * `409 GOAL_EXISTS` when this year already has a goal for the metric.
 */
export async function createReadingGoal(goal: {
  metric: ApiGoalMetric;
  target: number;
}): Promise<ApiReadingGoal> {
  return sendJson('POST', '/profile/goals', goal, 'Failed to save the reading goal');
}

/** Changes a goal's target; goals are private and can change at any time. */
export async function updateReadingGoal(
  goalId: string,
  change: { target: number },
): Promise<ApiReadingGoal> {
  return sendJson('PUT', `/profile/goals/${id(goalId)}`, change, 'Failed to save the reading goal');
}

export async function deleteReadingGoal(goalId: string): Promise<void> {
  await ensureOk(
    await apiFetch(`/profile/goals/${id(goalId)}`, { method: 'DELETE' }),
    'Failed to delete the reading goal',
  );
}
