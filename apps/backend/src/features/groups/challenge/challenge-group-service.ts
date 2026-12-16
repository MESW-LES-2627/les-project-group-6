import type { Clock } from '../../../utils/clock.js';
import { NotFoundError } from '../../../utils/errors.js';
import type { IUserRepository } from '../../user/user-repository.js';
import { UserId } from '../../user/user.js';
import { GroupId, GroupName, GroupPrivacy } from '../group/group.js';
import {
  ChallengeGroup,
  ChallengePeriod,
  MetricGoal,
  WinMetric,
  type ChallengeStatus,
} from './challenge-group.js';
import type { IChallengeGroupRepository } from './challenge-group-repository.js';
import { publishGroupEvent, type GroupEventListener } from '../group/group-events.js';

export interface CreateChallengeGroupCommand {
  userId: unknown;
  name: unknown;
  description?: unknown;
  startDate: unknown;
  durationDays: unknown;
  winMetric: unknown;
  metricGoal?: unknown;
  /** `public` or `invite-only`; omitted means invite-only. */
  privacy?: unknown;
}

/** A group with its status at the moment it was read. */
export interface ChallengeGroupView {
  group: ChallengeGroup;
  status: ChallengeStatus;
}

// Application service: one method per use case on challenge groups.
export class ChallengeGroupService {
  constructor(
    private readonly groups: IChallengeGroupRepository,
    private readonly users: IUserRepository,
    private readonly now: Clock = () => new Date(),
    /** Who reacts once a group is created (the chat announces it). */
    private readonly listeners: readonly GroupEventListener[] = [],
  ) {}

  /** The reader creates a challenge group and becomes its admin and first member. */
  async create(command: CreateChallengeGroupCommand): Promise<ChallengeGroupView> {
    const adminId = UserId.of(command.userId);
    const admin = await this.users.findById(adminId);
    if (!admin) throw new NotFoundError('User');

    const group = ChallengeGroup.create(
      {
        adminId,
        name: GroupName.of(command.name),
        description: typeof command.description === 'string' ? command.description : null,
        period: ChallengePeriod.lasting(command.startDate, command.durationDays),
        winMetric: WinMetric.of(command.winMetric),
        metricGoal:
          command.metricGoal === undefined ? MetricGoal.none() : MetricGoal.of(command.metricGoal),
        privacy:
          command.privacy === undefined
            ? GroupPrivacy.inviteOnly()
            : GroupPrivacy.of(command.privacy),
      },
      this.now(),
    );

    await this.groups.add(group);
    await publishGroupEvent(this.listeners, {
      kind: 'challenge-created',
      groupId: group.id,
      by: adminId,
      at: group.createdAt,
    });
    return this.view(group);
  }

  /** Members see the group; a public group is visible to any signed-in reader. */
  async get(id: unknown, readerId: unknown): Promise<ChallengeGroupView> {
    const group = await this.groups.findById(GroupId.of(id));
    if (!group || (!group.isMember(UserId.of(readerId)) && !group.privacy.isPublic)) {
      throw new NotFoundError('Challenge group');
    }
    return this.view(group);
  }

  async forMember(userId: unknown): Promise<ChallengeGroupView[]> {
    const groups = await this.groups.findByMember(UserId.of(userId));
    return groups.map((group) => this.view(group));
  }

  private view(group: ChallengeGroup): ChallengeGroupView {
    return { group, status: group.statusAt(this.now()) };
  }
}
