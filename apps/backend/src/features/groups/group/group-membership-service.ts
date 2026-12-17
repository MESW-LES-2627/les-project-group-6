import type { Clock } from '../../../utils/clock.js';
import { ForbiddenError, NotFoundError } from '../../../utils/errors.js';
import { UserId } from '../../user/user.js';
import { GroupId, type MemberJoinedListener } from './group.js';
import type { IGroupRosterRepository } from './group-roster-repository.js';

// Application service: membership changes that work on any group category.
export class GroupMembershipService {
  constructor(
    private readonly rosters: IGroupRosterRepository,
    private readonly listeners: MemberJoinedListener[] = [],
    private readonly now: Clock = () => new Date(),
    private readonly onMemberLeft?: (userId: UserId, groupId: GroupId) => void,
  ) {}

  /**
   * A reader joins a public group. Invite-only groups refuse them (403), as if the
   * group had to be shared by its admin; joining twice is a no-op.
   */
  async join(groupId: unknown, userId: unknown): Promise<void> {
    const group = await this.rosters.findById(GroupId.of(groupId));
    if (!group) throw new NotFoundError('Group');
    const reader = UserId.of(userId);
    if (group.isMember(reader)) return;
    if (!group.isPublic) throw new ForbiddenError('Only invited readers can join this group');

    const at = this.now();
    await this.rosters.addMember(group.groupId, { userId: reader, role: 'member', joinedAt: at });
    const event = { groupId: group.groupId, userId: reader, at };
    for (const listener of this.listeners) await listener.memberJoined(event);
  }

  /**
   * The reader leaves the group. A non-member gets 404, as if the group did not exist.
   * They can be invited again later, since the membership row is gone.
   */
  async leave(groupId: unknown, userId: unknown): Promise<void> {
    const group = await this.rosters.findById(GroupId.of(groupId));
    const reader = UserId.of(userId);
    if (!group || !group.isMember(reader)) throw new NotFoundError('Group');
    group.requireCanLeave(reader);
    await this.rosters.removeMember(group.groupId, reader);
    this.onMemberLeft?.(reader, group.groupId);
  }
}
