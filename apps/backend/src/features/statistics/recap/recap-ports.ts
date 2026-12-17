import type { UserId } from '../../user/user.js';
import type { RecapBadge } from './reading-recap.js';

/**
 * How many challenges a reader won among those that ended in a period. The Groups
 * context answers it (`ChallengeWinsQuery`), so the recap does not know how a challenge
 * is scored.
 */
export interface ChallengeWins {
  /** `firstDay` and `lastDay` are ISO days, both included. */
  countWon(userId: UserId, firstDay: string, lastDay: string): Promise<number>;
}

/** The badges a reader earned in a period (F-GAM-01). */
export interface EarnedBadges {
  /** `firstDay` and `lastDay` are ISO days, both included. */
  earnedIn(userId: UserId, firstDay: string, lastDay: string): Promise<RecapBadge[]>;
}

/** Null Object: without the Groups context no challenge is ever won. */
export class NoChallengeWins implements ChallengeWins {
  async countWon(): Promise<number> {
    return 0;
  }
}

/** Null Object: badges are not built yet (#219), so no recap lists any. */
export class NoEarnedBadges implements EarnedBadges {
  async earnedIn(): Promise<RecapBadge[]> {
    return [];
  }
}
