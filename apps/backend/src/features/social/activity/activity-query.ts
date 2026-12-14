import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { UserId } from '../../user/user.js';
import type { ActivityEventView, ActivityKind, FeedCursor } from './activity.js';

/** A feed row plus the raw sort key the next cursor is built from. */
export interface ActivityRow extends ActivityEventView {
  sortKey: string;
}

// Read side (CQRS): the feed is derived from the tables that already record each event,
// so there is no events table to keep in sync.
export interface ActivityQuery {
  /** Events of these readers, newest first, strictly older than `after` when given. */
  forActors(
    actorIds: UserId[],
    options: { after?: FeedCursor; limit: number },
  ): Promise<ActivityRow[]>;
}

interface RawRow extends Record<string, unknown> {
  event_id: string;
  kind: ActivityKind;
  occurred_at: string;
  sort_key: string;
  rating: number | null;
  actor_id: string;
  username: string;
  display_name: string;
  photo_url: string | null;
  book_id: string;
  title: string;
  cover_url: string | null;
}

export class DrizzleActivityQuery implements ActivityQuery {
  constructor(private readonly db: NodePgDatabase) {}

  async forActors(
    actorIds: UserId[],
    { after, limit }: { after?: FeedCursor; limit: number },
  ): Promise<ActivityRow[]> {
    if (actorIds.length === 0) return [];
    const ids = sql.join(
      actorIds.map((id) => sql`${id.value}::uuid`),
      sql`, `,
    );
    const page = after
      ? sql`where (e.occurred_at, e.event_id) < (${after.occurredAt}::timestamptz, ${after.eventId})`
      : sql``;

    // Reviews count when written (an edit is not a new event). A finished book counts when
    // its row last changed while finished: finished_on is a day without a time, too coarse
    // to order against reviews. Reader-added books stay private to their readers (#178).
    const result = await this.db.execute<RawRow>(sql`
      select e.*, e.occurred_at::text as sort_key,
             u.username, u.display_name, u.photo_url, b.title, b.cover_url
      from (
        select 'review-added:' || r.id as event_id, 'review-added' as kind,
               r.created_at as occurred_at, r.rating, r.user_id as actor_id, r.book_id
        from reviews r
        where r.user_id in (${ids})
        union all
        select 'book-finished:' || s.id, 'book-finished',
               s.updated_at, null, s.user_id, s.book_id
        from reading_status s
        where s.user_id in (${ids}) and s.status = 'finished'
      ) e
      join users u on u.id = e.actor_id
      join books b on b.id = e.book_id and b.is_community_added = false
      ${page}
      order by e.occurred_at desc, e.event_id desc
      limit ${limit}
    `);

    return result.rows.map((row) => ({
      id: row.event_id,
      kind: row.kind,
      occurredAt: new Date(row.occurred_at).toISOString(),
      sortKey: row.sort_key,
      rating: row.rating,
      actor: {
        id: row.actor_id,
        username: row.username,
        displayName: row.display_name,
        photoUrl: row.photo_url,
      },
      book: { id: row.book_id, title: row.title, coverUrl: row.cover_url },
    }));
  }
}
