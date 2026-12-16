import type { Book } from '../book.js';
import { ModerationCheck, type CheckResult } from './moderation-chain.js';

/** Finds a public book (catalogue or approved) that looks like the same book. */
export interface SimilarBookFinder {
  /**
   * A public book other than `book` with a similar title and at least one author in common
   * (a book without authors only matches an equal title), or null.
   */
  findSimilarPublic(book: Book): Promise<Book | null>;
}

/** F-BOOK-02 rule 8, #181: a reader-added book that copies a public book is flagged. */
export class DuplicateTitleCheck extends ModerationCheck {
  constructor(private readonly books: SimilarBookFinder) {
    super();
  }

  protected async check(book: Book): Promise<CheckResult> {
    const existing = await this.books.findSimilarPublic(book);
    return existing
      ? { verdict: 'flag', reason: `Looks like a duplicate of "${existing.title.value}"` }
      : { verdict: 'pass' };
  }
}
