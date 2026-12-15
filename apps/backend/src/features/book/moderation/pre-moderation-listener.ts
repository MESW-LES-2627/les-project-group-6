import type { IBookRepository } from '../book-repository.js';
import type { BookAddedManually, BookAddedManuallyListener } from '../book-events.js';
import type { ModerationCheck } from './moderation-chain.js';

/**
 * Observer (#181): after a reader adds a book by hand, runs the automatic checks and stores
 * their verdict. It only knows the first check of the chain (Chain of Responsibility). The
 * checks only flag; the final decision stays with a platform admin.
 */
export class PreModerationListener implements BookAddedManuallyListener {
  constructor(
    private readonly books: IBookRepository,
    private readonly checks: ModerationCheck,
  ) {}

  async bookAddedManually(event: BookAddedManually): Promise<void> {
    const book = await this.books.findById(event.bookId);
    // Deleted meanwhile, or an admin already decided: nothing to check.
    if (book?.moderation?.type !== 'pending-review') return;

    const result = await this.checks.handle(book);
    if (result.verdict === 'unknown') return;
    const checked = result.verdict === 'flag' ? book.flag(result.reason) : book.passChecks();
    // Only if still pending: an admin decision taken while the checks ran wins.
    await this.books.updateModeration(checked, 'pending-review');
  }
}
