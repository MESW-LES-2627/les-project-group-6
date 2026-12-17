// Books catalog: search, Explore, For you and adding a missing book.
import { getJson, id, sendJson } from './http';
import type { ApiBook } from './library';

/** F-EXP-01: books by title, author or ISBN, tolerating small typos; best match first. */
export async function searchBooks(query: string, signal?: AbortSignal): Promise<ApiBook[]> {
  return getJson<ApiBook[]>(`/book?q=${encodeURIComponent(query)}`, 'Failed to search books', {
    signal,
  });
}

/** The two weekly lists of the Explore page (F-EXP-04), and random books while nothing is trending. */
export interface ApiExplore {
  mostReadThisWeek: { book: ApiBook; minutes: number }[];
  trending: { book: ApiBook; readers: number }[];
  suggestions: ApiBook[];
}

export async function getExplore(): Promise<ApiExplore> {
  return getJson<ApiExplore>('/explore', 'Failed to load Explore');
}

/** Why a book is recommended: a genre, theme or author the reader already likes. */
export interface ApiForYouReason {
  kind: 'genre' | 'theme' | 'author';
  label: string;
}

/**
 * F-EXP-06: the reader's For you row. `fallback` means they like too few books yet, so the
 * items are trending books with no reasons.
 */
export interface ApiForYou {
  source: 'personal' | 'fallback';
  items: { book: ApiBook; score: number; reasons: ApiForYouReason[] }[];
}

export async function getForYou(): Promise<ApiForYou> {
  return getJson<ApiForYou>('/explore/for-you', 'Failed to load your recommendations');
}

/** What a reader types to add a book no source knows (F-BOOK-02). Only the title is required. */
export interface NewBookPayload {
  title: string;
  authors?: string[];
  isbn13?: string;
  pageCount?: number;
  /** Year of first publication, 1000 up to the current year. */
  publishedYear?: number;
  description?: string;
  /** Storage path of an uploaded cover (from `requestBookCoverUpload`). */
  coverPath?: string;
}

/** Adds a missing book to the shared catalogue (F-BOOK-02). */
export async function addBook(book: NewBookPayload): Promise<ApiBook> {
  return sendJson<ApiBook>('POST', '/book', book, 'Failed to add the book');
}

/** Puts a book on the reader's shelf as "Not started". */
export async function addToLibrary(bookId: string): Promise<void> {
  await sendJson<unknown>(
    'PUT',
    `/library/${id(bookId)}`,
    { status: 'not-started' },
    'Failed to add the book to your library',
  );
}
