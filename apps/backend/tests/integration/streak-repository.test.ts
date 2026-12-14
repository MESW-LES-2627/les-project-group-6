// @req F-READ-04
import { after, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../../src/database/pool.js';
import { DrizzleStreakRepository } from '../../src/features/statistics/streak-repository.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

describe('DrizzleStreakRepository Integration', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const users = new DrizzleUserRepository(db);
  const streaks = new DrizzleStreakRepository(db);

  const reader = () =>
    User.register({
      id: UserId.of('c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a31'),
      email: Email.of('streak@example.com'),
      username: Username.of('streaker'),
      displayName: 'Streaker',
    });

  beforeEach(async () => {
    await truncateTables(pool, ['users']);
  });

  after(async () => {
    await truncateTables(pool, ['users']);
    await pool.end();
  });

  test('a reader who never read has a daily streak at 0', async () => {
    const user = reader();
    await users.add(user);

    const streak = await streaks.findByUser(user.id);

    assert.strictEqual(streak.streakType, 'daily');
    assert.strictEqual(streak.currentStreak, 0);
    assert.strictEqual(streak.longestStreak, 0);
    assert.strictEqual(streak.lastReadDate, null);
  });

  test('saves the streak and finds it again', async () => {
    const user = reader();
    await users.add(user);
    const streak = await streaks.findByUser(user.id);
    streak.recordReadingDay('2026-11-15');
    streak.recordReadingDay('2026-11-16');

    await streaks.save(streak);
    const found = await streaks.findByUser(user.id);

    assert.strictEqual(found.currentStreak, 2);
    assert.strictEqual(found.longestStreak, 2);
    assert.strictEqual(found.lastReadDate, '2026-11-16');
  });

  // The streak and the profile are separate aggregates: saving a profile loaded before the
  // streak changed must not write the old streak back.
  test('saving the profile leaves the streak alone', async () => {
    const user = reader();
    await users.add(user);
    const profile = (await users.findById(user.id))!;
    const streak = await streaks.findByUser(user.id);
    streak.recordReadingDay('2026-11-16');
    await streaks.save(streak);

    profile.rename('Renamed');
    await users.save(profile);

    assert.strictEqual((await streaks.findByUser(user.id)).currentStreak, 1);
    assert.strictEqual((await users.findById(user.id))?.displayName, 'Renamed');
  });
});
