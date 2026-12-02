import type { ProfileVisibility, UserId } from './user.js';

/**
 * Specification (DDD): who may see a reader's profile (F-PROF-02).
 *
 * The owner always sees their own profile, a public profile is visible to
 * everyone, and a private profile is visible only to friends. Keeping the rule
 * here stops the profile page and the profile's reviews from drifting apart.
 */
export class CanViewProfile {
  constructor(
    private readonly ownerId: UserId,
    private readonly visibility: ProfileVisibility,
  ) {}

  /** True when the answer depends on friendship; callers can skip the lookup otherwise. */
  needsFriendship(viewerId: UserId): boolean {
    return !this.ownerId.equals(viewerId) && this.visibility !== 'public';
  }

  isSatisfiedBy(viewerId: UserId, isFriend: boolean): boolean {
    return this.ownerId.equals(viewerId) || this.visibility === 'public' || isFriend;
  }
}
