import { and, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { groups, member } from '../../../database/schema.js';
import { UserId } from '../../user/user.js';
import {
  GroupId,
  GroupPrivacy,
  GroupRoster,
  groupKindOf,
  memberRoleOf,
  type Membership,
} from './group.js';

export interface IGroupRosterRepository {
  findById(id: GroupId): Promise<GroupRoster | null>;
  addMember(groupId: GroupId, membership: Membership): Promise<void>;
  /** Removes the membership; the reader's sessions are theirs and stay. */
  removeMember(groupId: GroupId, userId: UserId): Promise<void>;
  /** The cover image URL (#217); null goes back to the default cover. */
  setCover(groupId: GroupId, coverUrl: string | null): Promise<void>;
}

export class DrizzleGroupRosterRepository implements IGroupRosterRepository {
  constructor(private readonly db: NodePgDatabase) {}

  async findById(id: GroupId): Promise<GroupRoster | null> {
    const [rows, members] = await Promise.all([
      this.db
        .select({
          name: groups.name,
          kind: groups.kind,
          adminId: groups.adminId,
          privacy: groups.privacy,
        })
        .from(groups)
        .where(eq(groups.id, id.value))
        .limit(1),
      this.db.select().from(member).where(eq(member.groupId, id.value)),
    ]);
    const row = rows[0];
    if (!row) return null;
    return new GroupRoster(
      id,
      row.name,
      groupKindOf(row.kind),
      UserId.of(row.adminId),
      members.map((m) => ({
        userId: UserId.of(m.userId),
        role: memberRoleOf(m.role),
        joinedAt: new Date(m.joinedAt),
      })),
      GroupPrivacy.of(row.privacy),
    );
  }

  async addMember(groupId: GroupId, membership: Membership): Promise<void> {
    await this.db
      .insert(member)
      .values({
        groupId: groupId.value,
        userId: membership.userId.value,
        role: membership.role,
        joinedAt: membership.joinedAt.toISOString(),
      })
      .onConflictDoNothing();
  }

  async removeMember(groupId: GroupId, userId: UserId): Promise<void> {
    await this.db
      .delete(member)
      .where(and(eq(member.groupId, groupId.value), eq(member.userId, userId.value)));
  }

  async setCover(groupId: GroupId, coverUrl: string | null): Promise<void> {
    await this.db.update(groups).set({ coverUrl }).where(eq(groups.id, groupId.value));
  }
}
