import { Isbn13, PublishedYear } from './book.js';
import type { BookCatalog, CatalogBook, IsbnLookup } from './book-catalog.js';

const FIELDS =
  'title,author_name,isbn,number_of_pages_median,cover_i,first_sentence,first_publish_year,subject';

interface OpenLibraryDoc {
  title?: unknown;
  author_name?: unknown;
  isbn?: unknown;
  number_of_pages_median?: unknown;
  cover_i?: unknown;
  first_sentence?: unknown;
  first_publish_year?: unknown;
  subject?: unknown;
}

export interface OpenLibraryCatalogOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  logger?: Pick<Console, 'warn'>;
}

/**
 * Adapter: book search through https://openlibrary.org/dev/docs/api/search. It does not
 * cache; wrap it in `CachedBookCatalog` for that.
 */
export class OpenLibraryCatalog implements BookCatalog {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly logger: Pick<Console, 'warn'>;

  constructor(options: OpenLibraryCatalogOptions = {}) {
    this.baseUrl = (options.baseUrl ?? 'https://openlibrary.org').replace(/\/$/, '');
    this.timeoutMs = options.timeoutMs ?? 3000;
    this.fetchFn = options.fetchFn ?? fetch;
    this.logger = options.logger ?? console;
  }

  async search(query: string, limit: number): Promise<CatalogBook[]> {
    try {
      const params = new URLSearchParams({ q: query.trim(), limit: String(limit), fields: FIELDS });
      const response = await this.fetchFn(`${this.baseUrl}/search.json?${params}`, {
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { docs?: OpenLibraryDoc[] };
      return (body.docs ?? []).flatMap((doc) => toCatalogBook(doc) ?? []);
    } catch (error) {
      this.logger.warn(`Open Library search failed (${query.length} chars): ${String(error)}`);
      return [];
    }
  }

  async lookupIsbn(isbn: Isbn13): Promise<IsbnLookup> {
    try {
      const params = new URLSearchParams({ q: `isbn:${isbn.value}`, limit: '1', fields: FIELDS });
      const response = await this.fetchFn(`${this.baseUrl}/search.json?${params}`, {
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { docs?: OpenLibraryDoc[] };
      const doc = body.docs?.[0];
      const book = doc ? toCatalogBook(doc) : null;
      return book ? { status: 'found', book } : { status: 'not-found' };
    } catch (error) {
      this.logger.warn(`Open Library ISBN lookup failed: ${String(error)}`);
      return { status: 'unavailable' };
    }
  }

  /**
   * The first publish year of the book with this ISBN-13, or null when Open Library has no
   * valid one. Unlike `search` it throws when Open Library fails, so the backfill can tell a
   * failure (try again later) from a book with no year. Not cached: each ISBN is asked once.
   */
  async publishedYearOf(isbn13: string): Promise<number | null> {
    const params = new URLSearchParams({
      q: `isbn:${isbn13}`,
      fields: 'first_publish_year',
      limit: '1',
    });
    const response = await this.fetchFn(`${this.baseUrl}/search.json?${params}`, {
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.json()) as { docs?: OpenLibraryDoc[] };
    return PublishedYear.orNull(body.docs?.[0]?.first_publish_year);
  }

  /**
   * F-EXP-06: the subjects of the book with this ISBN-13, empty when Open Library has none.
   * Like `publishedYearOf` it throws when Open Library fails, for the subject backfill.
   */
  async subjectsOf(isbn13: string): Promise<string[]> {
    const params = new URLSearchParams({ q: `isbn:${isbn13}`, fields: 'subject', limit: '1' });
    const response = await this.fetchFn(`${this.baseUrl}/search.json?${params}`, {
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.json()) as { docs?: OpenLibraryDoc[] };
    return strings(body.docs?.[0]?.subject);
  }
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function toCatalogBook(doc: OpenLibraryDoc): CatalogBook | null {
  const title = typeof doc.title === 'string' ? doc.title.trim() : '';
  const isbn13 = firstIsbn13(doc.isbn);
  if (!title || !isbn13) return null;

  const pages = doc.number_of_pages_median;
  const sentence = Array.isArray(doc.first_sentence) ? doc.first_sentence[0] : null;
  return {
    title,
    isbn13,
    authors: strings(doc.author_name),
    description: typeof sentence === 'string' ? sentence : null,
    pageCount: typeof pages === 'number' && Number.isInteger(pages) && pages > 0 ? pages : null,
    // Cover-id URLs are not rate limited; ISBN and OLID cover URLs are.
    coverUrl:
      typeof doc.cover_i === 'number'
        ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
        : null,
    publishedYear: PublishedYear.orNull(doc.first_publish_year),
    subjects: strings(doc.subject),
  };
}

function firstIsbn13(isbns: unknown): string | null {
  if (!Array.isArray(isbns)) return null;
  for (const raw of isbns) {
    try {
      if (typeof raw === 'string' && raw.replace(/[-\s]/g, '').length === 13) {
        return Isbn13.of(raw).value;
      }
    } catch {
      // Bad check digit: try the next one.
    }
  }
  return null;
}
