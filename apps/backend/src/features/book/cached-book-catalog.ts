import { LRUCache } from 'lru-cache';
import type { Isbn13 } from './book.js';
import type { BookCatalog, CatalogBook, IsbnLookup } from './book-catalog.js';
import type { QueryCache } from './query-cache.js';

const ONE_HOUR_MS = 60 * 60 * 1000;

/**
 * Decorator: adds a cache to any `BookCatalog`, so the adapter behind it only talks to
 * its catalogue. Same queries (ignoring case and outer spaces) are answered from the
 * cache for an hour.
 *
 * An empty answer is not cached: the port never throws, so an empty list may be a
 * catalogue that is down, and the next search should try again.
 */
export class CachedBookCatalog implements BookCatalog {
  constructor(
    private readonly inner: BookCatalog,
    private readonly cache: QueryCache<CatalogBook[]> = new LRUCache<string, CatalogBook[]>({
      max: 500,
      ttl: ONE_HOUR_MS,
    }),
    private readonly lookups: QueryCache<IsbnLookup> = new LRUCache<string, IsbnLookup>({
      max: 500,
      ttl: ONE_HOUR_MS,
    }),
  ) {}

  async search(query: string, limit: number): Promise<CatalogBook[]> {
    const key = `${limit}:${query.trim().toLowerCase()}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const found = await this.inner.search(query, limit);
    if (found.length > 0) this.cache.set(key, found);
    return found;
  }

  /** `unavailable` is not cached, so a catalogue that comes back is asked again. */
  async lookupIsbn(isbn: Isbn13): Promise<IsbnLookup> {
    const cached = this.lookups.get(isbn.value);
    if (cached) return cached;

    const found = await this.inner.lookupIsbn(isbn);
    if (found.status !== 'unavailable') this.lookups.set(isbn.value, found);
    return found;
  }
}
