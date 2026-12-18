// @req F-GRP-01
import { after, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { Book } from '../../src/features/book/book.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { BookClub } from '../../src/features/groups/book-club/book-club.js';
import { DrizzleBookClubRepository } from '../../src/features/groups/book-club/book-club-repository.js';
import { DrizzleChallengeGroupRepository } from '../../src/features/groups/challenge/challenge-group-repository.js';
import { GroupName, GroupPrivacy } from '../../src/features/groups/group/group.js';
import { DrizzleGroupRosterRepository } from '../../src/features/groups/group/group-roster-repository.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { drizzleStandingsQuery } from '../helpers/reading-queries.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const ADMIN = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a51';
const READER = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a52';
const TABLES = ['users', 'books', 'groups'];

interface DiscoverableGroup {
  id: string;
  name: string;
  kind: string;
  memberCount: number;
  challenge: {
    startDate: string;
    endDate: string;
    winMetric: string;
    metricGoal: number;
    status: string;
  } | null;
  round: { number: number; startDate: string; deadline: string } | null;
}

function isoDay(offsetDays = 0): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

describe('Public group discovery API', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const users = new DrizzleUserRepository(db);
  const challenges = new DrizzleChallengeGroupRepository(db);
  const clubs = new DrizzleBookClubRepository(db);
  const books = new DrizzleBookRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    userRepository: users,
    bookRepository: books,
    challengeGroupRepository: challenges,
    bookClubRepository: clubs,
    standingsQuery: drizzleStandingsQuery(db),
    groupRosterRepository: new DrizzleGroupRosterRepository(db),
  });
  const server = app.listen(0);
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const request = (userId: string, method: string, path: string, body?: object) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...authHeader(userId), 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });

  const discover = async (query = ''): Promise<DiscoverableGroup[]> => {
    const res = await request(READER, 'GET', `/groups/discover${query}`);
    assert.equal(res.status, 200);
    return (await res.json()) as DiscoverableGroup[];
  };

  const createChallenge = async (
    userId: string,
    values: { name: string; startDate: string; privacy?: 'public' | 'invite-only' },
  ) => {
    const res = await request(userId, 'POST', '/groups/challenges', {
      name: values.name,
      startDate: values.startDate,
      durationDays: 10,
      winMetric: 'minutes',
      privacy: values.privacy,
    });
    assert.equal(res.status, 201);
    return (await res.json()) as { id: string };
  };

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    for (const [id, name] of [
      [ADMIN, 'ana'],
      [READER, 'maya'],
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

  after(async () => {
    server.close();
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('lists public groups the reader is not in, with kind, members and dates', async () => {
    const open = await createChallenge(ADMIN, {
      name: 'Morning Pages',
      startDate: isoDay(-2),
      privacy: 'public',
    });
    await createChallenge(ADMIN, {
      name: 'Invite Only',
      startDate: isoDay(-2),
      privacy: 'invite-only',
    });
    await createChallenge(ADMIN, {
      name: 'Finished Long Ago',
      startDate: isoDay(-40),
      privacy: 'public',
    });
    await createChallenge(READER, {
      name: 'My Own Group',
      startDate: isoDay(-2),
      privacy: 'public',
    });

    const book = Book.create({ title: 'Emma', pageCount: 474 });
    await books.save(book);
    const publicClub = BookClub.create(
      {
        adminId: UserId.of(ADMIN),
        name: GroupName.of('Sunday Classics'),
        bookId: book.id,
        deadline: isoDay(30),
        privacy: GroupPrivacy.public(),
      },
      new Date(),
    );
    await clubs.save(publicClub);

    const found = await discover();

    assert.deepStrictEqual(
      found.map((g) => [g.name, g.kind, g.memberCount]),
      [
        ['Sunday Classics', 'book-club', 1],
        ['Morning Pages', 'challenge', 1],
      ],
    );
    assert.deepStrictEqual(found[0]!.round, {
      number: 1,
      startDate: isoDay(0),
      deadline: isoDay(30),
    });
    assert.strictEqual(found[0]!.challenge, null);
    assert.deepStrictEqual(found[1]!.challenge, {
      startDate: isoDay(-2),
      endDate: isoDay(7),
      winMetric: 'minutes',
      metricGoal: 0,
      status: 'active',
    });
    assert.strictEqual(found[1]!.id, open.id);
    assert.strictEqual(found[1]!.round, null);
  });

  test('joins a public group, hides it from discovery and opens its leaderboard', async () => {
    const open = await createChallenge(ADMIN, {
      name: 'Morning Pages',
      startDate: isoDay(-2),
      privacy: 'public',
    });

    const joined = await request(READER, 'POST', `/groups/${open.id}/join`);
    assert.equal(joined.status, 204);

    assert.deepStrictEqual(await discover(), []);
    const mine = (await (await request(READER, 'GET', '/me/groups')).json()) as {
      id: string;
    }[];
    assert.deepStrictEqual(
      mine.map((g) => g.id),
      [open.id],
    );
    const detail = (await (
      await request(READER, 'GET', `/groups/challenges/${open.id}`)
    ).json()) as { members: { userId: string }[] };
    assert.ok(detail.members.some((m) => m.userId === READER));
  });

  test('searches discoverable groups by name', async () => {
    await createChallenge(ADMIN, {
      name: 'Morning Pages',
      startDate: isoDay(-2),
      privacy: 'public',
    });
    await createChallenge(ADMIN, {
      name: 'Night Reads',
      startDate: isoDay(-2),
      privacy: 'public',
    });

    const found = await discover('?q=%20MORNING%20');

    assert.deepStrictEqual(
      found.map((g) => g.name),
      ['Morning Pages'],
    );
  });

  test('an invite-only group stays hidden and cannot be joined', async () => {
    const hidden = await createChallenge(ADMIN, {
      name: 'Invite Only',
      startDate: isoDay(-2),
      privacy: 'invite-only',
    });

    assert.deepStrictEqual(await discover(), []);
    assert.equal((await request(READER, 'POST', `/groups/${hidden.id}/join`)).status, 403);
  });

  test('keeps group search patterns literal', async () => {
    await createChallenge(ADMIN, {
      name: '100% Reading',
      startDate: isoDay(-2),
      privacy: 'public',
    });
    await createChallenge(ADMIN, {
      name: '1000 Reading',
      startDate: isoDay(-2),
      privacy: 'public',
    });

    const found = await discover('?q=100%25');

    assert.deepStrictEqual(
      found.map((g) => g.name),
      ['100% Reading'],
    );
  });
});
