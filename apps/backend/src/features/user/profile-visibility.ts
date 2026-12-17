import type { ProfileVisibility, UserId } from './user.js';
import type { ProfilePart, Visibility } from './visibility.js';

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

/**
 * Specification (DDD): who may see one part of a reader's profile (#287, F-PROF-02).
 *
 * The owner always sees everything; `everyone` shows a part to every reader, `friends`
 * to the owner's friends, and `only_me` to nobody else. Every place that shows a reader's
 * books, stats, reviews, activity, "reading now" or friends asks this one rule.
 */
export class CanSeeProfilePart {
  constructor(
    private readonly ownerId: UserId,
    private readonly visibility: Visibility,
  ) {}

  /** True when the answer depends on friendship; callers can skip the lookup otherwise. */
  needsFriendship(viewerId: UserId, part: ProfilePart): boolean {
    return !this.ownerId.equals(viewerId) && this.visibility.audienceOf(part) === 'friends';
  }

  isSatisfiedBy(viewerId: UserId, isFriend: boolean, part: ProfilePart): boolean {
    if (this.ownerId.equals(viewerId)) return true;
    const audience = this.visibility.audienceOf(part);
    return audience === 'everyone' || (audience === 'friends' && isFriend);
  }
}
