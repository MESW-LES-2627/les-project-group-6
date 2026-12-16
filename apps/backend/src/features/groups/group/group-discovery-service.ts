import type { Clock } from '../../../utils/clock.js';
import { UserId } from '../../user/user.js';
import type { IChallengeGroupRepository } from '../challenge/challenge-group-repository.js';
import type { ChallengeStatus, WinMetricType } from '../challenge/challenge-group.js';
import type { IBookClubRepository } from '../book-club/book-club-repository.js';
import type { GroupKind } from './group.js';

export interface DiscoverableChallengeView {
  startDate: string;
  endDate: string;
  winMetric: WinMetricType;
  metricGoal: number;
  status: ChallengeStatus;
}

export interface DiscoverableRoundView {
  number: number;
  startDate: string;
  deadline: string;
}

/** A public group the reader can join, with the details the groups page shows. */
export interface DiscoverableGroupView {
  id: string;
  name: string;
  description: string;
  kind: GroupKind;
  coverUrl: string | null;
  memberCount: number;
  createdAt: string;
  challenge: DiscoverableChallengeView | null;
  round: DiscoverableRoundView | null;
}

// Application service: public groups a reader is not in yet. Invite-only groups never
// show up, and a completed public challenge leaves the list.
export class GroupDiscoveryService {
  constructor(
    private readonly challenges: IChallengeGroupRepository,
    private readonly clubs: IBookClubRepository,
    private readonly now: Clock = () => new Date(),
  ) {}

  async discover(readerId: unknown, search: unknown = ''): Promise<DiscoverableGroupView[]> {
    const reader = UserId.of(readerId);
    const term = typeof search === 'string' ? search.trim() : '';
    const [challenges, clubs] = await Promise.all([
      this.challenges.findDiscoverable(reader, term),
      this.clubs.findDiscoverable(reader, term),
    ]);
    const now = this.now();

    const challengeViews = challenges
      .map((group): DiscoverableGroupView => ({
        id: group.id.value,
        name: group.name.value,
        description: group.description,
        kind: 'challenge',
        coverUrl: group.coverUrl,
        memberCount: group.members.length,
        createdAt: group.createdAt.toISOString(),
        challenge: {
          startDate: group.challenge.period.startDate,
          endDate: group.challenge.period.endDate,
          winMetric: group.challenge.winMetric.value,
          metricGoal: group.challenge.metricGoal.value,
          status: group.statusAt(now),
        },
        round: null,
      }))
      .filter((view) => view.challenge!.status !== 'completed');

    const clubViews = clubs.map((club): DiscoverableGroupView => ({
      id: club.id.value,
      name: club.name.value,
      description: club.description,
      kind: 'book-club',
      coverUrl: club.coverUrl,
      memberCount: club.members.length,
      createdAt: club.createdAt.toISOString(),
      challenge: null,
      round: {
        number: club.currentRound.number,
        startDate: club.currentRound.period.startDate,
        deadline: club.currentRound.period.deadline,
      },
    }));

    return [...challengeViews, ...clubViews].sort(
      (a, b) => b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name),
    );
  }
}
