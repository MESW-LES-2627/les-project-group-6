# For you recommendations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store book genres and themes from Open Library and add a personal **For you** row on Explore, scored by TF-IDF cosine similarity (F-EXP-06, #218).

**Architecture:** Subjects are ingested into `subjects` / `book_subjects` when a catalogue book is imported, and by a backfill script. A pure `RecommendationScorer` over `FeatureVector`s ranks candidates that two read contracts (`ReaderTasteQuery`, `BookFeatureQuery`) load. `RecommendationService` adds the fallback to trending and is served at `GET /api/explore/for-you`. Books carry `genres` everywhere a `BookDto` is served.

**Tech Stack:** Express 5, Drizzle ORM + PostgreSQL, `node:test` via `tsx`, Vue 3 + Vitest.

Spec: [2026-12-06-for-you-recommendations-design.md](../specs/2026-12-06-for-you-recommendations-design.md)

**Safety:** `apps/backend/.env` points `DATABASE_URL_TEST` at a remote database and integration tests truncate tables. Run integration tests only against a disposable local container:

```bash
docker run -d --rm --name bookmarked-test-db -e POSTGRES_PASSWORD=password123 -e POSTGRES_DB=bookmarked_test -p 55432:5432 postgres:16
export DATABASE_URL=postgresql://postgres:password123@localhost:55432/bookmarked_test DATABASE_URL_TEST=$DATABASE_URL
cd apps/backend && pnpm db:migrate
```

---

## File structure

Backend (`apps/backend/src`):

| File | Responsibility |
|---|---|
| `database/migrations/0024_book_subjects.sql` + `schema.ts` | `subjects`, `book_subjects` tables |
| `features/book/genre-map.ts` | Fixed genre list, `classifySubject(raw)` -> `{ name, genre, isNoise }` |
| `features/book/subject-repository.ts` | `SubjectStore` port + Drizzle adapter: link subjects to a book, books without subjects, IDF recompute |
| `features/book/book-genres-query.ts` | `genresByBook(db, ids)` used by the book repository mapper |
| `features/book/subject-backfill.ts`, `database/backfill-subjects.ts` | One-off fill, same shape as the published-year backfill |
| `features/book/open-library-catalog.ts`, `book-catalog.ts` | `subject` field, `CatalogBook.subjects`, `subjectsOf(isbn)` |
| `features/book/book.ts`, `book-dto.ts`, `book-repository.ts`, `book-service.ts` | `genres` on Book/DTO; link subjects on import |
| `features/explore/recommendation/feature-vector.ts` | Value object |
| `features/explore/recommendation/recommendation-scorer.ts` | Pure ranking + reasons |
| `features/explore/recommendation/taste.ts` | `tasteWeight(status, rating)`, constants |
| `features/explore/recommendation/reader-taste-query.ts` | Reader's books with status and rating |
| `features/explore/recommendation/book-feature-query.ts` | Feature rows for books; candidate ids |
| `features/explore/recommendation/recommendation-service.ts` | Orchestration + fallback |
| `features/explore/explore-routes.ts`, `api/router.ts`, `server.ts` | Route and wiring, IDF at startup |

Frontend (`apps/frontend/src`): `services/api.ts` (`genres`, `getForYou`, mapping `genre`), `components/explore/ForYouRow.vue`, `views/ExploreView.vue`, `views/BookDetailView.vue` + `types/library.ts`/detail mapping (genre chips).

---

### Task 1: Schema and migration

- [ ] Add to `schema.ts` after `bookAuthors`:

```ts
export const subjects = pgTable('subjects', {
  id: uuid().defaultRandom().primaryKey().notNull(),
  name: text().notNull().unique('subjects_name_key'),
  genre: text(),
  isNoise: boolean('is_noise').default(false).notNull(),
  idf: real().default(0).notNull(),
});

export const bookSubjects = pgTable(
  'book_subjects',
  { bookId: uuid('book_id').notNull(), subjectId: uuid('subject_id').notNull() },
  (table) => [
    foreignKey({ columns: [table.bookId], foreignColumns: [books.id], name: 'book_subjects_book_id_fkey' }).onDelete('cascade'),
    foreignKey({ columns: [table.subjectId], foreignColumns: [subjects.id], name: 'book_subjects_subject_id_fkey' }).onDelete('cascade'),
    primaryKey({ columns: [table.bookId, table.subjectId], name: 'book_subjects_pkey' }),
    index('book_subjects_subject_id_idx').on(table.subjectId),
  ],
);
```

- [ ] `pnpm --filter @bookmarked/backend db:generate --name book_subjects`, check the SQL (and RLS lock like `0005` if other tables have it), then `make format`.
- [ ] Commit `feat: add subjects and book_subjects tables`.

### Task 2: Genre map (TDD)

- [ ] Test `tests/unit/genre-map.test.ts` (`// @req F-EXP-06 F-LIB-03`): `classifySubject('Fantasy fiction')` -> `{ name: 'fantasy fiction', genre: 'Fantasy', isNoise: false }`; `'Juvenile fantasy'` -> Fantasy; `'Science fiction'` -> Science Fiction, not Fantasy; `'Large type books'` and `'Fiction'` -> noise; `'Dragons'` -> theme (`genre: null`); blank -> null; `pickSubjects` keeps the first 30 non-noise distinct names.
- [ ] Implement `genre-map.ts`: `GENRES` (15 from the spec), ordered keyword rules (more specific first: science fiction before fiction-based ones), `NOISE` set + `/^(nyt:|accessible book|protected daisy|in library|open library)/` patterns, `classifySubject`, `pickSubjects(raw, max = 30)`.
- [ ] Run `pnpm --filter @bookmarked/backend test`, commit.

### Task 3: Subject store, genres on books, ingestion

- [ ] `CatalogBook.subjects: string[]`; `FIELDS` adds `subject`; `toCatalogBook` keeps string subjects; `subjectsOf(isbn13)` throws on HTTP failure. Extend `open-library-catalog.test.ts`.
- [ ] `subject-repository.ts`: `SubjectStore { linkSubjects(bookId, raw: readonly string[]): Promise<void>; booksWithoutSubjects(): Promise<{id, isbn13}[]>; recomputeIdf(): Promise<void> }`. `linkSubjects` inserts classified subjects with `ON CONFLICT (name) DO NOTHING`, selects their ids, inserts links `ON CONFLICT DO NOTHING`, in one transaction. `recomputeIdf`:

```sql
UPDATE subjects s SET idf = COALESCE(ln(n.total::real / NULLIF(d.df, 0)), 0)
FROM (SELECT count(*) AS total FROM books WHERE NOT is_community_added) n,
     (SELECT s2.id, count(bs.book_id) AS df FROM subjects s2
        LEFT JOIN book_subjects bs ON bs.subject_id = s2.id GROUP BY s2.id) d
WHERE d.id = s.id
```

- [ ] `book-genres-query.ts`: `genresByBook(db, ids)` -> `Map<bookId, string[]>`, genres of non-noise subjects ordered by count desc then name.
- [ ] `Book`/`BookState`/`NewBookProps` gain optional `genres` (default `[]`); `toDomain` and `withAuthors` load genres; `BookDto.genres`.
- [ ] `BookService` takes an optional `SubjectStore` (4th arg); `importBook` calls `linkSubjects(saved.id.value, found.subjects)` in its try. Unit test with an in-memory store.
- [ ] Integration test `tests/integration/subject-repository.test.ts`: links, noise kept but not a genre, `findById` returns `genres`, IDF values (`ln(2/1)` for a subject on 1 of 2 catalogue books).
- [ ] Commit.

### Task 4: Backfill

- [ ] `subject-backfill.ts` mirrors `published-year-backfill.ts` (pause, 5 failures stop) over `booksWithoutSubjects`, then `recomputeIdf()`. Unit test with fakes.
- [ ] `database/backfill-subjects.ts` + script `db:backfill-subjects`. Commit.

### Task 5: FeatureVector and RecommendationScorer (TDD)

- [ ] Tests: identical -> 1, disjoint -> 0, `scale(3)` keeps cosine, zero vector cosine 0; scorer orders by cosine with `1e-6` tolerance; a rare shared theme (idf 3) outranks a common shared genre (idf 0.2); reasons are top 2 by `profile[f]*candidate[f]`, zero-score candidates dropped.
- [ ] `FeatureVector` (immutable map; `add`, `scale`, `dot`, `norm`, `cosine`, `entries`) and `RecommendationScorer.rank(profile, candidates: {bookId, vector}[], labels: Map<key, {kind,label}>)`.

### Task 6: Taste, queries and service

- [ ] `taste.ts`: rating 5 -> 1, 4 -> 0.8, 3 -> 0.3, 1-2 -> 0; unrated finished 0.5; in progress 0.4; otherwise 0. `TYPE_FACTOR = { genre: 1, theme: 1, author: 1.5 }`, `MIN_TASTE_BOOKS = 3`, `CANDIDATE_LIMIT = 500`, `FOR_YOU_SIZE = 12`. Unit tests.
- [ ] `ReaderTasteQuery.booksOf(userId)` -> `{bookId, status, rating|null}[]` (left join reviews).
- [ ] `BookFeatureQuery.featuresOf(bookIds)` -> rows `{bookId, key, kind, label, idf}`: genres (`g:<genre>`, idf = min idf of the book's subjects with that genre... use max), themes (`t:<id>`), authors (`a:<id>`, idf `ln(N/df)` from `book_authors`). `candidates(userId, limit)` -> catalogue book ids sharing a non-noise subject or an author with the reader's taste books, not in the reader's library.
- [ ] `RecommendationService.forYou(userId)` -> `{ source: 'personal'|'fallback', items: {book, score, reasons}[] }`; fallback uses `ExploreService.overview()` trending, then suggestions. Unit tests with fakes for both branches.
- [ ] Route `GET /explore/for-you` in `exploreRoutes(explore, recommendations?)`; wiring in `router.ts` (deps `readerTasteQuery`, `bookFeatureQuery`, `subjectStore`) and `server.ts` (+ `recomputeIdf()` at startup, logged on failure).
- [ ] Integration `tests/integration/for-you-api.test.ts`: 401; fallback with < 3 books; personal list excludes library and community books and ranks the theme match first. Commit.

### Task 7: Frontend

- [ ] `ApiBook.genres?: string[]`; `mapApiLibraryItemToBook` sets `genre: book.genres?.[0]`; `ApiForYou` + `getForYou()`.
- [ ] `ForYouRow.vue` (personal title "For you", fallback "Start here" + subtitle, reason chip text `Because you read X` / `More from X` / `Similar themes: X`, skeletons, hidden on error) with `ForYouRow.spec.ts` covering the four states. Mount first in `ExploreView` when not searching.
- [ ] Book page: up to 3 genre chips. Update the Library spec that says the filter is hidden. Commit.

### Task 8: Docs

- [ ] F-EXP-06 rules in `docs/requirements/requirements.md`; ADR `docs/ADRs/00NN-content-based-recommendations.md`; API docs route; iteration 4 `log.md` + `LLM_LOG.md`; `docs/README.md`. Commit.
