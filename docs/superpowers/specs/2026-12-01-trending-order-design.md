# Trending order by additions and recency: design

- **Story:** [#197 Sort trending books by additions and recency](https://github.com/MESW-LES-2627/les-project-group-6/issues/197)
- **Requirements:** F-EXP-04 (trending lists), F-BOOK-02 (add a missing book)
- **Date:** 2026-12-01

## Goal

**Trending this month** ranks books by how many readers added them to their library in the last 30 days. Ties go to the most recently published book. "Dune", added by 10 readers, appears before "Emma", added by 3.

## Scope

In scope:

- A publication year on books, from Open Library and from the "Add this book" form.
- A 30-day trending window and the new tie-break.
- A one-off script that fills the year for books already in the database.

Out of scope:

- Showing the year on book pages or cards.
- Changing "Most read this week" (stays 7 days by minutes).

## Decisions

| Decision | Chosen | Rejected and why |
| --- | --- | --- |
| Window | Additions in the last **30 days** | 7 days (too few additions to rank on); all time (the list would barely change and stop meaning "now"). |
| Publication "date" | A **year** (`published_year`), the only value Open Library gives (`first_publish_year`) | A full date: not available for most books. |
| Books with no year | Sort after books with a year in a tie, then by title | Hiding them: they would vanish from trending. |
| Existing books | A one-off backfill script by ISBN | No backfill: almost every tie would fall back to title until books are re-imported. |
| Community-added books | Optional **Year published** field on the "Add this book" form | No field: community books would always sort last in ties. |
| Where ties are sorted | In `ExploreService`, after loading the books; the SQL keeps every book tied at 10th place (`FETCH FIRST 10 ROWS WITH TIES`) | Sorting by year in `mostAdded`'s SQL: the reading-status module would read the `books` table, against the read-contract rule from 2026-11-08 (`d1f3e37`). |

## Backend

### Migration (next free number)

- `ALTER TABLE books ADD COLUMN published_year smallint`, nullable. Update `schema.ts` and `schema.sql`.

### Book model

- `open-library-catalog.ts`: add `first_publish_year` to `FIELDS`; `CatalogBook.publishedYear: number | null`.
- `Book` entity: `publishedYear: number | null`, saved and loaded by `DrizzleBookRepository` and the in-memory fake.
- `BookDto.publishedYear: number | null`.
- `POST /books` accepts an optional `publishedYear`: an integer from 1000 to the current year, otherwise `400 ValidationError`.

### Ranking

- `ReadingProgressQuery.mostAdded({ from, to, limit })`: unchanged signature; the SQL orders by `readers DESC` and uses `FETCH FIRST :limit ROWS WITH TIES` instead of `LIMIT`, so ties at the last place are all returned.
- A hard ceiling caps that query at `limit × MOST_ADDED_CEILING_FACTOR` (20, so 200 rows): in a small deployment 10th place is often "1 reader", and without it every book added in 30 days would be loaded. Ties beyond the ceiling are cut arbitrarily.
- `ExploreService`:
  - window: `TRENDING_WINDOW_MS = 30 days`, from `now − 30d` (inclusive) to `now` (exclusive);
  - loads the books with `findByIds` and sorts by readers DESC, then `publishedYear` DESC with `null` last, then title (`localeCompare`);
  - keeps the first `EXPLORE_LIST_SIZE = 10`.
- `GET /explore` keeps its response shape.

### Backfill script

- `apps/backend/src/database/backfill-published-years.ts`, run with `pnpm --filter @bookmarked/backend db:backfill-years`.
- For each book with `isbn13` and no `published_year`: ask Open Library by ISBN (`search.json?q=isbn:<isbn>&fields=first_publish_year`), one request at a time with a 1 s pause (stopping after 5 failed requests in a row), and save the year when present. It refuses to run without `DATABASE_URL` and prints the target host and database first.
- Prints `updated`, `not found` and `skipped` counts. Running it again only touches books still without a year.
- The README deploy section says to run it once per environment after the migration.

## Frontend

- `ApiBook.publishedYear?: number | null` in `services/api.ts`.
- `components/explore/AddBookForm.vue`: optional **Year published** number input (min 1000, max current year), sent as `publishedYear`.
- `views/ExploreView.vue`: the heading becomes **Trending this month**.

## Tests

- `tests/unit/explore-service.test.ts` (`// @req F-EXP-04`): 10 readers before 3; in a tie the newest year first; no year after a year; then title; additions older than 30 days ignored. Replaces "orders ties by title and drops missing books" (the missing-book part stays).
- `tests/integration/reading-progress-query.test.ts`: the 30-day window and every book tied at 10th place returned.
- `tests/unit/open-library-catalog.test.ts`: `first_publish_year` mapped to `publishedYear`.
- `tests/integration/book-api.test.ts` (`// @req F-BOOK-02 F-EXP-04`): `publishedYear` saved; 999, next year and "abc" return `400`.
- Unit test for the backfill script with a fake catalog: updates, not found, skipped, and idempotent re-run.
- Frontend: `AddBookForm.spec.ts` sends the year and rejects an invalid one; `ExploreView.spec.ts` heading text.
