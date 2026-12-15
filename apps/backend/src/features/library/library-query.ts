import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  books,
  bookTags,
  listBooks,
  lists,
  readingStatus,
  userTags,
} from '../../database/schema.js';
import { bookMatch, withWordSimilarityThreshold } from '../../database/text-search.js';
import { authorNamesByBook } from '../book/book-authors-query.js';
import type { ReadingStatusType } from '../reading/status/reading-state.js';
import type { UserId } from '../user/user.js';

// Read side (CQRS): the library screen joins reading statuses with books, which
// does not fit one aggregate, so it is served by a query that returns plain views.
export interface LibraryBookView {
  id: string;
  title: string;
  authors: string[];
  description: string | null;
  isbn13: string | null;
  pageCount: number | null;
  coverUrl: string | null;
  publishedYear: number | null;
  isCommunityAdded: boolean;
  /** A catalogue book or an approved reader-added book (#180): every reader sees it. */
  isPublic: boolean;
  /** #180: where a private reader-added book stands; null once it is public. */
  moderationStatus: string | null;
  moderationReason: string | null;
  createdAt: string;
}

export interface LibraryItemView {
  id: string;
  book: LibraryBookView;
  status: ReadingStatusType;
  currentPage: number;
  startedOn: string | null;
  finishedOn: string | null;
  updatedAt: string;
  /** The reader's folders that hold this book; a book can be in several. */
  folderIds: string[];
  /** The reader's own tags on this book. */
  tagIds: string[];
}

export interface LibraryFilter {
  status?: ReadingStatusType;
  /**
   * F-LIB-01: title, author or ISBN, matched with the rules of book search (F-EXP-01),
   * best match first. Blank means the whole library.
   */
  q?: string;
}

export interface LibraryQuery {
  forUser(userId: UserId, filter?: LibraryFilter): Promise<LibraryItemView[]>;
}

/** Same cap as book search: longer text adds nothing but cost. */
const MAX_QUERY_LENGTH = 100;

type Executor = Pick<NodePgDatabase, 'select'>;

/** The same rule as `Book.isPublic`; a public book shows no moderation. */
function moderationOf(
  book: Pick<
    typeof books.$inferSelect,
    'isCommunityAdded' | 'moderationStatus' | 'moderationReason'
  >,
): Pick<LibraryBookView, 'isPublic' | 'moderationStatus' | 'moderationReason'> {
  const isPublic = !book.isCommunityAdded || book.moderationStatus === 'approved';
  return isPublic
    ? { isPublic, moderationStatus: null, moderationReason: null }
    : {
        isPublic,
        moderationStatus: book.moderationStatus ?? 'pending-review',
        // The checks' reasons are for admins; the creator only reads an admin's rejection.
        moderationReason: book.moderationStatus === 'rejected' ? book.moderationReason : null,
      };
}

export class DrizzleLibraryQuery implements LibraryQuery {
  constructor(private readonly db: NodePgDatabase) {}

  async forUser(userId: UserId, { status, q }: LibraryFilter = {}): Promise<LibraryItemView[]> {
    const conditions: SQL[] = [eq(readingStatus.userId, userId.value)];
    if (status) conditions.push(eq(readingStatus.status, status));
    const text = (q ?? '').trim().slice(0, MAX_QUERY_LENGTH);
    const match = text ? bookMatch(text) : null;
    if (match) conditions.push(sql`${readingStatus.bookId} in (${match.ids})`);

    const select = (db: Executor) => {
      const query = db
        .select({
          id: readingStatus.id,
          status: readingStatus.status,
          currentPage: readingStatus.currentPage,
          startedOn: readingStatus.startedOn,
          finishedOn: readingStatus.finishedOn,
          updatedAt: readingStatus.updatedAt,
          book: books,
        })
        .from(readingStatus)
        .innerJoin(books, eq(readingStatus.bookId, books.id))
        .where(and(...conditions))
        .$dynamic();
      return match ? query.orderBy(...match.order) : query;
    };
    const rows = match
      ? await withWordSimilarityThreshold(this.db, (tx) => select(tx))
      : await select(this.db);

    const bookIds = rows.map((row) => row.book.id);
    const folderIdsByBook = await this.folderIdsByBook(userId, bookIds);
    const tagIdsByBook = await this.tagIdsByBook(userId, bookIds);
    const authorsByBook = await authorNamesByBook(this.db, bookIds);

    return rows.map((row) => ({
      id: row.id,
      book: {
        id: row.book.id,
        title: row.book.title,
        authors: authorsByBook.get(row.book.id) ?? [],
        description: row.book.description,
        isbn13: row.book.isbn13,
        pageCount: row.book.pageCount,
        coverUrl: row.book.coverUrl,
        publishedYear: row.book.publishedYear,
        isCommunityAdded: row.book.isCommunityAdded,
        ...moderationOf(row.book),
        createdAt: new Date(row.book.createdAt).toISOString(),
      },
      status: row.status as ReadingStatusType,
      currentPage: row.currentPage,
      startedOn: row.startedOn ?? null,
      finishedOn: row.finishedOn ?? null,
      updatedAt: new Date(row.updatedAt).toISOString(),
      folderIds: folderIdsByBook.get(row.book.id) ?? [],
      tagIds: tagIdsByBook.get(row.book.id) ?? [],
    }));
  }

  /** Only the reader's own folders count; group lists are never exposed here. */
  private async folderIdsByBook(
    userId: UserId,
    bookIds: readonly string[],
  ): Promise<Map<string, string[]>> {
    const byBook = new Map<string, string[]>();
    if (bookIds.length === 0) return byBook;

    const memberships = await this.db
      .select({ folderId: listBooks.listId, bookId: listBooks.bookId })
      .from(listBooks)
      .innerJoin(lists, eq(listBooks.listId, lists.id))
      .where(and(eq(lists.userId, userId.value), inArray(listBooks.bookId, [...bookIds])))
      .orderBy(lists.name);

    for (const membership of memberships) {
      const ids = byBook.get(membership.bookId) ?? [];
      ids.push(membership.folderId);
      byBook.set(membership.bookId, ids);
    }
    return byBook;
  }

  private async tagIdsByBook(
    userId: UserId,
    bookIds: readonly string[],
  ): Promise<Map<string, string[]>> {
    const byBook = new Map<string, string[]>();
    if (bookIds.length === 0) return byBook;

    const rows = await this.db
      .select({ tagId: bookTags.tagId, bookId: bookTags.bookId })
      .from(bookTags)
      .innerJoin(userTags, eq(bookTags.tagId, userTags.id))
      .where(and(eq(userTags.userId, userId.value), inArray(bookTags.bookId, [...bookIds])))
      .orderBy(userTags.name);

    for (const row of rows) {
      const ids = byBook.get(row.bookId) ?? [];
      ids.push(row.tagId);
      byBook.set(row.bookId, ids);
    }
    return byBook;
  }
}
