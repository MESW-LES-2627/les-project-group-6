import { InvalidIdError } from '../../../utils/uuid.js';
import { NotFoundError } from '../../../utils/errors.js';
import { Book, BookId } from '../book.js';
import type { IBookRepository } from '../book-repository.js';
import { InvalidModerationTransitionError, type ModerationStatusType } from './moderation-state.js';
import type { ModerationQueueItem, ModerationQueueQuery } from './moderation-queue-query.js';

/** The outcome of an admin decision. */
export interface ModerationDecision {
  id: string;
  status: ModerationStatusType;
  reason: string | null;
}

// Application service (#180): a platform admin reviews reader-added books. Routes check that
// the caller is a platform admin before any of these run.
export class ModerationService {
  constructor(
    private readonly books: IBookRepository,
    private readonly queue: ModerationQueueQuery,
  ) {}

  waiting(): Promise<ModerationQueueItem[]> {
    return this.queue.waiting();
  }

  /** Makes the book public for every reader. */
  approve(rawBookId: unknown): Promise<ModerationDecision> {
    return this.decide(rawBookId, (book) => book.approve());
  }

  /** Keeps the book private to its creator, with a reason they can read. */
  reject(rawBookId: unknown, reason: unknown): Promise<ModerationDecision> {
    return this.decide(rawBookId, (book) => book.reject(reason as string));
  }

  private async decide(
    rawBookId: unknown,
    next: (book: Book) => Book,
  ): Promise<ModerationDecision> {
    const book = await this.books.findById(ModerationService.parseId(rawBookId));
    // A catalogue book is not in the queue: as unknown to it as a missing one.
    if (!book?.moderation) throw new NotFoundError('Book');
    const decided = next(book);
    const to = decided.moderation!;
    // Another admin, or the checks, changed it meanwhile: refuse rather than overwrite.
    if (!(await this.books.updateModeration(decided, book.moderation.type))) {
      throw new InvalidModerationTransitionError(book.moderation.type, to.type);
    }
    return { id: decided.id.value, status: to.type, reason: to.reason };
  }

  private static parseId(rawId: unknown): BookId {
    try {
      return BookId.of(rawId);
    } catch (error) {
      if (error instanceof InvalidIdError) throw new NotFoundError('Book');
      throw error;
    }
  }
}
