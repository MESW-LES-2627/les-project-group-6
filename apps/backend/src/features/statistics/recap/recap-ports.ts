import type { UserId } from '../../user/user.js';
import type { RecapBadge } from './reading-recap.js';

/** The challenges a reader took part in that ended in a period, and how many they won. */
export interface ChallengeTally {
  joined: number;
  won: number;
}

/**
 * How a reader did in the challenges that ended in a period. The Groups context answers
 * it (`ChallengeResultsQuery`), so the recap does not know how a challenge is scored.
 */
export interface ChallengeResults {
  /** `firstDay` and `lastDay` are ISO days, both included. */
  tally(userId: UserId, firstDay: string, lastDay: string): Promise<ChallengeTally>;
}

/** The badges a reader earned in a period (F-GAM-01). */
export interface EarnedBadges {
  /** `firstDay` and `lastDay` are ISO days, both included. */
  earnedIn(userId: UserId, firstDay: string, lastDay: string): Promise<RecapBadge[]>;
}

/** Null Object: without the Groups context the reader took part in no challenge. */
export class NoChallengeResults implements ChallengeResults {
  async tally(): Promise<ChallengeTally> {
    return { joined: 0, won: 0 };
  }
}

/** Null Object: badges are not built yet (#219), so no recap lists any. */
export class NoEarnedBadges implements EarnedBadges {
  async earnedIn(): Promise<RecapBadge[]> {
    return [];
  }
}
