import type { Membership } from './group.js';

/** When one member's reading starts to count for a group. */
export interface MemberWindow {
  userId: string;
  /** Inclusive: the later of the join time and the period start. */
  from: Date;
}

/**
 * F-GRP-04: a group counts only the reading a member did after joining and inside
 * the period. Challenges and book clubs both build their windows here, so the
 * rule is written once.
 */
export function memberWindows(members: readonly Membership[], startsAt: Date): MemberWindow[] {
  return members.map((m) => ({
    userId: m.userId.value,
    from: m.joinedAt > startsAt ? m.joinedAt : startsAt,
  }));
}
