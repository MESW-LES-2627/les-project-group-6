import type { Book } from './book.js';

// Shape of a book on the wire. Keeps value objects out of the JSON contract.
export interface BookDto {
  id: string;
  title: string;
  authors: string[];
  description: string | null;
  isbn13: string | null;
  pageCount: number | null;
  coverUrl: string | null;
  /** Year of first publication, when known. */
  publishedYear: number | null;
  isCommunityAdded: boolean;
  /**
   * #180: where a private reader-added book stands (pending-review, flagged, checks-passed,
   * rejected). Null for public books. Only the creator can open a private book, so only
   * they ever receive it.
   */
  moderationStatus: string | null;
  /** Why an admin rejected the book; null otherwise (the checks' reasons are for admins). */
  moderationReason: string | null;
  createdAt: string;
  /** Genres from the catalogue's subjects, most frequent first; empty when unknown (F-EXP-06). */
  genres: string[];
  /** Themes from the catalogue's subjects (e.g. "dragons"), rarest first; empty when unknown. */
  subjects: string[];
}

export function toBookDto(book: Book): BookDto {
  return {
    id: book.id.value,
    title: book.title.value,
    authors: [...book.authors],
    description: book.description,
    isbn13: book.isbn13?.value ?? null,
    pageCount: book.pageCount?.value ?? null,
    coverUrl: book.coverUrl,
    publishedYear: book.publishedYear,
    isCommunityAdded: book.isCommunityAdded,
    moderationStatus: book.isPublic ? null : (book.moderation?.type ?? null),
    moderationReason: book.moderation?.type === 'rejected' ? book.moderation.reason : null,
    createdAt: book.createdAt.toISOString(),
    genres: [...book.genres],
    subjects: [...book.subjects],
  };
}
