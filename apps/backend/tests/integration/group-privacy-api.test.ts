// @req F-GRP-01
import { after, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleChallengeGroupRepository } from '../../src/features/groups/challenge/challenge-group-repository.js';
import { StandingsQuery } from '../../src/features/groups/challenge/standings-query.js';
import { Friendship, FriendshipId } from '../../src/features/social/friend/friend.js';
import { DrizzleFriendRepository } from '../../src/features/social/friend/friend-repository.js';
import { DrizzleGroupInviteRepository } from '../../src/features/groups/invite/group-invite-repository.js';
import { DrizzleGroupRosterRepository } from '../../src/features/groups/group/group-roster-repository.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const ADMIN = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a31';
const MAYA = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a32';
const TABLES = ['users', 'groups', 'friendships'];

describe('Group privacy API', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const users = new DrizzleUserRepository(db);
  const friends = new DrizzleFriendRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    userRepository: users,
    challengeGroupRepository: new DrizzleChallengeGroupRepository(db),
    standingsQuery: new StandingsQuery(db),
    groupRosterRepository: new DrizzleGroupRosterRepository(db),
    friendRepository: friends,
    groupInviteRepository: new DrizzleGroupInviteRepository(db),
  });
  const server = app.listen(0);
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const request = (userId: string, method: string, path: string, body?: object) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...authHeader(userId), 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });

  const createGroup = (privacy?: 'public' | 'invite-only') =>
    request(ADMIN, 'POST', '/groups/challenges', {
      name: 'Summer Challenge',
      startDate: '2026-11-01',
      durationDays: 30,
      winMetric: 'pages',
      privacy,
    });

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    for (const [id, name] of [
      [ADMIN, 'ana'],
      [MAYA, 'maya'],
    ] as const) {
      await users.save(
        User.register({
          id: UserId.of(id),
          email: Email.of(`${name}@example.com`),
          username: Username.of(name),
          displayName: name,
        }),
      );
    }
    await friends.save(
      Friendship.reconstitute({
        id: FriendshipId.generate(),
        requesterId: UserId.of(ADMIN),
        addresseeId: UserId.of(MAYA),
        status: 'accepted',
        createdAt: new Date(),
        respondedAt: new Date(),
      }),
    );
  });

  after(async () => {
    server.close();
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('a public group is visible to any reader and anyone can join it', async () => {
    const created = await createGroup('public');
    assert.equal(created.status, 201);
    const group = (await created.json()) as { id: string; privacy: string };
    assert.equal(group.privacy, 'public');

    const before = await request(MAYA, 'GET', `/groups/challenges/${group.id}`);
    assert.equal(before.status, 200);
    assert.equal(((await before.json()) as { privacy: string }).privacy, 'public');

    assert.equal((await request(MAYA, 'POST', `/groups/${group.id}/join`)).status, 204);

    const after = (await (await request(MAYA, 'GET', `/groups/challenges/${group.id}`)).json()) as {
      members: { userId: string }[];
    };
    assert.ok(after.members.some((m) => m.userId === MAYA));
  });

  test('an invite-only group stays hidden and refuses to be joined', async () => {
    const created = await createGroup();
    const group = (await created.json()) as { id: string; privacy: string };
    assert.equal(group.privacy, 'invite-only');

    assert.equal((await request(MAYA, 'GET', `/groups/challenges/${group.id}`)).status, 404);
    assert.equal((await request(MAYA, 'POST', `/groups/${group.id}/join`)).status, 403);
  });

  test('an invalid privacy is rejected', async () => {
    const res = await request(ADMIN, 'POST', '/groups/challenges', {
      name: 'Summer Challenge',
      startDate: '2026-11-01',
      durationDays: 30,
      winMetric: 'pages',
      privacy: 'private',
    });
    assert.equal(res.status, 400);
  });

  test('groups created before the option existed are invite-only', async () => {
    const row = await pool.query<{ privacy: string }>(
      `INSERT INTO groups (name, description, kind, admin_id)
       VALUES ('Classics', '', 'challenge', $1) RETURNING privacy`,
      [ADMIN],
    );
    assert.equal(row.rows[0]!.privacy, 'invite-only');
  });

  test('the admin still invites a friend to a public group', async () => {
    const created = await createGroup('public');
    const group = (await created.json()) as { id: string };

    const invited = await request(ADMIN, 'POST', `/groups/${group.id}/invites`, {
      inviteeId: MAYA,
    });
    assert.equal(invited.status, 201);

    const pending = (await (await request(MAYA, 'GET', '/me/group-invites')).json()) as {
      groupId: string;
    }[];
    assert.deepStrictEqual(
      pending.map((i) => i.groupId),
      [group.id],
    );
  });
});
