import type { IFriendRepository } from '../friend/friend-repository.js';
import { CanSeeProfilePart } from '../../user/profile-visibility.js';
import { UserId } from '../../user/user.js';
import type { IUserRepository } from '../../user/user-repository.js';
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
 * Strangers' events are never asked for, so only a friend whose `activity` part is
 * `only_me` is left out (#287, F-PROF-02).
 */
export class ActivityService {
  constructor(
    private readonly friends: IFriendRepository,
    private readonly query: ActivityQuery,
    private readonly users: Pick<IUserRepository, 'findByIds'>,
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

    const friendIds = await this.sharingFriends(viewer);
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

  /** The viewer's friends who let friends see their activity. */
  private async sharingFriends(viewer: UserId): Promise<UserId[]> {
    const friendIds = (await this.friends.friendsOf(viewer)).map((f) => UserId.of(f.userId));
    const friends = await this.users.findByIds(friendIds);
    return friends
      .filter((friend) =>
        new CanSeeProfilePart(friend.id, friend.visibility).isSatisfiedBy(viewer, true, 'activity'),
      )
      .map((friend) => friend.id);
  }
}
