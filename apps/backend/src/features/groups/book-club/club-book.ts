import { BusinessRuleViolationError, NotFoundError } from '../../../utils/errors.js';
import type { IBookRepository } from '../../book/book-repository.js';
import { BookId, type Book } from '../../book/book.js';
import type { UserId } from '../../user/user.js';

/** #178: a reader-added book is private, so a club never reads or votes on one. */
export class PrivateBookNotAllowedError extends BusinessRuleViolationError {
  constructor() {
    super('A book club can only choose books from the catalogue');
  }
}

/**
 * The catalogue book a club member picks. Another reader's private book is not found, as
 * anywhere else; the member's own private book is refused.
 */
export async function clubBook(
  books: IBookRepository,
  rawBookId: unknown,
  by: UserId,
): Promise<Book> {
  const book = await books.findVisibleTo(BookId.of(rawBookId), by);
  if (!book) throw new NotFoundError('Book');
  if (book.isCommunityAdded) throw new PrivateBookNotAllowedError();
  return book;
}
