// The reader's library: books, reading status, folders (F-LIB-03) and tags (F-LIB-04).
import type { FolderSummary, LibraryBook, ReadingStatus, TagSummary } from '@/types/library';
import type { ModerationStatus } from './moderation';
import { JSON_HEADERS, apiFetch, ensureOk, getJson, sendJson } from './http';

export interface ApiBook {
  id: string;
  title: string;
  /** Author names; empty when the catalogue has none. */
  authors: string[];
  description: string | null;
  isbn13: string | null;
  /** Null when the catalogue does not know it. */
  pageCount: number | null;
  coverUrl: string | null;
  /** Year of first publication, when known (#197). */
  publishedYear?: number | null;
  isCommunityAdded?: boolean;
  /** #180: where the reader's own private added book stands; null once it is public. */
  moderationStatus?: ModerationStatus | null;
  /** Why a platform admin rejected it. */
  moderationReason?: string | null;
  createdAt?: string;
  /** Genres from the catalogue's subjects, most frequent first (F-EXP-06). */
  genres?: string[];
  /** Themes from the catalogue's subjects (e.g. "dragons"), rarest first (F-EXP-06). */
  subjects?: string[];
}

export interface ApiLibraryItem {
  id: string;
  book: ApiBook;
  status: ReadingStatus;
  currentPage: number;
  updatedAt: string;
  /** The reader's folders that hold this book (F-LIB-03). */
  folderIds?: string[];
  /** The reader's own tags on this book (F-LIB-04). */
  tagIds?: string[];
  /** Day the reader started and finished the book (YYYY-MM-DD). */
  startedOn?: string | null;
  finishedOn?: string | null;
}

/** The authors of a book as one line, e.g. "Terry Pratchett, Neil Gaiman"; empty when unknown. */
export function authorLine(authors: readonly string[] | undefined): string {
  return (authors ?? []).join(', ');
}

export function mapApiLibraryItemToBook(item: ApiLibraryItem): LibraryBook {
  const book = item.book;
  const pages = book.pageCount || 1;
  const currentPage = item.currentPage || 0;
  const percent = Math.round((currentPage / pages) * 100);

  let summary = '';
  if (item.status === 'not-started') {
    summary = 'Ready when you are';
  } else if (item.status === 'in-progress') {
    summary = `${currentPage} / ${pages} pages • ${percent}% complete`;
  } else if (item.status === 'finished') {
    summary = `Finished • ${pages} pages`;
  } else {
    summary = `Stopped at page ${currentPage}`;
  }

  const chip =
    item.status === 'not-started'
      ? 'To read'
      : item.status === 'in-progress'
        ? 'Reading'
        : item.status === 'finished'
          ? 'Finished'
          : 'DNF';

  return {
    id: book.id,
    title: book.title,
    author: authorLine(book.authors),
    // No image: the cover components show the title instead.
    cover: book.coverUrl ?? '',
    detailCover: book.coverUrl || undefined,
    status: item.status,
    pages,
    pageCount: book.pageCount || null,
    currentPage,
    summary,
    folderIds: item.folderIds ?? [],
    tagIds: item.tagIds ?? [],
    chip,
    // F-EXP-06: the book's main genre feeds the Library genre filter.
    genre: book.genres?.[0],
    updatedAt: item.updatedAt,
    inLibrary: true,
    startedOn: item.startedOn ?? null,
    finishedOn: item.finishedOn ?? null,
  };
}

export function mapApiBookToLibraryBook(
  book: ApiBook,
  status: ReadingStatus = 'not-started',
  currentPage = 0,
): LibraryBook {
  return {
    ...mapApiLibraryItemToBook({
      id: book.id,
      book,
      status,
      currentPage,
      updatedAt: book.createdAt || new Date().toISOString(),
    }),
    inLibrary: false,
  };
}

export interface LibraryRequest {
  status?: ReadingStatus;
  /** F-LIB-01: title, author or ISBN; the server matches it like book search, best first. */
  q?: string;
  /** Cancels the request, for example when a newer search starts. */
  signal?: AbortSignal;
}

export async function getUserLibrary(request: LibraryRequest = {}): Promise<ApiLibraryItem[]> {
  const { status, q, signal } = request;
  const text = q?.trim();
  const params = [
    status ? `status=${encodeURIComponent(status)}` : '',
    text ? `q=${encodeURIComponent(text)}` : '',
  ].filter(Boolean);
  const query = params.length > 0 ? `?${params.join('&')}` : '';
  const response = await apiFetch(`/me/library${query}`, { signal });

  if (!response.ok) {
    throw new Error(`Failed to load user library: HTTP ${response.status}`);
  }

  return response.json() as Promise<ApiLibraryItem[]>;
}

// Library folders (F-LIB-03)

/** The reader's private folders; a book can be in several of them. */
export async function getLibraryFolders(): Promise<FolderSummary[]> {
  return getJson<FolderSummary[]>('/me/library/folders', 'Failed to load your folders');
}

export async function createLibraryFolder(name: string): Promise<FolderSummary> {
  return sendJson<FolderSummary>(
    'POST',
    '/me/library/folders',
    { name },
    'Failed to create the folder',
  );
}

export async function renameLibraryFolder(folderId: string, name: string): Promise<FolderSummary> {
  return sendJson<FolderSummary>(
    'PATCH',
    `/me/library/folders/${encodeURIComponent(folderId)}`,
    { name },
    'Failed to rename the folder',
  );
}

export async function deleteLibraryFolder(folderId: string): Promise<void> {
  await ensureOk(
    await apiFetch(`/me/library/folders/${encodeURIComponent(folderId)}`, { method: 'DELETE' }),
    'Failed to delete the folder',
  );
}

/** Adds the book to one folder; its reading status is untouched. */
export async function addBookToFolder(folderId: string, bookId: string): Promise<void> {
  await ensureOk(
    await apiFetch(
      `/me/library/folders/${encodeURIComponent(folderId)}/books/${encodeURIComponent(bookId)}`,
      { method: 'PUT' },
    ),
    'Failed to add the book to the folder',
  );
}

/** Removes the book from one folder only; it stays in the reader's library. */
export async function removeBookFromFolder(folderId: string, bookId: string): Promise<void> {
  await ensureOk(
    await apiFetch(
      `/me/library/folders/${encodeURIComponent(folderId)}/books/${encodeURIComponent(bookId)}`,
      { method: 'DELETE' },
    ),
    'Failed to remove the book from the folder',
  );
}

// Library tags (F-LIB-04)

/** The reader's private tags that are on at least one book, with their book counts. */
export async function getLibraryTags(): Promise<TagSummary[]> {
  return getJson<TagSummary[]>('/me/library/tags', 'Failed to load your tags');
}

/** Adds a tag to the book, reusing the reader's tag of the same name (case-insensitive). */
export async function tagBook(bookId: string, name: string): Promise<TagSummary> {
  return sendJson<TagSummary>(
    'POST',
    `/me/library/books/${encodeURIComponent(bookId)}/tags`,
    { name },
    'Failed to add the tag',
  );
}

/** Removes one tag from the book; the book stays in the reader's library. */
export async function untagBook(bookId: string, tagId: string): Promise<void> {
  await ensureOk(
    await apiFetch(
      `/me/library/books/${encodeURIComponent(bookId)}/tags/${encodeURIComponent(tagId)}`,
      { method: 'DELETE' },
    ),
    'Failed to remove the tag',
  );
}

export async function getBook(bookId: string): Promise<ApiBook> {
  const response = await apiFetch(`/book/${encodeURIComponent(bookId)}`);

  if (!response.ok) {
    throw new Error(`Failed to load book: HTTP ${response.status}`);
  }

  return response.json() as Promise<ApiBook>;
}

/** The entry the server saved; it may differ from what was sent (#249: last page finishes). */
export interface SavedReadingStatus {
  status: ReadingStatus;
  currentPage: number;
  startedOn: string | null;
  finishedOn: string | null;
}

export async function updateReadingStatus(payload: {
  bookId: string;
  status: ReadingStatus;
  currentPage?: number;
  /** YYYY-MM-DD; null clears the date, undefined leaves it as it is. */
  startedOn?: string | null;
  finishedOn?: string | null;
}): Promise<SavedReadingStatus> {
  const response = await ensureOk(
    await apiFetch('/reading-status', {
      method: 'PUT',
      headers: JSON_HEADERS,
      body: JSON.stringify({
        bookId: payload.bookId,
        status: payload.status,
        currentPage: payload.currentPage ?? 0,
        startedOn: payload.startedOn,
        finishedOn: payload.finishedOn,
      }),
    }),
    'Failed to update reading status',
  );
  return response.json() as Promise<SavedReadingStatus>;
}

/** Removes the book and the reader's status for it from their library (F-LIB-01). */
export async function removeFromLibrary(bookId: string): Promise<void> {
  await ensureOk(
    await apiFetch(`/me/library/${encodeURIComponent(bookId)}`, { method: 'DELETE' }),
    'Failed to remove the book',
  );
}
