import type { UserId } from '../../user/user.js';
import type { GroupId } from './group.js';

/**
 * Domain events: something an admin did to a group. They carry ids and plain values
 * only; each listener decides what to show (the chat text today, notifications later).
 */
export type GroupEvent =
  | { kind: 'challenge-created'; groupId: GroupId; by: UserId; at: Date }
  | {
      kind: 'club-started';
      groupId: GroupId;
      by: UserId;
      clubName: string;
      book: string;
      /** ISO day the first round closes. */
      deadline: string;
      at: Date;
    }
  | {
      kind: 'round-started';
      groupId: GroupId;
      by: UserId;
      round: number;
      book: string;
      /** ISO day the round closes. */
      deadline: string;
      at: Date;
    }
  | { kind: 'voting-opened'; groupId: GroupId; by: UserId; at: Date };

// Observer: features that react to what happens in a group (the chat posts a system
// message) without the group use cases knowing them.
export interface GroupEventListener {
  groupChanged(event: GroupEvent): Promise<void>;
}

/** Tells every listener, in order, about the event. */
export async function publishGroupEvent(
  listeners: readonly GroupEventListener[],
  event: GroupEvent,
): Promise<void> {
  for (const listener of listeners) await listener.groupChanged(event);
}
