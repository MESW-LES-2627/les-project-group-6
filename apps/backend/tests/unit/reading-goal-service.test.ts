// @req F-READ-05
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { GoalProgress } from '../../src/features/reading-goal/goal-progress.js';
import { GoalTakenError } from '../../src/features/reading-goal/reading-goal.js';
import { ReadingGoalService } from '../../src/features/reading-goal/reading-goal-service.js';
import { UserId } from '../../src/features/user/user.js';
import { InvalidValueError, NotFoundError } from '../../src/utils/errors.js';
import { InMemoryReadingGoalRepository } from '../helpers/in-memory-repositories.js';

const ANA = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380c01';
const RUI = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380c02';
const MISSING = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380c99';
const NOW = new Date('2026-12-13T10:00:00Z');

/** Ana finished 5 books and read 1200 minutes in 2026; nothing in other years. */
class FakeProgress implements GoalProgress {
  async of(userId: UserId, year: { value: number }, metric: 'books' | 'minutes') {
    if (userId.value !== ANA || year.value !== 2026) return 0;
    return metric === 'books' ? 5 : 1200;
  }
}

describe('ReadingGoalService (#263)', () => {
  let goals: ReadingGoalService;

  beforeEach(() => {
    goals = new ReadingGoalService(
      new InMemoryReadingGoalRepository(),
      new FakeProgress(),
      () => NOW,
    );
  });

  test('creates a goal with its progress; the year defaults to this one', async () => {
    const books = await goals.create(ANA, { metric: 'books', target: 24 });
    assert.equal(books.year, 2026);
    assert.equal(books.metric, 'books');
    assert.equal(books.target, 24);
    assert.equal(books.progress, 5);
    assert.equal(books.createdAt, NOW.toISOString());

    const minutes = await goals.create(ANA, { year: 2026, metric: 'minutes', target: 6000 });
    assert.equal(minutes.progress, 1200);
  });

  test('one goal per metric and year: at most two a year', async () => {
    await goals.create(ANA, { metric: 'books', target: 24 });
    await goals.create(ANA, { metric: 'minutes', target: 6000 });
    await assert.rejects(goals.create(ANA, { metric: 'books', target: 12 }), GoalTakenError);
    await assert.rejects(goals.create(ANA, { metric: 'minutes', target: 1 }), (error) => {
      assert.ok(error instanceof GoalTakenError);
      assert.equal(error.code, 'GOAL_EXISTS');
      assert.equal(error.message, 'You already have a minutes goal for 2026');
      return true;
    });
    // Another year, or another reader, is free.
    await goals.create(ANA, { year: 2027, metric: 'books', target: 30 });
    await goals.create(RUI, { metric: 'books', target: 10 });
  });

  test('rejects a bad metric, target or year', async () => {
    for (const input of [
      { metric: 'pages', target: 10 },
      { metric: 'books', target: 0 },
      { metric: 'books' },
      { metric: 'books', target: 10, year: 1999 },
    ]) {
      await assert.rejects(goals.create(ANA, input), InvalidValueError, JSON.stringify(input));
    }
  });

  test("lists the reader's goals, newest year first, and filters by year", async () => {
    await goals.create(ANA, { year: 2025, metric: 'books', target: 20 });
    await goals.create(ANA, { metric: 'minutes', target: 6000 });
    await goals.create(ANA, { metric: 'books', target: 24 });
    await goals.create(RUI, { metric: 'books', target: 10 });

    const all = await goals.list(ANA);
    assert.deepEqual(
      all.map((g) => `${g.year} ${g.metric}`),
      ['2026 books', '2026 minutes', '2025 books'],
    );
    const thisYear = await goals.list(ANA, '2026');
    assert.equal(thisYear.length, 2);
    await assert.rejects(goals.list(ANA, 'soon'), InvalidValueError);
  });

  test("gets, edits and deletes only the reader's own goal", async () => {
    const goal = await goals.create(ANA, { metric: 'books', target: 24 });

    assert.equal((await goals.get(ANA, goal.id)).target, 24);
    await assert.rejects(goals.get(RUI, goal.id), NotFoundError);
    await assert.rejects(goals.get(ANA, MISSING), NotFoundError);
    await assert.rejects(goals.update(RUI, goal.id, { target: 1 }), NotFoundError);
    await assert.rejects(goals.remove(RUI, goal.id), NotFoundError);

    const edited = await goals.update(ANA, goal.id, { target: 30 });
    assert.equal(edited.target, 30);
    assert.equal(edited.metric, 'books');

    await goals.remove(ANA, goal.id);
    await assert.rejects(goals.get(ANA, goal.id), NotFoundError);
  });

  test('an edit cannot take the year and metric of another goal', async () => {
    const books = await goals.create(ANA, { metric: 'books', target: 24 });
    await goals.create(ANA, { metric: 'minutes', target: 6000 });

    await assert.rejects(goals.update(ANA, books.id, { metric: 'minutes' }), GoalTakenError);
    // Giving the goal its own year and metric again is fine.
    const same = await goals.update(ANA, books.id, { year: 2026, metric: 'books', target: 25 });
    assert.equal(same.target, 25);
    const moved = await goals.update(ANA, books.id, { year: 2027 });
    assert.equal(moved.year, 2027);
    assert.equal(moved.progress, 0);
  });

  test('an edit needs something to change', async () => {
    const goal = await goals.create(ANA, { metric: 'books', target: 24 });
    await assert.rejects(goals.update(ANA, goal.id, {}), InvalidValueError);
  });
});
