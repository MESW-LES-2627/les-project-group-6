# Trending Order Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rank **Trending this month** by how many readers added a book in the last 30 days, with ties going to the most recently published book, then books with no year, then title (story #197).

**Architecture:** A nullable `books.published_year` (smallint) is filled from Open Library's `first_publish_year`, from an optional field on the "Add this book" form, and once for existing books by a backfill script. `ReadingProgressQuery.mostAdded` keeps its signature but returns every book tied at the last place (`FETCH FIRST n ROWS WITH TIES`). `ExploreService` asks it for a 30-day window, loads the books and sorts by readers, year (newest first, `null` last) and title, then keeps 10. The reading-status module never reads `books`.

**Tech Stack:** Express 5, Drizzle ORM and Postgres, `node:test` (backend); Vue 3 and Vitest with `@vue/test-utils` (frontend).

**Spec:** [`docs/superpowers/specs/2026-12-01-trending-order-design.md`](../specs/2026-12-01-trending-order-design.md)

**Running things:**

- Every backend test and database command sets both variables to the local test database (the `.env` file points at a remote database, and integration tests truncate tables):
  `DATABASE_URL=postgresql://postgres:password123@localhost:5432/bookmarked_test_197 DATABASE_URL_TEST=postgresql://postgres:password123@localhost:5432/bookmarked_test_197 pnpm -s test` (from `apps/backend`). Below, `$LOCAL_DB` stands for those two assignments.
- One backend file: `$LOCAL_DB pnpm exec tsx --test tests/unit/explore-service.test.ts`.
- Frontend tests: `pnpm --filter @bookmarked/frontend test`.
- Never run the backfill against a real database, and never call Open Library in tests.

---

## File map

| File | Change |
|---|---|
| `apps/backend/src/database/schema.ts`, `schema.sql`, `migrations/0016_book_published_year.sql` (+ snapshot, journal) | `books.published_year` |
| `apps/backend/src/features/book/book.ts` | `PublishedYear`, `Book.publishedYear` |
| `apps/backend/src/features/book/book-repository.ts`, `tests/helpers/in-memory-repositories.ts` | save and load the year |
| `apps/backend/src/features/book/book-dto.ts`, `src/features/library/library-query.ts` | `publishedYear` on the wire |
| `apps/backend/src/features/book/book-routes.ts` | `POST /book` accepts `publishedYear` |
| `apps/backend/src/features/book/book-catalog.ts`, `open-library-catalog.ts`, `book-service.ts` | `first_publish_year`, imported with the book; `publishedYearOf(isbn)` |
| `apps/backend/src/features/reading-status/reading-progress-query.ts` | `WITH TIES` |
| `apps/backend/src/features/explore/explore-service.ts` | 30-day window and tie-break |
| `apps/backend/src/features/book/published-year-backfill.ts` | new: backfill logic and its Drizzle store |
| `apps/backend/src/database/backfill-published-years.ts`, `package.json` | new: `db:backfill-years` entry point |
| `apps/frontend/src/services/api.ts` | `ApiBook.publishedYear`, `NewBookPayload.publishedYear` |
| `apps/frontend/src/components/explore/AddBookForm.vue` | **Year published** field |
| `apps/frontend/src/views/ExploreView.vue` | **Trending this month** |
| `docs/architecture/api_routes.md`, `README.md`, `docs/iterations/3/log.md`, `docs/iterations/3/LLM_LOG.md` | docs |

---

### Task 1: `books.published_year` (migration 0016)

**Files:**
- Modify: `apps/backend/src/database/schema.ts` (the `books` table, `smallint` import)
- Modify: `apps/backend/src/database/schema.sql` (`CREATE TABLE books`)
- Create: `apps/backend/src/database/migrations/0016_book_published_year.sql` (generated)

- [ ] **Step 1: Add the column to the Drizzle schema.** Import `smallint` from `drizzle-orm/pg-core` and, in `books` after `coverUrl`:

```ts
    // Year of first publication (Open Library's first_publish_year); breaks trending ties (#197).
    publishedYear: smallint('published_year'),
```

- [ ] **Step 2: Generate the migration.** `drizzle-kit generate` only diffs snapshots, but the URL is set anyway:

Run: `cd apps/backend && DATABASE_URL=postgresql://postgres:password123@localhost:5432/bookmarked_test_197 pnpm exec drizzle-kit generate --name book_published_year`
Expected: `migrations/0016_book_published_year.sql` containing `ALTER TABLE "books" ADD COLUMN "published_year" smallint;`, a `0016_snapshot.json` and a journal entry.

- [ ] **Step 3: Mirror it in `schema.sql`.** After `cover_url TEXT,` add `published_year SMALLINT,`.

- [ ] **Step 4: Apply it to the local database.**

Run: `DATABASE_URL=postgresql://postgres:password123@localhost:5432/bookmarked_test_197 pnpm -s db:migrate`
Expected: `Migrations applied successfully!`

- [ ] **Step 5: Commit.** `db: add published year to books`

---

### Task 2: `Book.publishedYear`

**Files:**
- Modify: `apps/backend/src/features/book/book.ts`
- Test: `apps/backend/tests/unit/book.test.ts`

- [ ] **Step 1: Write the failing test.** Add to `book.test.ts` (import `InvalidPublishedYearError`):

```ts
  test('create keeps a publication year from 1000 to the current year', () => {
    const thisYear = new Date().getUTCFullYear();
    assert.strictEqual(Book.create({ title: 'Dune', publishedYear: 1965 }).publishedYear, 1965);
    assert.strictEqual(Book.create({ title: 'New', publishedYear: thisYear }).publishedYear, thisYear);
    assert.strictEqual(Book.create({ title: 'Old', publishedYear: 1000 }).publishedYear, 1000);
    assert.strictEqual(Book.create({ title: 'Unknown' }).publishedYear, null);
    assert.strictEqual(Book.create({ title: 'Unknown', publishedYear: null }).publishedYear, null);
  });

  test('create refuses a publication year out of range or not a whole number', () => {
    const nextYear = new Date().getUTCFullYear() + 1;
    for (const year of [999, nextYear, 1965.5, 'abc', '1965']) {
      assert.throws(
        () => Book.create({ title: 'Dune', publishedYear: year as number }),
        InvalidPublishedYearError,
      );
    }
  });
```

- [ ] **Step 2: Run it and see it fail.** `pnpm exec tsx --test tests/unit/book.test.ts` → fails (`InvalidPublishedYearError` is not exported).

- [ ] **Step 3: Implement.** In `book.ts`:

```ts
export const MIN_PUBLISHED_YEAR = 1000;

export class InvalidPublishedYearError extends InvalidValueError {
  constructor(raw: unknown) {
    super(`Year published must be a whole number from ${MIN_PUBLISHED_YEAR} to this year, got ${String(raw)}`);
  }
}

/** Year a book was first published: 1000 up to the current year. */
export class PublishedYear {
  private constructor(readonly value: number) {}

  static of(raw: unknown, now: Date = new Date()): PublishedYear {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < MIN_PUBLISHED_YEAR || raw > now.getUTCFullYear()) {
      throw new InvalidPublishedYearError(raw);
    }
    return new PublishedYear(raw);
  }

  /** The year, or null when `raw` is not a valid one (outside data that must not fail). */
  static orNull(raw: unknown, now: Date = new Date()): number | null { ... }
}
```

Add `publishedYear?: number | null` to `NewBookProps`, `publishedYear: number | null` to `BookState` and `Book`, and in `create`: `publishedYear: props.publishedYear != null ? PublishedYear.of(props.publishedYear).value : null`.

- [ ] **Step 4: Run it and see it pass.** Same command → pass. `pnpm -s typecheck` shows the repository mapper still needs the field (fixed in Task 3).

- [ ] **Step 5: Commit together with Task 3** (the repository must compile).

---

### Task 3: Save, load and send the year

**Files:**
- Modify: `apps/backend/src/features/book/book-repository.ts` (`toDomain`, `toRow`, `save`)
- Modify: `apps/backend/src/features/book/book-dto.ts`, `apps/backend/src/features/library/library-query.ts`
- Test: `apps/backend/tests/integration/book-repository.test.ts`

- [ ] **Step 1: Write the failing test.** In `saves and finds book by ID`, create the book with `publishedYear: 1965` and add `assert.strictEqual(found.publishedYear, 1965);`. Add a test that `save` updates the year of an existing book (save without year, `Book.reconstitute({ ...state, publishedYear: 1965 })`, save again, read back 1965).

- [ ] **Step 2: Run it and see it fail.** `$LOCAL_DB pnpm exec tsx --test tests/integration/book-repository.test.ts` → `null !== 1965`.

- [ ] **Step 3: Implement.** `toDomain`: `publishedYear: row.publishedYear`. `toRow`: `publishedYear: book.publishedYear`. `save` conflict set: `publishedYear: row.publishedYear`. `BookDto.publishedYear: number | null` set from `book.publishedYear`. `LibraryBookView.publishedYear` from `row.book.publishedYear`.

- [ ] **Step 4: Run it and see it pass**, plus `pnpm -s typecheck`.

- [ ] **Step 5: Commit.** `feat(book): store the publication year of a book`

---

### Task 4: `POST /book` accepts `publishedYear`

**Files:**
- Modify: `apps/backend/src/features/book/book-routes.ts`
- Test: `apps/backend/tests/integration/book-api.test.ts` (tag becomes `// @req F-EXP-01 F-BOOK-01 F-BOOK-02 F-EXP-04`)

- [ ] **Step 1: Write the failing tests.**

```ts
  test('POST /book saves the year published', async () => {
    await withApp(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/book`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ title: 'Dune', publishedYear: 1965 }),
      });
      assert.strictEqual(response.status, 201);
      const data = (await response.json()) as { id: string; publishedYear: number | null };
      assert.strictEqual(data.publishedYear, 1965);
      assert.strictEqual((await bookRepository.findById(BookId.of(data.id)))?.publishedYear, 1965);
    });
  });

  test('POST /book returns 400 for a year before 1000, after this year or not a number', async () => {
    const nextYear = new Date().getUTCFullYear() + 1;
    await withApp(app, async (baseUrl) => {
      for (const publishedYear of [999, nextYear, 'abc']) {
        const response = await fetch(`${baseUrl}/book`, {
          method: 'POST',
          headers: json,
          body: JSON.stringify({ title: 'Dune', publishedYear }),
        });
        assert.strictEqual(response.status, 400, `year ${publishedYear}`);
        const data = (await response.json()) as { error: string };
        assert.match(data.error, /Year published/);
      }
    });
  });
```

- [ ] **Step 2: Run them and see them fail** (`publishedYear` is `undefined`, invalid years answer 201).

- [ ] **Step 3: Implement.** Read `publishedYear` from the body and pass it as is (`publishedYear: publishedYear ?? null`); `Book.create` validates it.

- [ ] **Step 4: Run them and see them pass.**

- [ ] **Step 5: Commit.** `feat(book): accept the year published when adding a book`

---

### Task 5: Year from Open Library search

**Files:**
- Modify: `apps/backend/src/features/book/book-catalog.ts`, `open-library-catalog.ts`, `book-service.ts`
- Test: `apps/backend/tests/unit/open-library-catalog.test.ts`, `tests/unit/book-service.test.ts`

- [ ] **Step 1: Write the failing tests.** In the catalog test add `first_publish_year: 1965` to `DUNE_DOC` and `publishedYear: 1965` to the expected book; add `publishedYear: null` to the "Bare" book, plus a doc with `first_publish_year: 'soon'` and one with `999` mapped to `null`; assert the URL `fields` contains `first_publish_year`. In the book-service test, a fake catalogue hit with `publishedYear: 1965` is imported with that year.

- [ ] **Step 2: Run them and see them fail.**

- [ ] **Step 3: Implement.** `CatalogBook.publishedYear: number | null`; add `first_publish_year` to `FIELDS` and `OpenLibraryDoc`; map with `PublishedYear.orNull(doc.first_publish_year)` so a bad year never drops the book; `importBook` passes `publishedYear: found.publishedYear`.

- [ ] **Step 4: Run them and see them pass.**

- [ ] **Step 5: Commit.** `feat(book): import the first publish year from open library`

---

### Task 6: `mostAdded` keeps every book tied at the last place

**Files:**
- Modify: `apps/backend/src/features/reading-status/reading-progress-query.ts`
- Test: `apps/backend/tests/integration/reading-progress-query.test.ts`

- [ ] **Step 1: Write the failing tests.** Use a 30-day window `FROM = 2026-10-09T00:00:00Z`, `TO = 2026-11-08T00:00:00Z`; add a third book. Replace "caps the list" with:

```ts
  test('counts additions in a 30-day window, from inclusive and to exclusive', async () => {
    await added(ANA, emma, '2026-10-09T00:00:00Z'); // first instant: counted
    await added(BEN, emma, '2026-11-07T23:59:59Z');
    await added(CAL, dune, '2026-10-08T23:59:59Z'); // a day too old
    await added(ANA, dune, '2026-11-08T00:00:00Z'); // the end is excluded
    assert.deepEqual(await progress.mostAdded({ from: FROM, to: TO, limit: 10 }), [
      { bookId: emma.id.value, readers: 2 },
    ]);
  });

  test('returns every book tied at the last place and caps the rest', async () => {
    assert.deepEqual(await progress.mostAdded({ from: FROM, to: TO, limit: 10 }), []);
    await added(ANA, emma, '2026-11-02T10:00:00Z');
    await added(BEN, emma, '2026-11-02T10:00:00Z');
    await added(ANA, dune, '2026-11-02T10:00:00Z');
    await added(BEN, circe, '2026-11-02T10:00:00Z');

    const top1 = await progress.mostAdded({ from: FROM, to: TO, limit: 1 });
    assert.deepEqual(top1, [{ bookId: emma.id.value, readers: 2 }]);
    const top2 = await progress.mostAdded({ from: FROM, to: TO, limit: 2 });
    assert.equal(top2.length, 3);
    assert.deepEqual(top2[0], { bookId: emma.id.value, readers: 2 });
    assert.deepEqual(
      top2.slice(1).map((r) => r.readers),
      [1, 1],
    );
  });
```

- [ ] **Step 2: Run them and see them fail** (`LIMIT 2` returns 2 rows).

- [ ] **Step 3: Implement.** Drizzle has no `WITH TIES`, so the query is written with `sql`:

```ts
    const result = await this.db.execute<{ bookId: string; readers: number }>(sql`
      select ${readingStatus.bookId} as "bookId", count(distinct ${readingStatus.userId})::int as readers
      from ${readingStatus}
      where ${readingStatus.createdAt} >= ${window.from.toISOString()}
        and ${readingStatus.createdAt} < ${window.to.toISOString()}
      group by ${readingStatus.bookId}
      order by readers desc
      fetch first ${window.limit} rows with ties`);
    return result.rows;
```

Update the interface comment: the order of tied books is not defined; callers break ties.

- [ ] **Step 4: Run them and see them pass.**

- [ ] **Step 5: Commit.** `feat(explore): keep every book tied at the last trending place`

---

### Task 7: `ExploreService` 30-day window and tie-break

**Files:**
- Modify: `apps/backend/src/features/explore/explore-service.ts`
- Test: `apps/backend/tests/unit/explore-service.test.ts`

- [ ] **Step 1: Write the failing tests.** Replace "asks both rankings for the last 7 days" with one that records each window separately (activity: `2026-11-04T12:00:00Z`; progress: `2026-10-12T12:00:00Z`, both to `NOW`, limit 10). Replace "orders ties by title and drops missing books" with:

```ts
  test('ranks trending by readers, then newest year, then no year, then title', async () => {
    const dune = Book.create({ title: 'Dune', publishedYear: 1965 });
    const emma = Book.create({ title: 'Emma', publishedYear: 1815 });
    const circe = Book.create({ title: 'Circe', publishedYear: 2018 });
    const beloved = Book.create({ title: 'Beloved' });
    const anon = Book.create({ title: 'Anonymous' });
    const { service, books } = setup([], [
      { bookId: emma.id.value, readers: 3 },
      { bookId: anon.id.value, readers: 3 },
      { bookId: beloved.id.value, readers: 3 },
      { bookId: circe.id.value, readers: 3 },
      { bookId: dune.id.value, readers: 10 },
      { bookId: 'f0000000-0000-4000-8000-000000000000', readers: 20 },
    ]);
    for (const b of [dune, emma, circe, beloved, anon]) await books.save(b);

    const { trending } = await service.overview();

    assert.deepEqual(
      trending.map((r) => [r.book.title.value, r.score]),
      [['Dune', 10], ['Circe', 3], ['Emma', 3], ['Anonymous', 3], ['Beloved', 3]],
    );
  });

  test('keeps 10 trending books when more are tied at the last place', ...); // 12 books with 1 reader → 10, newest years first
  test('orders most read ties by title and drops missing books', ...); // the existing most-read half
```

- [ ] **Step 2: Run them and see them fail.**

- [ ] **Step 3: Implement.** `TRENDING_WINDOW_MS = 30 days`; separate windows for `topBooks` (7 days) and `mostAdded` (30 days); trending sorted by `score DESC`, then `byYear` (`null` last, newest first), then title, and `slice(0, EXPLORE_LIST_SIZE)`.

- [ ] **Step 4: Run them and see them pass.**

- [ ] **Step 5: Commit.** `feat(explore): rank trending over 30 days with newest books first in ties`

---

### Task 8: Backfill script

**Files:**
- Modify: `apps/backend/src/features/book/open-library-catalog.ts` (`publishedYearOf`)
- Create: `apps/backend/src/features/book/published-year-backfill.ts`
- Create: `apps/backend/src/database/backfill-published-years.ts`
- Modify: `apps/backend/package.json` (`db:backfill-years`)
- Test: `apps/backend/tests/unit/open-library-catalog.test.ts`, `tests/unit/published-year-backfill.test.ts`, `tests/integration/published-year-backfill.test.ts`

- [ ] **Step 1: Catalog lookup by ISBN, test first.** `publishedYearOf('9780441172719')` calls `/search.json?q=isbn%3A9780441172719&fields=first_publish_year&limit=1` and answers `1965`; `null` with no docs or a bad year; **throws** on HTTP 500 (so the backfill can tell "not found" from "failed"). Implement, see it pass.

- [ ] **Step 2: Backfill logic, test first** (`// @req F-EXP-04`), with a fake store and a fake lookup:

```ts
export interface PublishedYearStore {
  /** Books with no publication year yet. */
  booksWithoutYear(): Promise<{ id: string; isbn13: string | null }[]>;
  setPublishedYear(bookId: string, year: number): Promise<void>;
}
export interface PublishedYearLookup {
  /** The year, or null when unknown; throws when the catalogue cannot be reached. */
  publishedYearOf(isbn13: string): Promise<number | null>;
}
export interface BackfillCounts { updated: number; notFound: number; skipped: number }

export async function backfillPublishedYears(
  store: PublishedYearStore,
  lookup: PublishedYearLookup,
  options: { pauseMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<BackfillCounts>
```

Tests: a book with a year found is updated; no year (or an invalid one) counts as `notFound`; no ISBN or a failed lookup counts as `skipped`; one request at a time with a 300 ms pause between requests (fake `sleep` records the pauses, no pause after the last); a second run only asks for books still without a year.

- [ ] **Step 3: Drizzle store, test first** (integration, local DB): `DrizzlePublishedYearStore` lists only books with `published_year IS NULL`, and `setPublishedYear` only writes when the year is still null; running the whole backfill twice with a fake lookup updates then reports `{ updated: 0, ... }`.

- [ ] **Step 4: Entry point.** `src/database/backfill-published-years.ts` wires the pool, `DrizzlePublishedYearStore` and `OpenLibraryCatalog({ baseUrl: env.openLibraryUrl })`, prints `updated`, `not found` and `skipped`, and closes the pool. `package.json`: `"db:backfill-years": "tsx --env-file-if-exists=.env src/database/backfill-published-years.ts"`. Not run against any database here.

- [ ] **Step 5: Commit.** `feat(book): add a backfill script for publication years`

---

### Task 9: Frontend

**Files:**
- Modify: `apps/frontend/src/services/api.ts`, `src/components/explore/AddBookForm.vue`, `src/views/ExploreView.vue`
- Test: `apps/frontend/src/components/explore/__tests__/AddBookForm.spec.ts` (tag `// @req F-BOOK-02 F-BOOK-03 F-EXP-04`), `src/views/__tests__/ExploreView.spec.ts`

- [ ] **Step 1: Write the failing tests.**

```ts
  it('sends the year published when filled in', async () => {
    const wrapper = mountForm('Diary');
    await wrapper.get('#add-book-year').setValue('1965');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('submit')).toEqual([[{ title: 'Diary', publishedYear: 1965 }]]);
  });

  it('rejects a year before 1000 or after this year', async () => {
    const wrapper = mountForm('Diary');
    for (const year of ['999', String(new Date().getFullYear() + 1)]) {
      await wrapper.get('#add-book-year').setValue(year);
      await wrapper.get('form').trigger('submit');
      expect(wrapper.text()).toContain(`Year must be from 1000 to ${new Date().getFullYear()}`);
    }
    expect(wrapper.emitted('submit')).toBeUndefined();
  });
```

In `ExploreView.spec.ts`, the first tab is **Trending this month** (`tab(wrapper, 'Trending this month').exists()`), and the empty texts read "No books added this month yet." and "Nothing is trending this month yet".

- [ ] **Step 2: Run them and see them fail.** `pnpm --filter @bookmarked/frontend test`

- [ ] **Step 3: Implement.** `ApiBook.publishedYear?: number | null`; `NewBookPayload.publishedYear?: number`. `AddBookForm`: `<input id="add-book-year" type="number" min="1000" :max="currentYear" step="1">` labelled **Year published · optional**, in a row with the author; validation like the page count. `ExploreView`: tab label **Trending this month** and "this month" in its empty texts (the 30-day window); "Most read this week" stays.

- [ ] **Step 4: Run them and see them pass**, then `lint`, `typecheck`, `format:check`.

- [ ] **Step 5: Commit.** `feat(explore): show trending this month and ask for the year published`

---

### Task 10: Docs and final checks

- [ ] **Step 1:** `docs/architecture/api_routes.md`: `POST /book` accepts `publishedYear` (1000 to this year, else `400`); books carry `publishedYear`; `trending` is 30 days with the tie-break. `README.md` deploy section: run `pnpm --filter @bookmarked/backend db:backfill-years` once per environment after the migration.
- [ ] **Step 2:** Backend: `$LOCAL_DB pnpm -s test`, `pnpm -s lint`, `pnpm -s typecheck`, `pnpm -s build`, and root `pnpm -s format:check`. Frontend: `test`, `lint`, `typecheck`, `format:check`, `build-only`. No Playwright (it writes to the shared database).
- [ ] **Step 3:** Entries in `docs/iterations/3/log.md` (with commit hashes, Status and Next steps) and `docs/iterations/3/LLM_LOG.md`. Commit `docs: log the trending order work`, then `git push`.
