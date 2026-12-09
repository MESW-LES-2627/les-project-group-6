import crypto from 'node:crypto';
import { InvalidValueError } from '../../utils/errors.js';
import { Uuid } from '../../utils/uuid.js';
import { PageProgress } from '../reading-status/reading-state.js';

export class InvalidBookTitleError extends InvalidValueError {
  constructor() {
    super('Title is required');
  }
}

export class InvalidIsbnError extends InvalidValueError {
  constructor(raw: unknown) {
    super(`Invalid ISBN-13: ${String(raw)}`);
  }
}

export class InvalidPageCountError extends InvalidValueError {
  constructor(raw: unknown) {
    super(`Page count must be a positive integer, got ${String(raw)}`);
  }
}

/** The earliest year a reader can give for a book (#197). */
export const MIN_PUBLISHED_YEAR = 1000;

export class InvalidPublishedYearError extends InvalidValueError {
  constructor(raw: unknown) {
    super(
      `Year published must be a whole number from ${MIN_PUBLISHED_YEAR} to this year, got ${String(raw)}`,
    );
  }
}

export class BookId extends Uuid {
  declare private readonly brand: 'BookId';

  static of(raw: unknown): BookId {
    return new BookId(Uuid.parse(raw, 'book id'));
  }

  static generate(): BookId {
    return new BookId(crypto.randomUUID());
  }
}

export class BookTitle {
  private constructor(readonly value: string) {}

  static of(raw: unknown): BookTitle {
    const title = typeof raw === 'string' ? raw.trim() : '';
    if (title === '') throw new InvalidBookTitleError();
    return new BookTitle(title);
  }

  equals(other: BookTitle): boolean {
    return this.value === other.value;
  }
}

export class Isbn13 {
  private constructor(readonly value: string) {}

  // Accepts hyphens or spaces and checks the ISBN-13 check digit (weights 1 and 3).
  static of(raw: unknown): Isbn13 {
    if (typeof raw !== 'string') throw new InvalidIsbnError(raw);
    const digits = raw.replace(/[-\s]/g, '');
    if (!/^\d{13}$/.test(digits)) throw new InvalidIsbnError(raw);

    const sum = [...digits].reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
    if (sum % 10 !== 0) throw new InvalidIsbnError(raw);

    return new Isbn13(digits);
  }

  /**
   * The ISBN digits in a search query (hyphens and spaces removed), when it looks like a
   * whole or partly typed ISBN. Six digits minimum, so a year such as "1984" stays a title.
   */
  static prefixFrom(query: string): string | null {
    const digits = query.replace(/[-\s]/g, '');
    return /^\d{6,13}$/.test(digits) ? digits : null;
  }

  equals(other: Isbn13): boolean {
    return this.value === other.value;
  }
}

export class PageCount {
  private constructor(readonly value: number) {}

  static of(raw: unknown): PageCount {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 0) {
      throw new InvalidPageCountError(raw);
    }
    return new PageCount(raw);
  }

  equals(other: PageCount): boolean {
    return this.value === other.value;
  }
}

/** The year a book was first published: from 1000 to the current year. */
export class PublishedYear {
  private constructor(readonly value: number) {}

  static of(raw: unknown, now: Date = new Date()): PublishedYear {
    if (
      typeof raw !== 'number' ||
      !Number.isInteger(raw) ||
      raw < MIN_PUBLISHED_YEAR ||
      raw > now.getUTCFullYear()
    ) {
      throw new InvalidPublishedYearError(raw);
    }
    return new PublishedYear(raw);
  }

  /** The year, or null when `raw` is not a valid one: outside data must not drop a book. */
  static orNull(raw: unknown, now: Date = new Date()): number | null {
    try {
      return PublishedYear.of(raw, now).value;
    } catch {
      return null;
    }
  }
}

export interface NewBookProps {
  title: string;
  description?: string | null;
  isbn13?: string | null;
  pageCount?: number | null;
  coverUrl?: string | null;
  /** Year of first publication; used to order trending ties (#197). */
  publishedYear?: number | null;
  isCommunityAdded?: boolean;
  /** Author names as written; blanks and repeats are dropped. */
  authors?: readonly string[];
  /** Genres from the book's catalogue subjects, most frequent first (F-EXP-06). */
  genres?: readonly string[];
  /** Themes from the book's catalogue subjects (those with no genre), rarest first. */
  subjects?: readonly string[];
}

export interface BookState {
  id: BookId;
  title: BookTitle;
  description: string | null;
  isbn13: Isbn13 | null;
  pageCount: PageCount | null;
  coverUrl: string | null;
  publishedYear: number | null;
  isCommunityAdded: boolean;
  createdAt: Date;
  authors: readonly string[];
  /** Genres from the book's catalogue subjects, most frequent first; empty when unknown. */
  genres?: readonly string[];
  /** Themes from the book's catalogue subjects, rarest first; empty when unknown. */
  subjects?: readonly string[];
}

/** Trimmed author names, without blanks or repeats, in the order given. */
function authorNames(raw: readonly string[] | undefined): readonly string[] {
  return [...new Set((raw ?? []).map((name) => name.trim()).filter(Boolean))];
}

export class Book {
  readonly id: BookId;
  readonly title: BookTitle;
  readonly description: string | null;
  readonly isbn13: Isbn13 | null;
  readonly pageCount: PageCount | null;
  readonly coverUrl: string | null;
  readonly publishedYear: number | null;
  readonly isCommunityAdded: boolean;
  readonly createdAt: Date;
  readonly authors: readonly string[];
  readonly genres: readonly string[];
  readonly subjects: readonly string[];

  private constructor(state: BookState) {
    this.id = state.id;
    this.title = state.title;
    this.description = state.description;
    this.isbn13 = state.isbn13;
    this.pageCount = state.pageCount;
    this.coverUrl = state.coverUrl;
    this.publishedYear = state.publishedYear;
    this.isCommunityAdded = state.isCommunityAdded;
    this.createdAt = state.createdAt;
    this.authors = authorNames(state.authors);
    this.genres = [...new Set(state.genres ?? [])];
    this.subjects = [...new Set(state.subjects ?? [])];
  }

  /** Registers a new book: validates every field and generates its identity. */
  static create(props: NewBookProps): Book {
    return new Book({
      id: BookId.generate(),
      title: BookTitle.of(props.title),
      description: props.description?.trim() || null,
      isbn13: props.isbn13 ? Isbn13.of(props.isbn13) : null,
      pageCount: props.pageCount != null ? PageCount.of(props.pageCount) : null,
      coverUrl: props.coverUrl?.trim() || null,
      publishedYear:
        props.publishedYear != null ? PublishedYear.of(props.publishedYear).value : null,
      isCommunityAdded: props.isCommunityAdded ?? false,
      createdAt: new Date(),
      authors: authorNames(props.authors),
      genres: props.genres ?? [],
      subjects: props.subjects ?? [],
    });
  }

  /** Rebuilds a book that already exists (used by the repository). */
  static reconstitute(state: BookState): Book {
    return new Book(state);
  }

  /** The reader's progress in this book, bounded by its page count when known. */
  progressAt(page: unknown, field?: string): PageProgress {
    return PageProgress.of(page, this.pageCount, field);
  }
}
