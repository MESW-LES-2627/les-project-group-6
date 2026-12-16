import { and, count, desc, eq, isNull, lt, ne, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { groups, member, notifications, users } from '../../../database/schema.js';
import { NotFoundError } from '../../../utils/errors.js';

type NewNotification = typeof notifications.$inferInsert;
const PAGE_SIZE = 30;

export class NotificationRepository {
  constructor(private readonly db: NodePgDatabase) {}

  async list(recipientId: string, before?: string) {
    const own = eq(notifications.recipientId, recipientId);
    const cursor = before
      ? (
          await this.db
            .select({ createdAt: notifications.createdAt })
            .from(notifications)
            .where(and(own, eq(notifications.id, before)))
        )[0]
      : undefined;
    if (before && !cursor) throw new NotFoundError('Notification');
    const older =
      cursor && before
        ? or(
            lt(notifications.createdAt, cursor.createdAt),
            and(eq(notifications.createdAt, cursor.createdAt), lt(notifications.id, before)),
          )
        : undefined;
    const rows = await this.db
      .select({
        id: notifications.id,
        kind: notifications.kind,
        sourceId: notifications.sourceId,
        groupId: notifications.groupId,
        groupName: notifications.groupName,
        actorName: users.displayName,
        createdAt: notifications.createdAt,
        readAt: notifications.readAt,
      })
      .from(notifications)
      .leftJoin(users, eq(users.id, notifications.actorId))
      .where(and(own, older))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(PAGE_SIZE + 1);
    const items = rows.slice(0, PAGE_SIZE).map((row) => ({
      ...row,
      createdAt: new Date(row.createdAt).toISOString(),
      readAt: row.readAt ? new Date(row.readAt).toISOString() : null,
    }));
    return { items, nextCursor: rows.length > PAGE_SIZE ? items.at(-1)!.id : null };
  }

  async unreadCount(recipientId: string): Promise<number> {
    const [row] = await this.db
      .select({ count: count() })
      .from(notifications)
      .where(and(eq(notifications.recipientId, recipientId), isNull(notifications.readAt)));
    return row!.count;
  }

  async markRead(recipientId: string, id: string): Promise<string> {
    const [row] = await this.db
      .update(notifications)
      .set({ readAt: sql`coalesce(${notifications.readAt}, current_timestamp)` })
      .where(and(eq(notifications.recipientId, recipientId), eq(notifications.id, id)))
      .returning({ readAt: notifications.readAt });
    if (!row) throw new NotFoundError('Notification');
    return new Date(row.readAt!).toISOString();
  }

  async add(...events: NewNotification[]): Promise<void> {
    if (events.length === 0) return;
    await this.db
      .insert(notifications)
      .values(events)
      .onConflictDoNothing({
        target: [notifications.recipientId, notifications.kind, notifications.sourceId],
      });
  }

  chatRecipients(groupId: string, senderId: string) {
    return this.db
      .select({ recipientId: member.userId, groupName: groups.name })
      .from(member)
      .innerJoin(groups, eq(groups.id, member.groupId))
      .where(and(eq(member.groupId, groupId), ne(member.userId, senderId)));
  }
}
