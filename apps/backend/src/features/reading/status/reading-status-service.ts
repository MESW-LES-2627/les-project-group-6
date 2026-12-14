import { InvalidValueError, NotFoundError } from '../../../utils/errors.js';
import { BookId } from '../../book/book.js';
import type { IBookRepository } from '../../book/book-repository.js';
import { UserId } from '../../user/user.js';
import type { StreakService } from '../../statistics/streak-service.js';
import { progressCountsForStreak, type ReadingSnapshot } from '../../statistics/streak-rules.js';
import { ReadingState, type PageProgress } from './reading-state.js';
import { ReadingStatus, ReadingStatusId } from './reading-status.js';
import type { IReadingStatusRepository } from './reading-status-repository.js';

export interface SetReadingStatusCommand {
  userId: unknown;
  bookId: unknown;
  status: unknown;
  currentPage?: unknown;
  startedOn?: string | null;
  finishedOn?: string | null;
}

export interface UpdateReadingStatusCommand {
  id?: unknown;
  /** The acting reader; only their own entries can be changed. */
  userId: unknown;
  bookId?: unknown;
  status?: unknown;
  currentPage?: unknown;
  startedOn?: string | null;
  finishedOn?: string | null;
}

const snapshotOf = (status: ReadingStatus): ReadingSnapshot => ({
  status: status.status,
  page: status.progress.page,
});

// Application service: one method per use case on the reader's library.
export class ReadingStatusService {
  constructor(
    private readonly readingStatuses: IReadingStatusRepository,
    private readonly books: IBookRepository,
    private readonly streakService?: StreakService,
  ) {}

  /** Sets the reader's status for a book, adding the book to their library if needed. */
  async set(command: SetReadingStatusCommand): Promise<ReadingStatus> {
    const userId = UserId.of(command.userId);
    const bookId = BookId.of(command.bookId);
    const target = ReadingState.of(command.status).type;

    // #178: another reader's private book cannot be put on a shelf by its id.
    const book = await this.books.findVisibleTo(bookId, userId);
    if (!book) throw new NotFoundError('Book');

    const status =
      (await this.readingStatuses.findByUserAndBook(userId, bookId)) ??
      ReadingStatus.create(userId, bookId);

    const before = snapshotOf(status);

    status.changeStatus(target, book.pageCount);
    // The whole entry is replaced: the page only applies while the status tracks progress.
    if (command.currentPage !== undefined && status.tracksProgress) {
      status.logProgress(book.progressAt(command.currentPage), book.pageCount);
    }
    if (command.startedOn !== undefined || command.finishedOn !== undefined) {
      status.setDates(command.startedOn, command.finishedOn);
    }

    await this.readingStatuses.save(status);
    await this.recordStreak(before, status);
    return status;
  }

  /** Changes the status and/or page of an existing entry in the reader's library. */
  async update(command: UpdateReadingStatusCommand): Promise<ReadingStatus> {
    const status = await this.findEntry(command);
    // Another reader's entry is reported as not found, so its id is not revealed.
    if (!status || !status.userId.equals(UserId.of(command.userId))) {
      throw new NotFoundError('Reading status');
    }

    const book = await this.books.findById(status.bookId);
    if (!book) throw new NotFoundError('Book');

    const before = snapshotOf(status);

    if (command.status !== undefined) {
      status.changeStatus(ReadingState.of(command.status).type, book.pageCount);
    }
    if (command.currentPage !== undefined) {
      status.logProgress(book.progressAt(command.currentPage), book.pageCount);
    }
    if (command.startedOn !== undefined || command.finishedOn !== undefined) {
      status.setDates(command.startedOn, command.finishedOn);
    }

    await this.readingStatuses.save(status);
    await this.recordStreak(before, status);
    return status;
  }

  /**
   * Removes a book from the reader's library. A reader-added book that is then in no
   * library is deleted with it (#178): it was private to its readers.
   */
  async remove(userId: unknown, bookId: unknown): Promise<void> {
    const book = BookId.of(bookId);
    const deleted = await this.readingStatuses.delete(UserId.of(userId), book);
    if (!deleted) throw new NotFoundError('Reading status');
    await this.books.deleteIfUnshelvedCommunityBook(book);
  }

  /** Removes one of the reader's entries by its ID; another reader's entry is reported as not found. */
  async removeById(userId: unknown, id: unknown): Promise<void> {
    const status = await this.readingStatuses.findById(ReadingStatusId.of(id));
    if (!status || !status.userId.equals(UserId.of(userId))) {
      throw new NotFoundError('Reading status');
    }
    const deleted = await this.readingStatuses.deleteById(status.id);
    if (!deleted) throw new NotFoundError('Reading status');
    await this.books.deleteIfUnshelvedCommunityBook(status.bookId);
  }

  /**
   * Ensures the book is in the reader's library with status 'in-progress'.
   * Adds it if missing; advances 'not-started' to 'in-progress'; leaves other statuses untouched.
   */
  async ensureInProgress(userId: UserId, bookId: BookId): Promise<ReadingStatus> {
    const book = await this.books.findById(bookId);
    if (!book) throw new NotFoundError('Book');

    const status =
      (await this.readingStatuses.findByUserAndBook(userId, bookId)) ??
      ReadingStatus.create(userId, bookId);

    if (status.status === 'not-started') {
      status.startReading();
      await this.readingStatuses.save(status);
    }

    return status;
  }

  /**
   * The page a new timed session on this book starts on: the reader's current page,
   * 0 when the book is not in their library, and 0 for a finished book, which the
   * reader is reading again.
   */
  async sessionStartPage(userId: UserId, bookId: BookId): Promise<number> {
    const status = await this.readingStatuses.findByUserAndBook(userId, bookId);
    if (!status || status.status === 'finished') return 0;
    return status.progress.page;
  }

  /**
   * Moves the reader's page forward after a timed session, never back (they may have
   * logged a later page on the book page meanwhile). A finished book, which does not
   * track progress, and a book not in the library are left alone. Reaching the last
   * page finishes the book (#249).
   */
  async recordPageReached(userId: UserId, bookId: BookId, progress: PageProgress): Promise<void> {
    const status = await this.readingStatuses.findByUserAndBook(userId, bookId);
    if (!status?.tracksProgress || progress.page <= status.progress.page) return;
    const book = await this.books.findById(bookId);
    const before = snapshotOf(status);
    status.logProgress(progress, book?.pageCount ?? null);
    await this.readingStatuses.save(status);
    await this.recordStreak(before, status);
  }

  /** Reading away from the app still counts: see `progressCountsForStreak` (F-READ-04). */
  private async recordStreak(before: ReadingSnapshot, status: ReadingStatus): Promise<void> {
    if (progressCountsForStreak(before, snapshotOf(status))) {
      await this.streakService?.recordReadToday(status.userId);
    }
  }

  private findEntry(command: UpdateReadingStatusCommand): Promise<ReadingStatus | null> {
    if (command.id) {
      return this.readingStatuses.findById(ReadingStatusId.of(command.id));
    }
    if (command.userId && command.bookId) {
      return this.readingStatuses.findByUserAndBook(
        UserId.of(command.userId),
        BookId.of(command.bookId),
      );
    }
    throw new InvalidValueError('Reading status ID or userId and bookId are required');
  }
}
