// @req F-SOC-03 F-PROF-02
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import type {
  ActivityQuery,
  ActivityRow,
} from '../../src/features/social/activity/activity-query.js';
import { ActivityService } from '../../src/features/social/activity/activity-service.js';
import { FeedCursor, feedPageSize } from '../../src/features/social/activity/activity.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { InvalidValueError } from '../../src/utils/errors.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { FakeVisibilityLookup } from '../helpers/visibility-lookup.js';
import {
  InMemoryFriendRepository,
  InMemoryUserRepository,
} from '../helpers/in-memory-repositories.js';

const VIEWER = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const FRIEND = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a12';
const STRANGER = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a13';
const BOOK = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a99';

const row = (actorId: string, n: number): ActivityRow => {
  const at = new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString();
  return {
    id: `review-added:00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    kind: 'review-added',
    occurredAt: at,
    sortKey: at,
    rating: 4,
    actor: { id: actorId, username: 'ana', displayName: 'Ana', photoUrl: null },
    book: { id: BOOK, title: 'Dune', coverUrl: null },
  };
};

/** Same contract as the SQL: actors' rows, newest first, strictly older than the cursor. */
class FakeActivityQuery implements ActivityQuery {
  rows: ActivityRow[] = [];
  askedFor: string[] = [];
  async forActors(
    actorIds: UserId[],
    { after, limit }: { after?: FeedCursor; limit: number },
  ): Promise<ActivityRow[]> {
    this.askedFor = actorIds.map((id) => id.value);
    return this.rows
      .filter((r) => this.askedFor.includes(r.actor.id))
      .sort((a, b) => b.sortKey.localeCompare(a.sortKey) || b.id.localeCompare(a.id))
      .filter(
        (r) =>
          !after ||
          r.sortKey < after.occurredAt ||
          (r.sortKey === after.occurredAt && r.id < after.eventId),
      )
      .slice(0, limit);
  }
}

describe('ActivityService (friends feed)', () => {
  let friends: InMemoryFriendRepository;
  let query: FakeActivityQuery;
  let service: ActivityService;
  let privacy: FakeVisibilityLookup;

  beforeEach(() => {
    friends = new InMemoryFriendRepository();
    query = new FakeActivityQuery();
    privacy = new FakeVisibilityLookup();
    service = new ActivityService(friends, query, privacy);
    friends.befriend(UserId.of(VIEWER), UserId.of(FRIEND));
  });

  test('leaves out a friend who keeps their activity to themselves (#287)', async () => {
    const OTHER = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a14';
    friends.befriend(UserId.of(VIEWER), UserId.of(OTHER));
    privacy.set(UserId.of(OTHER), { activity: 'only_me' });
    query.rows = [row(FRIEND, 1), row(OTHER, 2)];

    const page = await service.friendsFeed(VIEWER);

    assert.deepEqual(query.askedFor, [FRIEND]);
    assert.deepEqual(
      page.events.map((e) => e.actor.id),
      [FRIEND],
    );
  });

  test('a friend sharing activity with friends or everyone is shown (#287)', async () => {
    const OTHER = 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a14';
    friends.befriend(UserId.of(VIEWER), UserId.of(OTHER));
    privacy.set(UserId.of(OTHER), { activity: 'everyone' });
    query.rows = [row(FRIEND, 1), row(OTHER, 2)];

    const page = await service.friendsFeed(VIEWER);

    assert.equal(page.events.length, 2);
  });

  test('asks only for accepted friends, never strangers', async () => {
    query.rows = [row(FRIEND, 1), row(STRANGER, 2)];

    const page = await service.friendsFeed(VIEWER);

    assert.deepEqual(query.askedFor, [FRIEND]);
    assert.deepEqual(
      page.events.map((e) => e.actor.id),
      [FRIEND],
    );
  });

  test('a reader without friends gets an empty page', async () => {
    const page = await service.friendsFeed(STRANGER);
    assert.deepEqual(page, { events: [], nextCursor: null });
  });

  test('30 events: newest first in pages of 10, then the last page has no cursor', async () => {
    query.rows = Array.from({ length: 30 }, (_, n) => row(FRIEND, n));

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 3; i++) {
      const page = await service.friendsFeed(VIEWER, { cursor });
      assert.equal(page.events.length, 10);
      seen.push(...page.events.map((e) => e.occurredAt));
      cursor = page.nextCursor ?? undefined;
      assert.equal(page.nextCursor === null, i === 2);
    }
    assert.deepEqual(seen, [...seen].sort().reverse());
    assert.equal(new Set(seen).size, 30);
  });

  test('does not leak the internal sort key', async () => {
    query.rows = [row(FRIEND, 1)];
    const [event] = (await service.friendsFeed(VIEWER)).events;
    assert.equal('sortKey' in event!, false);
  });

  test('rejects a malformed cursor and an out-of-range limit', async () => {
    await assert.rejects(service.friendsFeed(VIEWER, { cursor: 'nope' }), InvalidValueError);
    await assert.rejects(service.friendsFeed(VIEWER, { limit: '0' }), InvalidValueError);
    await assert.rejects(service.friendsFeed(VIEWER, { limit: '51' }), InvalidValueError);
  });
});

describe('FeedCursor', () => {
  test('round-trips through encode and decode', () => {
    const cursor = FeedCursor.after(
      '2026-12-11 10:00:00.123456+00',
      'book-finished:00000000-0000-4000-8000-000000000001',
    );
    const back = FeedCursor.decode(cursor.encode());
    assert.equal(back.occurredAt, cursor.occurredAt);
    assert.equal(back.eventId, cursor.eventId);
  });

  test('rejects an unknown event kind', () => {
    const forged = Buffer.from(JSON.stringify(['2026-12-11', "x:1' or 1=1"])).toString('base64url');
    assert.throws(() => FeedCursor.decode(forged), InvalidValueError);
  });

  test('page size defaults to 10', () => {
    assert.equal(feedPageSize(undefined), 10);
    assert.equal(feedPageSize('25'), 25);
  });
});

describe('GET /me/activity', () => {
  test('returns the friends feed for the token holder', async () => {
    const users = new InMemoryUserRepository();
    await users.save(
      User.register({
        id: UserId.of(VIEWER),
        email: Email.of('viewer@example.com'),
        username: Username.of('viewer'),
        displayName: 'Viewer',
      }),
    );
    // The friend is a real reader: the feed reads their privacy settings (#287).
    await users.save(
      User.register({
        id: UserId.of(FRIEND),
        email: Email.of('friend@example.com'),
        username: Username.of('friend'),
        displayName: 'Friend',
      }),
    );
    const friends = new InMemoryFriendRepository();
    friends.befriend(UserId.of(VIEWER), UserId.of(FRIEND));
    const query = new FakeActivityQuery();
    query.rows = [row(FRIEND, 1)];
    const app = createApp({
      authProvider: new FakeAuthProvider(),
      userRepository: users,
      friendRepository: friends,
      activityQuery: query,
    });

    await withApp(app, async (url) => {
      const res = await fetch(`${url}/me/activity?limit=5`, { headers: authHeader(VIEWER) });
      assert.equal(res.status, 200);
      const body = (await res.json()) as { events: { rating: number }[]; nextCursor: null };
      assert.equal(body.events[0]?.rating, 4);
      assert.equal(body.nextCursor, null);

      const bad = await fetch(`${url}/me/activity?cursor=bad`, { headers: authHeader(VIEWER) });
      assert.equal(bad.status, 400);
      const anonymous = await fetch(`${url}/me/activity`);
      assert.equal(anonymous.status, 401);
    });
  });
});
