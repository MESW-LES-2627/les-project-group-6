// @req F-READ-05
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  GoalTarget,
  GoalYear,
  goalMetricOf,
  ReadingGoal,
  ReadingGoalId,
} from '../../src/features/reading/goal/reading-goal.js';
import { UserId } from '../../src/features/user/user.js';
import { InvalidValueError } from '../../src/utils/errors.js';

const NOW = new Date('2026-12-13T10:00:00Z');
const LATER = new Date('2026-12-14T10:00:00Z');

const newGoal = () =>
  ReadingGoal.create(
    {
      userId: UserId.generate(),
      year: GoalYear.of(2026),
      metric: 'books',
      target: GoalTarget.of(24),
    },
    NOW,
  );

describe('ReadingGoal (#263)', () => {
  test('a goal is books or minutes', () => {
    assert.equal(goalMetricOf('books'), 'books');
    assert.equal(goalMetricOf('minutes'), 'minutes');
    for (const raw of ['pages', '', undefined, 1]) {
      assert.throws(() => goalMetricOf(raw), InvalidValueError);
    }
  });

  test('the year is a whole number from 2000 to 2100', () => {
    assert.equal(GoalYear.of(2000).value, 2000);
    assert.equal(GoalYear.of(2100).value, 2100);
    assert.equal(GoalYear.at(new Date('2027-01-01T00:00:00Z')).value, 2027);
    for (const raw of [1999, 2101, 2026.5, '2026', null]) {
      assert.throws(() => GoalYear.of(raw), InvalidValueError);
    }
  });

  test('the target is a whole number above 0', () => {
    assert.equal(GoalTarget.of(1).value, 1);
    assert.equal(GoalTarget.of(1_000_000).value, 1_000_000);
    for (const raw of [0, -5, 2.5, 1_000_001, '24', undefined]) {
      assert.throws(() => GoalTarget.of(raw), InvalidValueError);
    }
  });

  test('a new goal gets an id and the creation time', () => {
    const goal = newGoal();
    assert.ok(ReadingGoalId.of(goal.id.value));
    assert.equal(goal.createdAt, NOW);
    assert.equal(goal.updatedAt, NOW);
    assert.ok(goal.covers(GoalYear.of(2026), 'books'));
    assert.ok(!goal.covers(GoalYear.of(2026), 'minutes'));
  });

  test('change keeps what is not given and moves the update time', () => {
    const goal = newGoal();
    goal.change({ target: GoalTarget.of(30) }, LATER);
    assert.equal(goal.target.value, 30);
    assert.equal(goal.metric, 'books');
    assert.equal(goal.year.value, 2026);
    assert.equal(goal.updatedAt, LATER);

    goal.change({ year: GoalYear.of(2027), metric: 'minutes' }, LATER);
    assert.ok(goal.covers(GoalYear.of(2027), 'minutes'));
    assert.equal(goal.target.value, 30);
  });

  test('only its reader owns it', () => {
    const goal = newGoal();
    assert.ok(goal.isOwnedBy(goal.userId));
    assert.ok(!goal.isOwnedBy(UserId.generate()));
  });
});
