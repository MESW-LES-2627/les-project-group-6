import type { IFriendRepository } from '../friend/friend-repository.js';
import { UserId } from '../../user/user.js';
import type { ActivityQuery, ActivityRow } from './activity-query.js';
import { FeedCursor, feedPageSize, type ActivityEventView, type ActivityPage } from './activity.js';

/** Drops the internal sort key before the event goes on the wire. */
function toEvent(row: ActivityRow): ActivityEventView {
  const { id, kind, occurredAt, actor, book, rating } = row;
  return { id, kind, occurredAt, actor, book, rating };
}

/**
 * Friends' activity on the home page (F-SOC-03).
 *
 * Only accepted friends are asked for, and the list comes from the backend, never the client.
 * Profile visibility (F-PROF-02) needs no extra filter: `CanViewProfile` always lets a friend
 * see a profile, private or public, and strangers' events (even public ones) are never asked for.
 */
export class ActivityService {
  constructor(
    private readonly friends: IFriendRepository,
    private readonly query: ActivityQuery,
  ) {}

  async friendsFeed(
    viewerId: unknown,
    options: { cursor?: unknown; limit?: unknown } = {},
  ): Promise<ActivityPage> {
    const viewer = UserId.of(viewerId);
    const limit = feedPageSize(options.limit);
    const after =
      options.cursor === undefined || options.cursor === ''
        ? undefined
        : FeedCursor.decode(options.cursor);

    const friendIds = (await this.friends.friendsOf(viewer)).map((f) => UserId.of(f.userId));
    // One extra row tells whether an older page exists without a count query.
    const rows = await this.query.forActors(friendIds, { after, limit: limit + 1 });
    const pageRows = rows.slice(0, limit);
    const last = pageRows.at(-1);
    return {
      events: pageRows.map(toEvent),
      nextCursor:
        rows.length > limit && last ? FeedCursor.after(last.sortKey, last.id).encode() : null,
    };
  }
}
