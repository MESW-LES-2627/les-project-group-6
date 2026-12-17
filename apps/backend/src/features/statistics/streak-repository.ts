import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { users } from '../../database/schema.js';
import type { UserId } from '../user/user.js';
import { saveWithBadgeAwards } from './badge-award-repository.js';
import { ReadingStreak } from './reading-streak.js';

export interface IStreakRepository {
  /** The reader's streak; a reader who never read gets a streak at 0. */
  findByUser(userId: UserId): Promise<ReadingStreak>;
  save(streak: ReadingStreak): Promise<void>;
}

// The streak is its own aggregate but is stored in the streak columns of `users`, one row
// per reader. This repository saves the streak, and `DrizzleUserRepository` leaves those
// columns alone. Badge eligibility reads the saved longest streak.
export class DrizzleStreakRepository implements IStreakRepository {
  constructor(private readonly db: NodePgDatabase) {}

  async findByUser(userId: UserId): Promise<ReadingStreak> {
    const [row] = await this.db
      .select({
        streakType: users.streakType,
        currentStreak: users.currentStreak,
        longestStreak: users.longestStreak,
        lastReadDate: users.lastReadDate,
      })
      .from(users)
      .where(eq(users.id, userId.value))
      .limit(1);
    return row ? ReadingStreak.reconstitute({ userId, ...row }) : ReadingStreak.startFor(userId);
  }

  async save(streak: ReadingStreak): Promise<void> {
    await saveWithBadgeAwards(this.db, streak.userId, (tx) =>
      tx
        .update(users)
        .set({
          currentStreak: streak.currentStreak,
          longestStreak: streak.longestStreak,
          lastReadDate: streak.lastReadDate,
        })
        .where(eq(users.id, streak.userId.value)),
    );
  }
}
