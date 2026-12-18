// @req F-RET-01 F-GRP-04
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ChallengeGroup,
  ChallengePeriod,
  WinMetric,
} from '../../src/features/groups/challenge/challenge-group.js';
import { ChallengeResultsQuery } from '../../src/features/groups/challenge/challenge-results-query.js';
import {
  isWinner,
  type StandingView,
} from '../../src/features/groups/challenge/standings-query.js';
import { GroupName } from '../../src/features/groups/group/group.js';
import { UserId } from '../../src/features/user/user.js';
import { InMemoryChallengeGroupRepository } from '../helpers/in-memory-repositories.js';

const ANA = 'a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const BEN = 'b2eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';

const standing = (userId: string, score: number) => ({ userId, score });

describe('isWinner', () => {
  test('the top score wins, and a tie at the top counts for everyone in it', () => {
    assert.equal(isWinner([standing(ANA, 50), standing(BEN, 20)], ANA), true);
    assert.equal(isWinner([standing(ANA, 50), standing(BEN, 20)], BEN), false);
    assert.equal(isWinner([standing(ANA, 50), standing(BEN, 50)], BEN), true);
  });

  test('nobody wins a challenge in which nothing counted', () => {
    assert.equal(isWinner([standing(ANA, 0), standing(BEN, 0)], ANA), false);
    assert.equal(isWinner([], ANA), false);
  });
});

describe('ChallengeResultsQuery', () => {
  const challenge = (name: string, start: string, days: number): ChallengeGroup =>
    ChallengeGroup.create(
      {
        adminId: UserId.of(ANA),
        name: GroupName.of(name),
        period: ChallengePeriod.lasting(start, days),
        winMetric: WinMetric.of('minutes'),
      },
      new Date('2026-10-01T00:00:00Z'),
    );

  test('counts the finished challenges that ended in the period, and those the reader won', async () => {
    const groups = new InMemoryChallengeGroupRepository();
    const wonInNovember = challenge('Won in November', '2026-11-01', 10);
    const lostInNovember = challenge('Lost in November', '2026-11-05', 10);
    const wonInOctober = challenge('Won in October', '2026-10-01', 10);
    const endsInDecember = challenge('Ends in December', '2026-11-25', 10);
    for (const group of [wonInNovember, lostInNovember, wonInOctober, endsInDecember]) {
      await groups.add(group);
    }
    const scores = new Map<string, StandingView[]>([
      [wonInNovember.id.value, [view(ANA, 90), view(BEN, 30)]],
      [lostInNovember.id.value, [view(BEN, 90), view(ANA, 30)]],
      [wonInOctober.id.value, [view(ANA, 90)]],
      [endsInDecember.id.value, [view(ANA, 90)]],
    ]);
    const results = new ChallengeResultsQuery(
      groups,
      { forGroup: async (group) => scores.get(group.id.value) ?? [] },
      () => new Date('2026-12-15T12:00:00Z'),
    );

    assert.deepEqual(await results.tally(UserId.of(ANA), '2026-11-01', '2026-11-30'), {
      joined: 2,
      won: 1,
    });
    assert.deepEqual(
      await results.tally(UserId.of(BEN), '2026-11-01', '2026-11-30'),
      { joined: 0, won: 0 },
      'Ben is in no group',
    );
    assert.deepEqual(await results.tally(UserId.of(ANA), '2026-10-01', '2026-10-31'), {
      joined: 1,
      won: 1,
    });
  });

  test('a challenge still running is not counted yet', async () => {
    const groups = new InMemoryChallengeGroupRepository();
    const running = challenge('Running', '2026-12-01', 30);
    await groups.add(running);
    const results = new ChallengeResultsQuery(
      groups,
      { forGroup: async () => [view(ANA, 90)] },
      () => new Date('2026-12-15T12:00:00Z'),
    );

    assert.deepEqual(await results.tally(UserId.of(ANA), '2026-12-01', '2026-12-31'), {
      joined: 0,
      won: 0,
    });
  });
});

function view(userId: string, score: number): StandingView {
  return {
    userId,
    displayName: userId,
    username: userId,
    photoUrl: null,
    role: 'member',
    score,
    books: [],
  };
}
