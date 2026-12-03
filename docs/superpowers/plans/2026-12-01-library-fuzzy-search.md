# Library fuzzy search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The library search tolerates typos the same way Explore does: "hary poter" finds Harry Potter, "rowlin" finds the reader's Rowling books, and the best match shows first.

**Architecture:** The `pg_trgm` matching rules of book search move from `book-repository.ts` to `database/text-search.ts`, together with one builder (`bookMatch`) that returns the matching book ids and the best-match order. `DrizzleBookRepository.search` and `DrizzleLibraryQuery.forUser(userId, { status, q })` both use it, so the two searches cannot drift apart. `GET /me/library?q=` passes the text on. `LibraryView` still loads the whole library once, then waits 300 ms after the last keystroke, asks the server for `?q=`, aborts the older request, and shows a **Best match** sort that keeps the server's order.

**Tech Stack:** Postgres 17 (`pg_trgm`, `unaccent`, migration 0009), Drizzle ORM 0.45, Express 5, `node:test`; Vue 3, Vitest + @vue/test-utils.

**Spec:** [2026-12-01-library-fuzzy-search-design.md](../specs/2026-12-01-library-fuzzy-search-design.md) · **Story:** [#201](https://github.com/MESW-LES-2627/les-project-group-6/issues/201)

---

## Facts the engineer needs

- Use Node 24 (`.nvmrc`). Backend commands run from `apps/backend`, frontend commands from `apps/frontend`.
- **Database safety.** `apps/backend/.env` points at a remote database and the integration tests truncate tables. Always pass a local database on the command line:

  ```bash
  export LOCAL_DB=postgresql://postgres:password123@localhost:5432/bookmarked_test_201
  DATABASE_URL=$LOCAL_DB DATABASE_URL_TEST=$LOCAL_DB pnpm exec tsx --test --test-concurrency=1 tests/integration/library-query.test.ts
  ```

- Several integration files share one database, so run them with `--test-concurrency=1` (as `pnpm test` does); in parallel they truncate each other's tables.
- `word_similarity` scores measured on the local Postgres 17 (query → folded text):

  | Query | Text | Score |
  | --- | --- | --- |
  | `hary poter` | `harry potter and the philosopher's stone` | 0.600 |
  | `rowlin` | `j.k. rowling` | 0.857 |
  | `rowlin` | `harry potter and the philosopher's stone` | 0 |
  | `hary poter` | `the hobbit` | 0.091 |

- With the threshold at 0.5, "hary poter" matches, so the typo case lost in `3f22111` can come back to `book-repository.test.ts`.
- `getUserLibrary()` is called with no argument by Home, Profile, Book detail and the session timer; an options object keeps those calls valid.
- Frontend debounce tests fake only `setTimeout`/`clearTimeout`, because `flushPromises` relies on `setImmediate` (same as `ExploreView.spec.ts`).
- Commits: conventional, lowercase, imperative, no AI trailer.

## File map

| File | Change |
| --- | --- |
| `apps/backend/src/database/text-search.ts` | New: shared matching rules and `bookMatch` |
| `apps/backend/src/features/book/book-repository.ts` | `search` uses `text-search.ts` |
| `apps/backend/tests/integration/book-repository.test.ts` | Restore the "hary poter" case |
| `apps/backend/src/features/library/library-query.ts` | `forUser(userId, { status, q })` |
| `apps/backend/src/features/library/library-routes.ts` | Reads `?q=` |
| `apps/backend/tests/integration/library-query.test.ts` | New |
| `apps/backend/tests/integration/reading-status-api.test.ts` | `?q=` route case |
| `apps/frontend/src/services/api.ts` (+ `__tests__/api.spec.ts`) | `getUserLibrary({ status, q, signal })` |
| `apps/frontend/src/types/library.ts`, `utils/library.ts` (+ `utils/__tests__/library.spec.ts`) | `'relevance'` sort |
| `apps/frontend/src/views/LibraryView.vue` (+ `__tests__/LibraryView.spec.ts`) | Debounced server search, Best match |
| `docs/architecture/api_routes.md`, `docs/iterations/3/log.md`, `docs/iterations/3/LLM_LOG.md` | Docs |

---

### Task 1: Shared matching rules in `database/text-search.ts`

**Files:**
- Create: `apps/backend/src/database/text-search.ts`
- Modify: `apps/backend/src/features/book/book-repository.ts`
- Test: `apps/backend/tests/integration/book-repository.test.ts`

- [ ] **Step 1: Restore the typo case (should already pass; it guards the refactor)**

In `book-repository.test.ts`, `finds a title despite a typo`:

```ts
      assert.deepEqual(titles(await repo.search('hary poter', 20)), [
        "Harry Potter and the Philosopher's Stone",
      ]);
```

- [ ] **Step 2: Run the book repository tests**

Run: `DATABASE_URL=$LOCAL_DB DATABASE_URL_TEST=$LOCAL_DB pnpm exec tsx --test --test-concurrency=1 tests/integration/book-repository.test.ts`
Expected: 23 pass.

- [ ] **Step 3: Create `text-search.ts`**

Move `TRIGRAM_MIN_LENGTH`, `WORD_SIMILARITY_THRESHOLD` (comment back to "hary poter"), `escapeLike`, `nextPrefix`, `isbnStartsWith` and `folded` unchanged, and add:

```ts
type Transaction = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

/** Runs `fn` in a transaction where `<%` uses WORD_SIMILARITY_THRESHOLD. */
export function withWordSimilarityThreshold<T>(
  db: NodePgDatabase,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    // `true` scopes the setting to this transaction. If `db` is ever an outer transaction,
    // the setting persists for all of it.
    await tx.execute(
      sql`select set_config('pg_trgm.word_similarity_threshold', ${String(WORD_SIMILARITY_THRESHOLD)}, true)`,
    );
    return fn(tx);
  });
}

export interface BookMatch {
  /** A subquery of the ids of the matching books, for `<book id> in (...)`. */
  ids: SQL;
  /** Best first: ISBN, title starting with the text, closest title or author, then title. */
  order: SQL[];
}

/** F-EXP-01: books whose title, author or ISBN matches `text` (already trimmed, not blank). */
export function bookMatch(text: string): BookMatch { /* the body of today's search, unchanged */ }
```

- [ ] **Step 4: Use it in `DrizzleBookRepository.search`**

```ts
  async search(query: string, limit: number): Promise<Book[]> {
    const text = query.trim();
    if (!text || limit <= 0) return [];

    const { ids, order } = bookMatch(text);
    return withWordSimilarityThreshold(this.db, async (tx) => {
      const rows = await tx
        .select()
        .from(books)
        .where(sql`${books.id} in (${ids})`)
        .orderBy(...order)
        .limit(limit);
      return withAuthors(tx, rows);
    });
  }
```

`saveWithAuthors` imports `folded` from the new file.

- [ ] **Step 5: Run the book tests again**

Run: `DATABASE_URL=$LOCAL_DB DATABASE_URL_TEST=$LOCAL_DB pnpm exec tsx --test --test-concurrency=1 tests/integration/book-repository.test.ts tests/integration/book-api.test.ts`
Expected: all pass, unchanged.

- [ ] **Step 6: Commit**

`refactor: share book matching rules in text-search module`

---

### Task 2: `LibraryQuery.forUser(userId, { status, q })`

**Files:**
- Create: `apps/backend/tests/integration/library-query.test.ts`
- Modify: `apps/backend/src/features/library/library-query.ts`, `library-routes.ts` (new signature only)

- [ ] **Step 1: Write the failing tests**

```ts
// @req F-LIB-01 F-EXP-01
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Book } from '../../src/features/book/book.js';
import {
  DrizzleLibraryQuery,
  type LibraryItemView,
} from '../../src/features/library/library-query.js';
import type { ReadingStatusType } from '../../src/features/reading-status/reading-state.js';
import { UserId } from '../../src/features/user/user.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const READER = 'c3eebc99-9c0b-4ef8-bb6d-6bb9bd380a31';
const OTHER = 'c3eebc99-9c0b-4ef8-bb6d-6bb9bd380a32';
const STONE = "Harry Potter and the Philosopher's Stone";
const CHAMBER = 'Harry Potter and the Chamber of Secrets';

describe('DrizzleLibraryQuery search', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const books = new DrizzleBookRepository(db);
  const library = new DrizzleLibraryQuery(db);

  async function addBook(title: string, authors: string[] = [], isbn13?: string) {
    return books.saveWithAuthors(Book.create({ title, isbn13 }), authors);
  }

  async function shelve(userId: string, book: Book, status: ReadingStatusType = 'not-started') {
    await pool.query('INSERT INTO reading_status (user_id, book_id, status) VALUES ($1, $2, $3)', [
      userId,
      book.id.value,
      status,
    ]);
  }

  const search = (q: string, status?: ReadingStatusType) =>
    library.forUser(UserId.of(READER), { q, status });
  const titles = (items: LibraryItemView[]) => items.map((item) => item.book.title);

  beforeEach(async () => {
    await truncateTables(pool, ['users', 'books', 'authors']);
    for (const [id, name] of [
      [READER, 'reader'],
      [OTHER, 'other'],
    ]) {
      await pool.query(
        'INSERT INTO users (id, email, username, display_name) VALUES ($1, $2, $3, $4)',
        [id, `${name}@example.com`, name, name],
      );
    }
  });

  after(async () => {
    await truncateTables(pool, ['users', 'books', 'authors']);
    await pool.end();
  });

  test('finds a title despite a typo', async () => {
    await shelve(READER, await addBook(STONE, ['J.K. Rowling']));
    await shelve(READER, await addBook('Dune', ['Frank Herbert']));

    assert.deepEqual(titles(await search('hary poter')), [STONE]);
  });

  test("finds the reader's books by an author despite a missing letter", async () => {
    await shelve(READER, await addBook(STONE, ['J.K. Rowling']));
    await shelve(READER, await addBook(CHAMBER, ['J.K. Rowling']));
    await shelve(READER, await addBook('Dune', ['Frank Herbert']));

    assert.deepEqual(titles(await search('rowlin')), [CHAMBER, STONE]);
  });

  test("never shows another reader's books", async () => {
    await shelve(READER, await addBook(STONE, ['J.K. Rowling']));
    await shelve(OTHER, await addBook(CHAMBER, ['J.K. Rowling']));

    assert.deepEqual(titles(await search('harry potter')), [STONE]);
  });

  test('combines the status filter with the query', async () => {
    await shelve(READER, await addBook(STONE), 'finished');
    await shelve(READER, await addBook(CHAMBER), 'in-progress');

    assert.deepEqual(titles(await search('harry potter', 'finished')), [STONE]);
  });

  test('ranks the best match first', async () => {
    for (const title of ['The Dunes of Mars', 'Dune Messiah', 'Dune']) {
      await shelve(READER, await addBook(title));
    }

    assert.deepEqual(titles(await search('dune')), ['Dune', 'Dune Messiah', 'The Dunes of Mars']);
  });

  test('matches only prefixes of titles and author words under 3 characters', async () => {
    await shelve(READER, await addBook('Dune'));
    await shelve(READER, await addBook('The Dunes of Mars'));
    await shelve(READER, await addBook('Blindness', ['José Saramago']));

    assert.deepEqual(titles(await search('du')), ['Dune']);
    assert.deepEqual(titles(await search('sa')), ['Blindness']);
  });

  test('matches an ISBN prefix', async () => {
    await shelve(READER, await addBook('Dune', [], '9780441172719'));
    await shelve(READER, await addBook('1984', [], '9780451524935'));

    assert.deepEqual(titles(await search('978-0-441')), ['Dune']);
  });

  test('returns the whole library for a blank query', async () => {
    await shelve(READER, await addBook('Dune'));
    await shelve(READER, await addBook('Emma'));

    assert.deepEqual(titles(await search('   ')).sort(), ['Dune', 'Emma']);
  });
});
```

- [ ] **Step 2: Run and see it fail**

Run: `DATABASE_URL=$LOCAL_DB DATABASE_URL_TEST=$LOCAL_DB pnpm exec tsx --test --test-concurrency=1 tests/integration/library-query.test.ts`
Expected: FAIL (typecheck passes through tsx; the `{ q, status }` object is read as a status, so every search returns no rows or the whole library).

- [ ] **Step 3: Implement**

```ts
const MAX_QUERY_LENGTH = 100;

export interface LibraryFilter {
  status?: ReadingStatusType;
  /** Title, author or ISBN, matched like book search (F-EXP-01); best match first. */
  q?: string;
}

export interface LibraryQuery {
  forUser(userId: UserId, filter?: LibraryFilter): Promise<LibraryItemView[]>;
}
```

In `forUser`: trim and cut `q`; when it is not blank, add `${readingStatus.bookId} in (${match.ids})` to the conditions, order by `match.order`, and run the select inside `withWordSimilarityThreshold`. With a blank query keep today's query. In `library-routes.ts` call `forUser(id, { status })` for now.

- [ ] **Step 4: Run and see it pass**, then the other library integration files (`reading-status-api`, `library-folder-api`, `library-tag-api`).

- [ ] **Step 5: Commit** `feat: search the reader's library with fuzzy matching`

---

### Task 3: `GET /me/library?q=`

**Files:** Modify `apps/backend/src/features/library/library-routes.ts`; Test `apps/backend/tests/integration/reading-status-api.test.ts`

- [ ] **Step 1: Failing test**

```ts
  test('GET /me/library?q= returns only the books that match', async () => {
    await withApp(app, async (baseUrl) => {
      await send(baseUrl, 'PUT', '/reading-status', { bookId: book.id.value, status: 'finished' });

      const get = async (q: string) => {
        const response = await fetch(`${baseUrl}/me/library?q=${encodeURIComponent(q)}`, {
          headers: authHeader(USER_ID),
        });
        assert.strictEqual(response.status, 200);
        return ((await response.json()) as Array<{ book: { title: string } }>).map(
          (item) => item.book.title,
        );
      };

      assert.deepStrictEqual(await get('circ'), ['Circe']);
      assert.deepStrictEqual(await get('dune'), []);
    });
  });
```

- [ ] **Step 2: Run, see `dune` return Circe (FAIL)**
- [ ] **Step 3: Implement** `const q = typeof req.query.q === 'string' ? req.query.q : undefined;` and pass `{ status, q }`.
- [ ] **Step 4: Run, see it pass.** Update `docs/architecture/api_routes.md` (`GET /me/library?status=&q=`).
- [ ] **Step 5: Commit** `feat: accept a search query on get /me/library`

---

### Task 4: `getUserLibrary({ status, q, signal })`

**Files:** Modify `apps/frontend/src/services/api.ts`; Test `apps/frontend/src/services/__tests__/api.spec.ts`

- [ ] **Step 1: Failing tests** in the `endpoints` table:

```ts
  {
    name: 'getUserLibrary filtered',
    call: () => api.getUserLibrary({ status: 'in-progress' }),
    method: 'GET',
    url: '/api/me/library?status=in-progress',
    error: 'Failed to load user library: HTTP 500',
  },
  {
    name: 'getUserLibrary searched',
    call: () => api.getUserLibrary({ status: 'finished', q: ' hary poter ' }),
    method: 'GET',
    url: '/api/me/library?status=finished&q=hary%20poter',
    error: 'Failed to load user library: HTTP 500',
  },
```

and one test that the caller's `signal` reaches `fetch`.

- [ ] **Step 2: Run** `pnpm exec vitest run src/services/__tests__/api.spec.ts`, see them fail.
- [ ] **Step 3: Implement**

```ts
export interface LibraryRequest {
  status?: ReadingStatus;
  /** F-LIB-01: title, author or ISBN; the server matches it like book search. */
  q?: string;
  signal?: AbortSignal;
}

export async function getUserLibrary({ status, q, signal }: LibraryRequest = {}): Promise<ApiLibraryItem[]> {
  const text = q?.trim();
  const params = [
    status ? `status=${encodeURIComponent(status)}` : '',
    text ? `q=${encodeURIComponent(text)}` : '',
  ].filter(Boolean);
  const response = await apiFetch(`/me/library${params.length ? `?${params.join('&')}` : ''}`, { signal });
  ...
}
```

- [ ] **Step 4: Run, see them pass.** **Step 5: Commit** `feat: send the library search text to the api`

---

### Task 5: `'relevance'` sort

**Files:** Modify `apps/frontend/src/types/library.ts`, `apps/frontend/src/utils/library.ts`; Create `apps/frontend/src/utils/__tests__/library.spec.ts`

- [ ] **Step 1: Failing test**

```ts
// @req F-LIB-01
import { describe, expect, it } from 'vitest';
import type { LibraryBook } from '@/types/library';
import { sortBooks } from '../library';

const book = (title: string, author: string, updatedAt: string) =>
  ({ id: title, title, author, updatedAt }) as LibraryBook;

const BOOKS = [
  book('Emma', 'Jane Austen', '2026-11-01'),
  book('Circe', 'Madeline Miller', '2026-11-03'),
  book('Dune', 'Frank Herbert', '2026-11-02'),
];
const titles = (books: LibraryBook[]) => books.map((b) => b.title);

describe('sortBooks', () => {
  it('sorts by title, author or most recent update', () => {
    expect(titles(sortBooks(BOOKS, 'title'))).toEqual(['Circe', 'Dune', 'Emma']);
    expect(titles(sortBooks(BOOKS, 'author'))).toEqual(['Dune', 'Emma', 'Circe']);
    expect(titles(sortBooks(BOOKS, 'recent'))).toEqual(['Circe', 'Dune', 'Emma']);
  });

  it('keeps the given order for best match, in a copy', () => {
    const sorted = sortBooks(BOOKS, 'relevance');
    expect(titles(sorted)).toEqual(['Emma', 'Circe', 'Dune']);
    expect(sorted).not.toBe(BOOKS);
  });
});
```

- [ ] **Step 2: Run, see the type error / wrong order.**
- [ ] **Step 3: Implement** `LibrarySort = 'relevance' | 'recent' | 'title' | 'author'`; `if (sort === 'relevance') return [...books];`
- [ ] **Step 4: Run, pass.** **Step 5: Commit** `feat: add a best match sort to the library`

---

### Task 6: Debounced server search in `LibraryView`

**Files:** Modify `apps/frontend/src/views/LibraryView.vue`; Test `apps/frontend/src/views/__tests__/LibraryView.spec.ts`

- [ ] **Step 1: Failing tests.** Replace `searches by title and shows everything again` with a `describe('searching')` block that fakes `setTimeout`/`clearTimeout`:

  - typing `pir` then `piran` calls `getUserLibrary` with `{ q: 'piran', signal }` only after 300 ms; the server's results replace the list; **View all** clears the search and shows the 6 books again;
  - a newer search aborts the older request and its late results are ignored;
  - with `Title A–Z` selected, typing adds **Best match**, selects it and keeps the server's order (`The Midnight Library`, `Emma`); clearing the text removes the option and restores `title`;
  - the **Finished** tab applies on top of the results;
  - a failed search shows `We could not search your library. Showing all your books.` and the 6 books.

- [ ] **Step 2: Run** `pnpm exec vitest run src/views/__tests__/LibraryView.spec.ts`, see them fail.
- [ ] **Step 3: Implement**

  - `searchResults = ref<LibraryBook[] | null>(null)`, `searchError`, `query = computed(() => search.value.trim())`;
  - `watch(query)`: when a query starts, remember the sort and select `'relevance'`; when it is cleared, abort, drop the results and the error, and restore the remembered sort if `'relevance'` is still selected; otherwise restart a 300 ms timer that calls `runSearch`;
  - `runSearch` aborts the previous `AbortController`, ignores stale answers by id, and on failure keeps `searchResults = null` (the full library) with the error line;
  - `books` filters `searchResults ?? rawBooks` by status, folder, tag and genre (the old substring filter goes away: it would hide fuzzy matches);
  - `<option v-if="query" value="relevance">Best match</option>` first in the sort menu;
  - after adding a book, rerun the search if there is one; deleting a folder also updates the results; `onBeforeUnmount` clears the timer and aborts.

- [ ] **Step 4: Run** the view specs (`LibraryView.spec.ts`, `LibraryView.api.spec.ts`), pass.
- [ ] **Step 5: Commit** `feat: search the library on the server while typing`

---

### Task 7: Verify and document

- [ ] Backend: `DATABASE_URL=$LOCAL_DB DATABASE_URL_TEST=$LOCAL_DB pnpm -s test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, and `pnpm exec prettier --check .` (root `format:check`).
- [ ] Frontend: `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm build-only`. No Playwright (it writes to the shared database).
- [ ] Add the entries to `docs/iterations/3/log.md` (Status, Log) and `docs/iterations/3/LLM_LOG.md`; commit `docs: log library fuzzy search in iteration 3`; push the branch.
