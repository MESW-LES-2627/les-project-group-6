import type { Book } from '../book.js';
import type { BookCatalog } from '../book-catalog.js';
import { ModerationCheck, type CheckResult } from './moderation-chain.js';
import { foldTitle, titleSimilarity } from './title-similarity.js';

/** Below this, two titles are clearly different books. */
export const SAME_BOOK_SIMILARITY = 0.4;

/**
 * #181: the ISBN a reader typed must belong to the book they described. When the catalogue
 * knows the ISBN under a clearly different title, the book is flagged. A book without an ISBN,
 * or one the catalogue does not know, passes; a catalogue that is down cannot decide.
 */
export class IsbnCatalogCheck extends ModerationCheck {
  constructor(private readonly catalog: BookCatalog) {
    super();
  }

  protected async check(book: Book): Promise<CheckResult> {
    if (!book.isbn13) return { verdict: 'pass' };
    const found = await this.catalog.lookupIsbn(book.isbn13);
    if (found.status === 'unavailable') return { verdict: 'unknown' };
    if (found.status === 'not-found' || sameTitle(book.title.value, found.book.title)) {
      return { verdict: 'pass' };
    }
    return { verdict: 'flag', reason: `ISBN belongs to "${found.book.title}"` };
  }
}

// "Dune" and "Dune (Penguin Classics)" are the same book; "Dune" and "Cooking for Two" are not.
function sameTitle(typed: string, catalogue: string): boolean {
  const a = foldTitle(typed);
  const b = foldTitle(catalogue);
  if (a.includes(b) || b.includes(a)) return true;
  return titleSimilarity(a, b) >= SAME_BOOK_SIMILARITY;
}
