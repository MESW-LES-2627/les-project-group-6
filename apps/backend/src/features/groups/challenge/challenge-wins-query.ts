import type { Clock } from '../../../utils/clock.js';
import type { ChallengeWins } from '../../statistics/recap/recap-ports.js';
import type { UserId } from '../../user/user.js';
import type { IChallengeGroupRepository } from './challenge-group-repository.js';
import { isWinner, type StandingsQuery } from './standings-query.js';

/**
 * The challenges a reader won (F-RET-01, #124): the finished challenges of their groups
 * that ended in a period and in which they hold the top score. Winners are not stored, so
 * the standings are read again with the same rule as the leaderboard.
 */
export class ChallengeWinsQuery implements ChallengeWins {
  constructor(
    private readonly groups: Pick<IChallengeGroupRepository, 'findByMember'>,
    private readonly standings: Pick<StandingsQuery, 'forGroup'>,
    private readonly now: Clock = () => new Date(),
  ) {}

  async countWon(userId: UserId, firstDay: string, lastDay: string): Promise<number> {
    const now = this.now();
    const ended = (await this.groups.findByMember(userId)).filter(({ challenge }) => {
      const { period } = challenge;
      return (
        period.statusAt(now) === 'completed' &&
        period.endDate >= firstDay &&
        period.endDate <= lastDay
      );
    });
    const won = await Promise.all(
      ended.map(async (group) => isWinner(await this.standings.forGroup(group), userId.value)),
    );
    return won.filter(Boolean).length;
  }
}
