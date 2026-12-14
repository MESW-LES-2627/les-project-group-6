// @req F-NOT-01
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import { Server as SocketServer } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleChallengeGroupRepository } from '../../src/features/groups/challenge/challenge-group-repository.js';
import { StandingsQuery } from '../../src/features/groups/challenge/standings-query.js';
import { DrizzleChatMessageRepository } from '../../src/features/groups/chat/chat-message-repository.js';
import {
  readersInChat,
  registerChatSocket,
  SocketIoChatNotifier,
} from '../../src/features/groups/chat/chat-socket.js';
import { DrizzleGroupMembership } from '../../src/features/groups/chat/group-membership-query.js';
import { DrizzleGroupRosterRepository } from '../../src/features/groups/group/group-roster-repository.js';
import { DrizzleGroupInviteRepository } from '../../src/features/groups/invite/group-invite-repository.js';
import { DrizzleFriendRepository } from '../../src/features/social/friend/friend-repository.js';
import { Friendship } from '../../src/features/social/friend/friend.js';
import { NotificationRepository } from '../../src/features/social/notifications/notification-repository.js';
import { NotificationService } from '../../src/features/social/notifications/notification-service.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider, tokenFor } from '../helpers/auth.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const ANA = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a31';
const BEN = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a32';
const CY = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33';
const OUTSIDER = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a34';
const INBOX = '/me/notifications';
const TABLES = ['users', 'groups', 'notifications'];

describe('Notification inbox', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const users = new DrizzleUserRepository(db);
  const io = new SocketServer();
  const authProvider = new FakeAuthProvider();
  const notifications = new NotificationService((groupId) => readersInChat(io, groupId));
  const friends = new DrizzleFriendRepository(db, notifications);
  const inbox = new NotificationRepository(db);
  const app = createApp({
    authProvider,
    userRepository: users,
    notificationRepository: inbox,
    friendRepository: friends,
    groupInviteRepository: new DrizzleGroupInviteRepository(db, notifications),
    groupRosterRepository: new DrizzleGroupRosterRepository(db),
    challengeGroupRepository: new DrizzleChallengeGroupRepository(db),
    standingsQuery: new StandingsQuery(db),
    chatMessageRepository: new DrizzleChatMessageRepository(db, notifications),
    groupMembership: new DrizzleGroupMembership(db),
    chatNotifier: new SocketIoChatNotifier(io),
    onChatService: (chat) => registerChatSocket(io, authProvider, (g, u) => chat.canListen(g, u)),
  });
  const server = app.listen(0);
  io.attach(server);
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const sockets: Socket[] = [];

  function request(user: string, method: string, path: string, body?: object) {
    return fetch(baseUrl + path, {
      method,
      headers: { ...authHeader(user), 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
  }

  async function json<T>(response: Response, status = 200): Promise<T> {
    const body = (await response.json()) as T;
    assert.equal(response.status, status, JSON.stringify(body));
    return body;
  }

  const list = async (user: string, suffix = '') =>
    json<Awaited<ReturnType<NotificationRepository['list']>>>(
      await request(user, 'GET', INBOX + suffix),
    );
  const count = async (user: string) =>
    (await json<{ count: number }>(await request(user, 'GET', `${INBOX}/unread-count`))).count;

  async function createChallenge(name: string, privacy: 'public' | 'invite-only' = 'invite-only') {
    const response = await request(ANA, 'POST', '/groups/challenges', {
      name,
      privacy,
      startDate: '2026-11-01',
      durationDays: 30,
      winMetric: 'minutes',
    });
    return (await json<{ id: string }>(response, 201)).id;
  }

  async function listen(user: string, group: string) {
    const socket = connect(baseUrl, {
      auth: { token: tokenFor(user) },
      transports: ['websocket'],
      reconnection: false,
    });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    assert.deepEqual(await socket.timeout(1000).emitWithAck('group:join', group), { ok: true });
    return socket;
  }

  async function disconnect(socket: Socket) {
    const serverSocket = io.sockets.sockets.get(socket.id!);
    const closed = serverSocket && once(serverSocket, 'disconnect');
    socket.disconnect();
    await closed;
  }

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    for (const [id, name] of [
      [ANA, 'ana'],
      [BEN, 'ben'],
      [CY, 'cyrus'],
      [OUTSIDER, 'outsider'],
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
  });

  afterEach(async () => {
    await Promise.all(sockets.splice(0).map(disconnect));
  });

  after(async () => {
    await io.close();
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('friend requests notify only the recipient and concurrent duplicates count once', async () => {
    const responses = await Promise.all([
      request(ANA, 'POST', '/friend-requests', { targetUserId: BEN }),
      request(ANA, 'POST', '/friend-requests', { targetUserId: BEN }),
    ]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 201]);
    const [first, second] = await Promise.all(
      responses.map((response) => response.json() as Promise<{ id: string }>),
    );
    assert.equal(first!.id, second!.id);
    const { items } = await list(BEN);
    assert.equal(items.length, 1);
    assert.equal(items[0]!.kind, 'friend-request');
    assert.equal(items[0]!.sourceId, first!.id);
    assert.equal(items[0]!.actorName, 'ana');
    assert.equal(await count(BEN), 1);
    assert.equal(await count(ANA), 0);
    assert.equal(await count(OUTSIDER), 0);
  });

  test('marking the same item read twice preserves its timestamp and is recipient-scoped', async () => {
    assert.equal((await fetch(baseUrl + INBOX)).status, 401);
    await json(await request(ANA, 'POST', '/friend-requests', { targetUserId: BEN }), 201);
    const item = (await list(BEN)).items[0]!;
    const mark = `${INBOX}/${item.id}/read`;
    assert.deepEqual((await list(OUTSIDER, `?recipient=${BEN}`)).items, []);
    assert.equal((await request(OUTSIDER, 'PATCH', mark)).status, 404);
    assert.equal((await request(OUTSIDER, 'GET', INBOX + `?before=${item.id}`)).status, 404);
    const first = await json<{ readAt: string }>(await request(BEN, 'PATCH', mark));
    assert.ok(first.readAt);
    assert.deepEqual(await json(await request(BEN, 'PATCH', mark)), first);
    assert.equal(await count(BEN), 0);
    assert.equal((await list(BEN)).items[0]!.readAt, first.readAt);
  });

  test('an invite-only group notification points to the exact pending invite', async () => {
    const friendship = Friendship.request(UserId.of(ANA), UserId.of(BEN), new Date());
    friendship.accept(UserId.of(BEN), new Date());
    await friends.save(friendship);
    const groupId = await createChallenge('Summer challenge');
    assert.equal((await request(BEN, 'GET', `/groups/challenges/${groupId}`)).status, 404);
    const path = `/groups/${groupId}/invites`;
    const { id } = await json<{ id: string }>(
      await request(ANA, 'POST', path, { inviteeId: BEN }),
      201,
    );
    assert.equal((await request(ANA, 'POST', path, { inviteeId: BEN })).status, 409);

    const { items } = await list(BEN);
    assert.equal(items.length, 1);
    assert.equal(items[0]!.kind, 'group-invite');
    assert.equal(items[0]!.sourceId, id);
    assert.equal(items[0]!.groupName, 'Summer challenge');
    assert.equal(await count(BEN), 1);
    const pending = await json<{ id: string }[]>(await request(BEN, 'GET', '/me/group-invites'));
    assert.deepEqual(
      pending.map((invite) => invite.id),
      [id],
    );
    await json(await request(BEN, 'POST', `/group-invites/${id}/accept`));
    assert.deepEqual(await json(await request(BEN, 'GET', '/me/group-invites')), []);
    assert.equal(await count(BEN), 1, 'joining announces a system message without an inbox entry');
  });

  test('new chat sends skip readers in that chat until the last tab disconnects', async () => {
    const group = await createChallenge('Summer challenge', 'public');
    const other = await createChallenge('Winter challenge', 'public');
    for (const [user, target] of [
      [BEN, group],
      [CY, group],
      [CY, other],
    ] as const) {
      assert.equal((await request(user, 'POST', `/groups/${target}/join`)).status, 204);
    }
    assert.equal(await count(ANA), 0, 'join system messages do not notify');
    const firstTab = await listen(BEN, group.toUpperCase());
    const secondTab = await listen(BEN, group);
    await listen(CY, other);

    const path = `/groups/${group}/messages`;
    const payload = { clientId: randomUUID(), body: 'Hello group' };
    const message = await json<{ id: string }>(await request(ANA, 'POST', path, payload), 201);
    assert.equal(await count(BEN), 0);
    assert.equal(await count(CY), 1, 'opening a different chat does not stop delivery');
    assert.equal(await count(ANA), 0);
    assert.equal(await count(OUTSIDER), 0);
    const [event] = (await list(CY)).items;
    assert.equal(event!.kind, 'chat-message');
    assert.equal(event!.groupId, group);
    assert.equal(event!.sourceId, message.id);
    assert.ok(
      !JSON.stringify(event).includes(payload.body),
      'the inbox omits private message content',
    );

    await disconnect(firstTab);
    await json(await request(ANA, 'POST', path, { ...payload, clientId: randomUUID() }), 201);
    assert.equal(await count(BEN), 0);
    await disconnect(secondTab);
    await json(await request(ANA, 'POST', path, payload));
    await json(await request(ANA, 'PATCH', `${path}/${message.id}`, { body: 'Edited' }));
    assert.equal(await count(CY), 2);
    assert.equal(await count(BEN), 0, 'edits and retries cannot deliver an earlier message');
    await json(await request(ANA, 'POST', path, { ...payload, clientId: randomUUID() }), 201);
    assert.equal(await count(BEN), 1);
    assert.equal(await count(CY), 3);

    await listen(BEN, group);
    await listen(BEN, group);
    assert.ok((await readersInChat(io, group)).has(BEN));
    assert.equal((await request(BEN, 'DELETE', `/groups/${group}/members/me`)).status, 204);
    assert.ok(!(await readersInChat(io, group)).has(BEN), 'leaving the group removes all its tabs');
    await json(await request(ANA, 'POST', path, { ...payload, clientId: randomUUID() }), 201);
    assert.equal(await count(BEN), 1, 'former members receive no new notifications');
  });

  test('the inbox pages through older items with a recipient-scoped cursor', async () => {
    const createdAt = new Date().toISOString();
    const events = Array.from({ length: 31 }, () => ({
      recipientId: BEN,
      actorId: ANA,
      kind: 'friend-request' as const,
      sourceId: randomUUID(),
      createdAt,
    }));
    await inbox.add(...events, events[0]!);
    const first = await list(BEN);
    assert.equal(first.items.length, 30);
    assert.ok(first.nextCursor);
    const last = await list(BEN, `?before=${first.nextCursor}`);
    assert.equal(last.items.length, 1);
    assert.equal(last.nextCursor, null);
    assert.ok(!first.items.some(({ id }) => id === last.items[0]!.id));
    assert.equal(await count(BEN), 31);
  });
});
