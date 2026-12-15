/** Where a book sits in the reader's library. */
export type ReadingStatus = 'not-started' | 'in-progress' | 'finished' | 'did-not-finish';

/** The shelf filter, including the unfiltered "All books" option. */
export type ShelfId = ReadingStatus | 'all';

export interface LibraryBook {
  id: string;
  title: string;
  author: string;
  /** Imported cover image URL. */
  cover: string;
  /** Portrait cover for the detail page; falls back to `cover`. */
  detailCover?: string;
  status: ReadingStatus;
  /** Page count for display; at least 1, even when the catalogue does not know it. */
  pages: number;
  /** The book's real page count; null when unknown, so progress has no upper bound. */
  pageCount?: number | null;
  /** Page the reader stopped at; 0 for a book that is not started. */
  currentPage: number;
  /** The book's main genre, when the catalogue knows it; the genre filter lists those (F-EXP-06). */
  genre?: string;
  /** Short line under the progress bar, for example "Ready when you are". */
  summary: string;
  /** 1 to 5, only for finished books. */
  rating?: number;
  /** How many times the reader finished the book. */
  readCount?: number;
  /** Folder ids the book belongs to. A book can live in several folders. */
  folderIds: string[];
  /** Tag ids attached to the book. */
  tagIds: string[];
  /** The folder or tag name shown in the card's pill. */
  chip: string;
  /** ISO datetime, used by the "Recently updated" sort. */
  updatedAt: string;
  /** False for a catalogue book the reader has not added yet (F-LIB-01). */
  inLibrary?: boolean;
  /** Day the reader started and finished the book (YYYY-MM-DD), when known. */
  startedOn?: string | null;
  finishedOn?: string | null;
}

export interface Shelf {
  id: ShelfId;
  label: string;
  count: number;
}

export interface FolderSummary {
  id: string;
  name: string;
  count: number;
}

export interface TagSummary {
  id: string;
  name: string;
  count: number;
}

export interface Library {
  /** Total books in the library, including the ones not shown in the grid. */
  total: number;
  books: LibraryBook[];
  shelves: Shelf[];
  folders: FolderSummary[];
  tags: TagSummary[];
}

/** `relevance` (Best match) keeps the server's order of a library search. */
export type LibrarySort = 'relevance' | 'recent' | 'title' | 'author';

/** Edition facts the catalogue knows; publisher and year are not shown yet. */
export interface BookEdition {
  isbn: string | null;
  /** Every genre of the book, the main one first (F-EXP-06). */
  genres: string[];
  /** The book's themes from the catalogue's subjects, rarest first (F-EXP-06). */
  subjects: string[];
}

/** The reader's book club whose current round reads this book. */
export interface ReadingClubSummary {
  groupId: string;
  name: string;
  roundLabel: string;
  memberCount: number;
  deadlineLabel: string;
}

export interface BookDetail {
  /** The authors, e.g. "Terry Pratchett, Neil Gaiman"; empty when unknown. */
  tagline: string;
  /** The catalogue description; empty when there is none. */
  synopsis: string;
  edition: BookEdition;
  /** Up to 3 genres from the catalogue's subjects, the main one first (F-EXP-06). */
  genres: string[];
  club?: ReadingClubSummary;
  /**
   * #180: the reader's own added book while it is not public. The automatic checks' verdicts
   * are for admins, so the reader only sees "in review" or an admin's rejection.
   */
  moderation?: { state: 'in-review' } | { state: 'rejected'; reason: string | null };
}
