import type { Isbn13 } from './book.js';

/** A book found in an outside catalogue, already checked: the ISBN-13 is valid. */
export interface CatalogBook {
  title: string;
  isbn13: string;
  authors: string[];
  description: string | null;
  pageCount: number | null;
  coverUrl: string | null;
  /** Year of first publication, when the catalogue knows a valid one. */
  publishedYear: number | null;
  /** Catalogue subjects as written (genres, themes, noise); empty when unknown (F-EXP-06). */
  subjects: string[];
}

/**
 * What the catalogue knows about one ISBN-13 (#181). `unavailable` means it could not be
 * asked (down, slow, an error), which is not the same as not knowing the ISBN.
 */
export type IsbnLookup =
  | { status: 'found'; book: CatalogBook }
  | { status: 'not-found' }
  | { status: 'unavailable' };

/**
 * Port to an outside book catalogue (Open Library today). Never throws: when the
 * catalogue is down or slow it answers with no books.
 */
export interface BookCatalog {
  search(query: string, limit: number): Promise<CatalogBook[]>;
  /** The catalogue's book with this ISBN-13. Never throws: a failure answers `unavailable`. */
  lookupIsbn(isbn: Isbn13): Promise<IsbnLookup>;
}
