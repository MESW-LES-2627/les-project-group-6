import { and, desc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { groupInvites, groups, users } from '../../../database/schema.js';
import { GroupId, groupKindOf, type GroupKind } from '../group/group.js';
import { UserId } from '../../user/user.js';
import { GroupInvite, InviteId, InviteRuleError, inviteStatusOf } from './group-invite.js';
import { NotificationRepository } from '../../social/notifications/notification-repository.js';
import type { NotificationService } from '../../social/notifications/notification-service.js';

/** A pending invite with what the invitee needs to decide. */
export interface PendingInvite {
  invite: GroupInvite;
  groupName: string;
  groupKind: GroupKind;
  inviterName: string;
}

export interface IGroupInviteRepository {
  createInvite(invite: GroupInvite, groupName: string): Promise<void>;
  findById(id: InviteId): Promise<GroupInvite | null>;
  hasPending(groupId: GroupId, inviteeId: UserId): Promise<boolean>;
  pendingFor(inviteeId: UserId): Promise<PendingInvite[]>;
  /** The invites of one group that are still waiting for an answer. */
  pendingForGroup(groupId: GroupId): Promise<GroupInvite[]>;
  save(invite: GroupInvite): Promise<void>;
}

type InviteRow = typeof groupInvites.$inferSelect;

function toRow(invite: GroupInvite): typeof groupInvites.$inferInsert {
  return {
    id: invite.id.value,
    groupId: invite.groupId.value,
    inviteeId: invite.inviteeId.value,
    inviterId: invite.inviterId.value,
    status: invite.status,
    createdAt: invite.createdAt.toISOString(),
    respondedAt: invite.respondedAt?.toISOString() ?? null,
  };
}

function toDomain(row: InviteRow): GroupInvite {
  return GroupInvite.reconstitute({
    id: InviteId.of(row.id),
    groupId: GroupId.of(row.groupId),
    inviteeId: UserId.of(row.inviteeId),
    inviterId: UserId.of(row.inviterId),
    status: inviteStatusOf(row.status),
    createdAt: new Date(row.createdAt),
    respondedAt: row.respondedAt ? new Date(row.respondedAt) : null,
  });
}

export class DrizzleGroupInviteRepository implements IGroupInviteRepository {
  constructor(
    private readonly db: NodePgDatabase,
    private readonly notifications?: NotificationService,
  ) {}

  async createInvite(invite: GroupInvite, groupName: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(groupInvites)
        .values(toRow(invite))
        .onConflictDoNothing()
        .returning({ id: groupInvites.id });
      if (!created) throw new InviteRuleError('This reader already has a pending invite');
      await this.notifications?.groupInvited(new NotificationRepository(tx), invite, groupName);
    });
  }

  async findById(id: InviteId): Promise<GroupInvite | null> {
    const rows = await this.db.select().from(groupInvites).where(eq(groupInvites.id, id.value));
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async hasPending(groupId: GroupId, inviteeId: UserId): Promise<boolean> {
    const rows = await this.db
      .select({ id: groupInvites.id })
      .from(groupInvites)
      .where(
        and(
          eq(groupInvites.groupId, groupId.value),
          eq(groupInvites.inviteeId, inviteeId.value),
          eq(groupInvites.status, 'pending'),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async pendingFor(inviteeId: UserId): Promise<PendingInvite[]> {
    const rows = await this.db
      .select({
        invite: groupInvites,
        groupName: groups.name,
        groupKind: groups.kind,
        inviterName: users.displayName,
      })
      .from(groupInvites)
      .innerJoin(groups, eq(groupInvites.groupId, groups.id))
      .innerJoin(users, eq(groupInvites.inviterId, users.id))
      .where(and(eq(groupInvites.inviteeId, inviteeId.value), eq(groupInvites.status, 'pending')))
      .orderBy(desc(groupInvites.createdAt));

    return rows.map((row) => ({
      invite: toDomain(row.invite),
      groupName: row.groupName,
      groupKind: groupKindOf(row.groupKind),
      inviterName: row.inviterName,
    }));
  }

  async pendingForGroup(groupId: GroupId): Promise<GroupInvite[]> {
    const rows = await this.db
      .select()
      .from(groupInvites)
      .where(and(eq(groupInvites.groupId, groupId.value), eq(groupInvites.status, 'pending')))
      .orderBy(desc(groupInvites.createdAt));
    return rows.map(toDomain);
  }

  async save(invite: GroupInvite): Promise<void> {
    const row = toRow(invite);
    await this.db
      .insert(groupInvites)
      .values(row)
      .onConflictDoUpdate({
        target: groupInvites.id,
        set: { status: row.status, respondedAt: row.respondedAt },
      });
  }
}
