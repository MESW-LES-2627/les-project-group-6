import type { UserId } from '../user/user.js';
import type { BookId } from './book.js';

/** A reader added a book no catalogue knows (F-BOOK-02); it is saved and on their shelf. */
export interface BookAddedManually {
  bookId: BookId;
  addedBy: UserId;
  at: Date;
}

/**
 * Observer (#181, ADR-0007): reacts to a book added by hand. `BookService` does not wait for
 * listeners, and a failing one is only logged, so adding a book never depends on them.
 */
export interface BookAddedManuallyListener {
  bookAddedManually(event: BookAddedManually): Promise<void>;
}
