import { bookCoverFolder } from '../image-upload/image.js';
import type { UploadTicket } from '../image-upload/image-storage.js';
import type { ImageUploads } from '../image-upload/image-uploads.js';
import { InvalidIdError } from '../../utils/uuid.js';
import {
  BusinessRuleViolationError,
  InvalidValueError,
  NotFoundError,
} from '../../utils/errors.js';
import { ReadingStatus } from '../reading/status/reading-status.js';
import type { IReadingStatusRepository } from '../reading/status/reading-status-repository.js';
import { UserId } from '../user/user.js';
import { Book, BookId, Isbn13, type NewBookProps } from './book.js';
import type { BookAddedManually, BookAddedManuallyListener } from './book-events.js';
import type { IBookRepository } from './book-repository.js';
import type { BookCatalog, CatalogBook } from './book-catalog.js';
import type { SubjectStore } from './subject-repository.js';

/** #178: another reader already added a private book with this ISBN-13. */
export class IsbnTakenError extends BusinessRuleViolationError {
  constructor() {
    super('A book with this ISBN already exists', 'ISBN_TAKEN');
  }
}

/** F-EXP-01: how many books one search returns. */
export const SEARCH_LIMIT = 20;
/** Below this many local results, the outside catalogue is asked too. */
export const CATALOG_FALLBACK_BELOW = 5;
const MAX_QUERY_LENGTH = 100;

// Application service: one method per use case on the book catalogue.
export class BookService {
  // Without a catalogue (tests, local work offline) search stays local only.
  constructor(
    private readonly books: IBookRepository,
    private readonly catalog?: BookCatalog,
    private readonly readingStatuses?: IReadingStatusRepository,
    private readonly images?: ImageUploads,
    /** Where catalogue subjects (genres, themes) of imported books go (F-EXP-06). */
    private readonly subjects?: SubjectStore,
    /** #181: told about each book added by hand, without being waited for. */
    private readonly addedManuallyListeners: readonly BookAddedManuallyListener[] = [],
    private readonly logger: Pick<Console, 'warn'> = console,
  ) {}

  /** #217: a ticket to upload the cover of a book the reader is about to add. */
  async coverUploadTicket(
    rawUserId: unknown,
    contentType: unknown,
    size: unknown,
  ): Promise<UploadTicket> {
    const userId = UserId.of(rawUserId);
    return this.requireImages().issue(bookCoverFolder(userId.value), contentType, size);
  }

  /** #217: the public URL of a cover the reader uploaded with their ticket. */
  async uploadedCoverUrl(rawUserId: unknown, path: unknown): Promise<string> {
    const userId = UserId.of(rawUserId);
    return this.requireImages().confirmPublic(bookCoverFolder(userId.value), path);
  }

  private requireImages(): ImageUploads {
    if (!this.images) throw new InvalidValueError('Image uploads are not available');
    return this.images;
  }

  /**
   * F-BOOK-02, #178: a reader adds a book no source knows. It is private to the readers who
   * have it in their library, so it goes straight to the creator's library as "Not started".
   * If a catalogue book already has the ISBN-13, that book is shelved and returned instead;
   * another reader's private book with it is refused, so it is never revealed.
   */
  async addMissingBook(
    rawUserId: unknown,
    props: Omit<NewBookProps, 'isCommunityAdded' | 'authors' | 'createdBy'>,
    authorNames: readonly string[] = [],
  ): Promise<Book> {
    const userId = UserId.of(rawUserId);
    const book = Book.create({
      ...props,
      isCommunityAdded: true,
      createdBy: userId,
      authors: authorNames,
    });
    if (!this.readingStatuses) throw new Error('BookService needs the reading statuses');
    const saved = await this.books.saveWithAuthors(book, book.authors);
    const created = saved.id.equals(book.id);

    const shelved = await this.readingStatuses.findByUserAndBook(userId, saved.id);
    if (shelved) return saved;
    // A public book with this ISBN is shelved like a catalogue book (#180).
    if (!created && !saved.isPublic) throw new IsbnTakenError();
    try {
      await this.readingStatuses.save(ReadingStatus.create(userId, saved.id));
    } catch (error) {
      // A book that no reader has would be private to nobody: undo it.
      if (created) await this.books.delete(saved.id);
      throw error;
    }
    if (created) this.announceAddedManually({ bookId: saved.id, addedBy: userId, at: new Date() });
    return saved;
  }

  // Fire and forget: the reader gets their book at once, and a failing listener is logged.
  private announceAddedManually(event: BookAddedManually): void {
    for (const listener of this.addedManuallyListeners) {
      void listener.bookAddedManually(event).catch((error: unknown) => {
        this.logger.warn(`BookAddedManually listener failed: ${String(error)}`);
      });
    }
  }

  /** #178: another reader's private book answers "not found", as if it did not exist. */
  async get(rawId: unknown, rawViewerId: unknown): Promise<Book> {
    const book = await this.books.findVisibleTo(BookService.parseId(rawId), UserId.of(rawViewerId));
    if (!book) throw new NotFoundError('Book');
    return book;
  }

  // F-EXP-01: blank text is not an error, just no results. Local books come first;
  // when there are few, books from the catalogue are imported and added after them.
  async search(raw: string): Promise<Book[]> {
    const query = raw.trim().slice(0, MAX_QUERY_LENGTH);
    if (!query) return [];
    const local = await this.books.search(query, SEARCH_LIMIT);
    if (!this.catalog || local.length >= CATALOG_FALLBACK_BELOW) return local;

    const results = [...local];
    const seen = new Set(local.flatMap((b) => (b.isbn13 ? [b.isbn13.value] : [])));
    const found = (await this.catalog.search(query, SEARCH_LIMIT)).flatMap((hit) => {
      const isbn = BookService.parseIsbn(hit.isbn13);
      return isbn ? [{ hit, isbn }] : [];
    });
    const existing = new Map(
      (await this.books.findByIsbns(found.map((f) => f.isbn))).flatMap((b) =>
        b.isbn13 ? [[b.isbn13.value, b] as const] : [],
      ),
    );
    for (const { hit, isbn } of found) {
      if (results.length >= SEARCH_LIMIT) break;
      if (seen.has(isbn.value)) continue;
      const book = existing.get(isbn.value) ?? (await this.importBook(hit));
      // A reader-added book with this ISBN is private to its readers (#178): not shown.
      if (!book || !book.isPublic || results.some((b) => b.id.equals(book.id))) continue;
      seen.add(isbn.value);
      results.push(book);
    }
    return results;
  }

  private async importBook(found: CatalogBook): Promise<Book | null> {
    try {
      const book = Book.create({
        title: found.title,
        description: found.description,
        isbn13: found.isbn13,
        pageCount: found.pageCount,
        coverUrl: found.coverUrl,
        publishedYear: found.publishedYear,
        isCommunityAdded: false,
        authors: found.authors,
      });
      const saved = await this.books.saveWithAuthors(book, book.authors);
      await this.linkSubjects(saved, found.subjects);
      return saved;
    } catch (error) {
      // One bad record, or a failed write, must not break the search.
      console.warn(`Could not import catalog book ${found.isbn13}: ${String(error)}`);
      return null;
    }
  }

  // A book saved without subjects is still a good result; the backfill fills them later.
  private async linkSubjects(book: Book, raw: readonly string[]): Promise<void> {
    if (!this.subjects || !book.isPublic) return;
    try {
      await this.subjects.linkSubjects(book.id.value, raw);
    } catch (error) {
      console.warn(`Could not store subjects of book ${book.id.value}: ${String(error)}`);
    }
  }

  private static parseIsbn(raw: string): Isbn13 | null {
    try {
      return Isbn13.of(raw);
    } catch (error) {
      if (error instanceof InvalidValueError) return null;
      throw error;
    }
  }

  // A malformed id can never match a book, so it is reported as not found.
  private static parseId(rawId: unknown): BookId {
    try {
      return BookId.of(rawId);
    } catch (error) {
      if (error instanceof InvalidIdError) throw new NotFoundError('Book');
      throw error;
    }
  }
}
