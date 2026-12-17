import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { books, users } from '../../../database/schema.js';
import { authorNamesByBook } from '../book-authors-query.js';
import type { ModerationStatusType } from './moderation-state.js';

/** One reader-added book waiting for a platform admin (#180). */
export interface ModerationQueueItem {
  id: string;
  title: string;
  authors: string[];
  description: string | null;
  isbn13: string | null;
  pageCount: number | null;
  publishedYear: number | null;
  coverUrl: string | null;
  status: ModerationStatusType;
  /** Why an automatic check flagged it; null otherwise. */
  reason: string | null;
  createdAt: string;
  /** Who added it; null when their account was deleted. */
  addedBy: { id: string; username: string; displayName: string } | null;
}

export interface ModerationQueueQuery {
  /** Flagged books first, then checks passed, then pending review; oldest first in each. */
  waiting(): Promise<ModerationQueueItem[]>;
}

/** The statuses still waiting for an admin, in the order the queue shows them (#181). */
export const QUEUE_ORDER: readonly ModerationStatusType[] = [
  'flagged',
  'checks-passed',
  'pending-review',
];

// Read side (CQRS): the queue joins books with their creators, which no aggregate holds.
export class DrizzleModerationQueueQuery implements ModerationQueueQuery {
  constructor(private readonly db: NodePgDatabase) {}

  async waiting(): Promise<ModerationQueueItem[]> {
    const rank = sql`array_position(array[${sql.join(
      QUEUE_ORDER.map((status) => sql`${status}`),
      sql`, `,
    )}]::text[], ${books.moderationStatus}::text)`;
    const rows = await this.db
      .select({ book: books, user: users })
      .from(books)
      .leftJoin(users, eq(users.id, books.createdBy))
      .where(
        and(eq(books.isCommunityAdded, true), inArray(books.moderationStatus, [...QUEUE_ORDER])),
      )
      .orderBy(rank, asc(books.createdAt), asc(books.id));
    const names = await authorNamesByBook(
      this.db,
      rows.map((row) => row.book.id),
    );

    return rows.map(({ book, user }) => ({
      id: book.id,
      title: book.title,
      authors: names.get(book.id) ?? [],
      description: book.description,
      isbn13: book.isbn13,
      pageCount: book.pageCount,
      publishedYear: book.publishedYear,
      coverUrl: book.coverUrl,
      status: book.moderationStatus as ModerationStatusType,
      reason: book.moderationReason,
      createdAt: new Date(book.createdAt).toISOString(),
      addedBy: user
        ? { id: user.id, username: user.username, displayName: user.displayName }
        : null,
    }));
  }
}
