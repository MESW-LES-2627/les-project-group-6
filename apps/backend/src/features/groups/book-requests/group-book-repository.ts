import { and, asc, desc, eq, ne, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { books, groupBooks, readingStatus } from '../../../database/schema.js';
import { privateBook } from '../../book/book-visibility-query.js';
import { authorNamesByBook } from '../../book/book-authors-query.js';
import type { BookId } from '../../book/book.js';
import type { GroupId } from '../group/group.js';
import { UserId } from '../../user/user.js';
import { bookRequestStatusOf, GroupBookRequest, type BookRequestStatus } from './group-book.js';

/** A book as the group sees it in a request: only what its reader typed in. */
export interface RequestedBookView {
  bookId: string;
  title: string;
  authors: string[];
  description: string | null;
}

/** One of the reader's own requests in a group, with where it stands. */
export interface MyBookRequestView {
  bookId: string;
  title: string;
  authors: string[];
  status: BookRequestStatus;
}

export interface IGroupBookRepository {
  find(groupId: GroupId, bookId: BookId): Promise<GroupBookRequest | null>;
  add(request: GroupBookRequest): Promise<void>;
  /** Stores the answer of a request already added. */
  save(request: GroupBookRequest): Promise<void>;
  /** The requests the admin has not answered yet, oldest first. */
  pending(groupId: GroupId): Promise<RequestedBookView[]>;
  /**
   * The reader's books they may still ask the group for: reader-added, on their shelf and
   * not finished (a book read halfway still counts its minutes and pages), and never asked
   * for in this group (whatever the answer was).
   */
  requestable(groupId: GroupId, userId: UserId): Promise<RequestedBookView[]>;
  /** The reader's own requests in the group, newest first. */
  mine(groupId: GroupId, userId: UserId): Promise<MyBookRequestView[]>;
}

export class DrizzleGroupBookRepository implements IGroupBookRepository {
  constructor(private readonly db: NodePgDatabase) {}

  async find(groupId: GroupId, bookId: BookId): Promise<GroupBookRequest | null> {
    const [row] = await this.db
      .select()
      .from(groupBooks)
      .where(and(eq(groupBooks.groupId, groupId.value), eq(groupBooks.bookId, bookId.value)))
      .limit(1);
    if (!row) return null;
    return GroupBookRequest.reconstitute({
      groupId,
      bookId,
      requestedBy: UserId.of(row.requestedBy),
      status: bookRequestStatusOf(row.status),
      answeredAt: row.answeredAt ? new Date(row.answeredAt) : null,
    });
  }

  async add(request: GroupBookRequest): Promise<void> {
    await this.db
      .insert(groupBooks)
      .values({
        groupId: request.groupId.value,
        bookId: request.bookId.value,
        requestedBy: request.requestedBy.value,
        status: request.status,
        answeredAt: request.answeredAt?.toISOString() ?? null,
      })
      .onConflictDoNothing();
  }

  async save(request: GroupBookRequest): Promise<void> {
    await this.db
      .update(groupBooks)
      .set({ status: request.status, answeredAt: request.answeredAt?.toISOString() ?? null })
      .where(
        and(
          eq(groupBooks.groupId, request.groupId.value),
          eq(groupBooks.bookId, request.bookId.value),
        ),
      );
  }

  async pending(groupId: GroupId): Promise<RequestedBookView[]> {
    const rows = await this.db
      .select({ bookId: books.id, title: books.title, description: books.description })
      .from(groupBooks)
      .innerJoin(books, eq(books.id, groupBooks.bookId))
      .where(and(eq(groupBooks.groupId, groupId.value), eq(groupBooks.status, 'requested')))
      .orderBy(asc(groupBooks.createdAt), asc(books.title));
    return this.withAuthors(rows);
  }

  async requestable(groupId: GroupId, userId: UserId): Promise<RequestedBookView[]> {
    const rows = await this.db
      .select({ bookId: books.id, title: books.title, description: books.description })
      .from(readingStatus)
      .innerJoin(books, eq(books.id, readingStatus.bookId))
      .where(
        and(
          eq(readingStatus.userId, userId.value),
          ne(readingStatus.status, 'finished'),
          privateBook(),
          sql`not exists (
            select 1 from ${groupBooks}
            where ${groupBooks.groupId} = ${groupId.value}
              and ${groupBooks.bookId} = ${books.id})`,
        ),
      )
      .orderBy(asc(books.title));
    return this.withAuthors(rows);
  }

  async mine(groupId: GroupId, userId: UserId): Promise<MyBookRequestView[]> {
    const rows = await this.db
      .select({ bookId: books.id, title: books.title, status: groupBooks.status })
      .from(groupBooks)
      .innerJoin(books, eq(books.id, groupBooks.bookId))
      .where(and(eq(groupBooks.groupId, groupId.value), eq(groupBooks.requestedBy, userId.value)))
      .orderBy(desc(groupBooks.createdAt), asc(books.title));
    const authors = await authorNamesByBook(
      this.db,
      rows.map((r) => r.bookId),
    );
    return rows.map((r) => ({
      bookId: r.bookId,
      title: r.title,
      authors: authors.get(r.bookId) ?? [],
      status: bookRequestStatusOf(r.status),
    }));
  }

  private async withAuthors(
    rows: { bookId: string; title: string; description: string | null }[],
  ): Promise<RequestedBookView[]> {
    const authors = await authorNamesByBook(
      this.db,
      rows.map((r) => r.bookId),
    );
    return rows.map((r) => ({ ...r, authors: authors.get(r.bookId) ?? [] }));
  }
}
