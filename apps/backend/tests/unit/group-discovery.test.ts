// @req F-GRP-01
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { GroupDiscoveryService } from '../../src/features/groups/group/group-discovery-service.js';
import {
  GroupId,
  GroupName,
  GroupPrivacy,
  type Membership,
} from '../../src/features/groups/group/group.js';
import {
  ChallengeGroup,
  ChallengePeriod,
  MetricGoal,
  WinMetric,
} from '../../src/features/groups/challenge/challenge-group.js';
import {
  BookClub,
  Round,
  RoundId,
  RoundPeriod,
} from '../../src/features/groups/book-club/book-club.js';
import { BookId } from '../../src/features/book/book.js';
import { UserId } from '../../src/features/user/user.js';
import {
  InMemoryBookClubRepository,
  InMemoryChallengeGroupRepository,
} from '../helpers/in-memory-repositories.js';

const ADMIN = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a41');
const READER = UserId.of('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a42');
const OTHER = UserId.of('c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a43');
const NOW = new Date('2026-11-15T12:00:00Z');

function membership(
  userId: UserId,
  adminId: UserId,
  at = new Date('2026-11-01T10:00:00Z'),
): Membership {
  return { userId, role: userId.equals(adminId) ? 'admin' : 'member', joinedAt: at };
}

function challenge(options: {
  name: string;
  privacy: GroupPrivacy;
  startDate?: string;
  endDate?: string;
  createdAt?: Date;
  members?: UserId[];
}): ChallengeGroup {
  const members = options.members ?? [ADMIN, OTHER];
  const adminId = members[0]!;
  return ChallengeGroup.reconstitute({
    id: GroupId.generate(),
    name: GroupName.of(options.name),
    description: '',
    adminId,
    members: members.map((userId) => membership(userId, adminId, options.createdAt)),
    challenge: {
      period: ChallengePeriod.of(
        options.startDate ?? '2026-11-01',
        options.endDate ?? '2026-11-30',
      ),
      winMetric: WinMetric.of('minutes'),
      metricGoal: MetricGoal.none(),
    },
    privacy: options.privacy,
    createdAt: options.createdAt ?? new Date('2026-11-01T10:00:00Z'),
  });
}

function club(options: {
  name: string;
  privacy: GroupPrivacy;
  startDate?: string;
  deadline?: string;
  number?: number;
  createdAt?: Date;
  members?: UserId[];
}): BookClub {
  const members = options.members ?? [ADMIN, OTHER];
  const adminId = members[0]!;
  const createdAt = options.createdAt ?? new Date('2026-11-01T10:00:00Z');
  return BookClub.reconstitute({
    id: GroupId.generate(),
    name: GroupName.of(options.name),
    description: '',
    adminId,
    members: members.map((userId) => membership(userId, adminId, createdAt)),
    rounds: [
      Round.reconstitute({
        id: RoundId.generate(),
        number: options.number ?? 1,
        bookId: BookId.generate(),
        period: RoundPeriod.of(options.startDate ?? '2026-11-10', options.deadline ?? '2026-12-10'),
        createdAt,
      }),
    ],
    privacy: options.privacy,
    createdAt,
  });
}

describe('GroupDiscoveryService', () => {
  let challenges: InMemoryChallengeGroupRepository;
  let clubs: InMemoryBookClubRepository;
  let service: GroupDiscoveryService;

  beforeEach(() => {
    challenges = new InMemoryChallengeGroupRepository();
    clubs = new InMemoryBookClubRepository();
    service = new GroupDiscoveryService(challenges, clubs, () => NOW);
  });

  test('lists public groups the reader is not in, with kind, member count and dates', async () => {
    const openChallenge = challenge({
      name: 'Morning Pages',
      privacy: GroupPrivacy.public(),
      members: [ADMIN, OTHER],
      createdAt: new Date('2026-11-02T10:00:00Z'),
    });
    const openClub = club({
      name: 'Sunday Classics',
      privacy: GroupPrivacy.public(),
      members: [ADMIN, OTHER, UserId.of('d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44')],
      number: 2,
      createdAt: new Date('2026-11-03T10:00:00Z'),
    });
    await challenges.add(openChallenge);
    await clubs.save(openClub);

    const found = await service.discover(READER.value);

    assert.deepStrictEqual(
      found.map((g) => [g.name, g.kind, g.memberCount]),
      [
        ['Sunday Classics', 'book-club', 3],
        ['Morning Pages', 'challenge', 2],
      ],
    );
    const fromClub = found[0]!;
    assert.deepStrictEqual(fromClub.round, {
      number: 2,
      startDate: '2026-11-10',
      deadline: '2026-12-10',
    });
    assert.strictEqual(fromClub.challenge, null);
    const fromChallenge = found[1]!;
    assert.deepStrictEqual(fromChallenge.challenge, {
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      winMetric: 'minutes',
      metricGoal: 0,
      status: 'active',
    });
    assert.strictEqual(fromChallenge.round, null);
  });

  test('hides invite-only groups and public groups the reader already belongs to', async () => {
    await challenges.add(challenge({ name: 'Private Club', privacy: GroupPrivacy.inviteOnly() }));
    await challenges.add(
      challenge({
        name: 'My Public Group',
        privacy: GroupPrivacy.public(),
        members: [READER, ADMIN],
      }),
    );
    await clubs.save(club({ name: 'Hidden Book Club', privacy: GroupPrivacy.inviteOnly() }));

    assert.deepStrictEqual(await service.discover(READER.value), []);
  });

  test('leaves out completed public challenges but keeps scheduled and active ones', async () => {
    await challenges.add(
      challenge({
        name: 'Done Already',
        privacy: GroupPrivacy.public(),
        startDate: '2026-10-01',
        endDate: '2026-11-10',
      }),
    );
    await challenges.add(challenge({ name: 'Still Running', privacy: GroupPrivacy.public() }));
    await challenges.add(
      challenge({
        name: 'Starts Next Month',
        privacy: GroupPrivacy.public(),
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      }),
    );

    const found = await service.discover(READER.value);

    assert.deepStrictEqual(
      found.map((g) => [g.name, g.challenge?.status]),
      [
        ['Starts Next Month', 'scheduled'],
        ['Still Running', 'active'],
      ],
    );
  });

  test('searches group names ignoring case and surrounding spaces', async () => {
    await challenges.add(challenge({ name: 'Morning Pages', privacy: GroupPrivacy.public() }));
    await challenges.add(challenge({ name: 'Night Reads', privacy: GroupPrivacy.public() }));
    await clubs.save(club({ name: 'Morning Classics', privacy: GroupPrivacy.public() }));

    const found = await service.discover(READER.value, '  MORNING ');

    assert.deepStrictEqual(found.map((g) => g.name).sort(), ['Morning Classics', 'Morning Pages']);
  });

  test('a blank search returns every discoverable group', async () => {
    await challenges.add(challenge({ name: 'Morning Pages', privacy: GroupPrivacy.public() }));
    await clubs.save(club({ name: 'Sunday Classics', privacy: GroupPrivacy.public() }));

    assert.strictEqual((await service.discover(READER.value, '   ')).length, 2);
    assert.strictEqual((await service.discover(READER.value)).length, 2);
  });
});
