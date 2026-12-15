# Book moderation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Manually added books go through a moderation lifecycle: automatic checks flag suspicious ones, and a platform admin approves (public for everyone) or rejects them.

**Architecture:** State pattern (`ModerationState`) on the `Book` aggregate. `BookService.addMissingBook` notifies `BookAddedManuallyListener`s (Observer). `PreModerationListener` runs a list-based Chain of Responsibility (`DuplicateTitleCheck` → `IsbnCatalogCheck`). One SQL predicate (`publicBook()`) and one getter (`Book.isPublic`) replace every `isCommunityAdded = false` filter. A `requirePlatformAdmin` middleware guards `/admin/books/*`. Vue page `/admin/moderation`.

**Tech Stack:** Express 5, Drizzle ORM (Postgres, pg_trgm), node:test via tsx, Vue 3 + Vitest.

**Spec:** [2026-12-15-book-moderation-design.md](../specs/2026-12-15-book-moderation-design.md)

**Running tests:** use Node 24 (`export PATH=~/.nvm/versions/node/v24.22.0/bin:$PATH`) and an isolated database (`DATABASE_URL=postgresql://postgres:password123@localhost:5432/bookmarked_moderation`). Backend: `cd apps/backend && pnpm test` (or `pnpm exec tsx --test tests/unit/<file>.test.ts`). Frontend: `cd apps/frontend && pnpm exec vitest run <file>`.

**Change to the spec found while planning:** the CHECK constraint only limits the values of `moderation_status`. It does not require one for every manually added book: other branches share the dev database and still insert manually added books without a status.

---

## File map

| File | Responsibility |
|---|---|
| `apps/backend/src/database/migrations/0028_book_moderation.sql` (+ journal, schema.ts) | New columns, backfill |
| `apps/backend/src/features/book/moderation/moderation-state.ts` | State classes, errors |
| `apps/backend/src/features/book/book.ts` | `moderation`, `createdBy`, `isPublic`, `isVisibleTo`, transitions |
| `apps/backend/src/features/book/book-visibility.ts` | `publicBook()` SQL predicate |
| `apps/backend/src/features/book/book-repository.ts` | Map new columns, use `publicBook()`, `findSimilarPublic`, `moderationQueue` |
| `apps/backend/src/features/book/book-catalog.ts`, `open-library-catalog.ts`, `cached-book-catalog.ts` | `lookupIsbn` |
| `apps/backend/src/features/book/moderation/moderation-chain.ts` | `CheckResult`, `ModerationCheck`, `ModerationChain` |
| `apps/backend/src/features/book/moderation/duplicate-title-check.ts` | Check 1 |
| `apps/backend/src/features/book/moderation/isbn-catalog-check.ts` | Check 2 |
| `apps/backend/src/features/book/moderation/pre-moderation-listener.ts` | Observer listener |
| `apps/backend/src/features/book/book-service.ts` | Listeners, `isPublic` for taken ISBN |
| `apps/backend/src/features/book/moderation/moderation-service.ts`, `moderation-routes.ts` | Queue, approve, reject |
| `apps/backend/src/middleware/auth.ts` | `requirePlatformAdmin` |
| `apps/backend/src/features/user/*` | `isPlatformAdmin` on `User`, `/me` |
| Visibility call sites | reading-activity-query, group-book-repository, standings-query, user-service, club-book, review-query, subject-repository, library-query |
| `apps/backend/src/api/api-builder.ts` | Wiring |
| `apps/frontend/src/services/api/moderation.ts` | API client |
| `apps/frontend/src/views/ModerationView.vue` | Queue page |
| `apps/frontend/src/router/index.ts`, `App.vue`, `AppHeader.vue` | Route, guard, nav link |
| `apps/frontend/src/views/BookDetailView.vue` | Creator badge |

## Tasks

### Task 1: Migration and schema
- [ ] Add `moderationStatus`, `moderationReason`, `createdBy` to `books` and `isPlatformAdmin` to `users` in `schema.ts`.
- [ ] Write `0028_book_moderation.sql`: add the columns, add `books_moderation_status_check` (allowed values or null), and backfill `pending-review` and `created_by` (from the earliest `reading_status` row). Add the journal entry.
- [ ] Run `pnpm db:migrate` on the isolated database.

### Task 2: `ModerationState` (TDD)
- [ ] Test `tests/unit/moderation-state.test.ts`: each state's allowed and refused transitions, `isPublic`, the reason kept on flagged and rejected, blank reason refused, `ModerationState.from` round trip and unknown type.
- [ ] Implement `moderation-state.ts` modelled on `ReadingState`.

### Task 3: `Book` moderation (TDD)
- [ ] Tests in `tests/unit/book.test.ts`:
  - a manually added book starts `pending-review` and needs `createdBy`
  - a catalogue book has no state and is public
  - `isVisibleTo`
  - transitions return a new `Book`
  - a catalogue book refuses transitions
- [ ] Implement in `book.ts`, then map the new columns in the repository's `toDomain` and `toRow`. `save` updates the moderation columns.
- [ ] `BookService.addMissingBook` passes `createdBy`.

### Task 4: `publicBook()` and every visibility site
- [ ] `book-visibility.ts`.
- [ ] Replace the filters in:
  - book-repository: `findVisibleTo`, `search`, `random`, `deleteIfUnshelvedCommunityBook` (do not delete approved books)
  - reading-activity-query `catalogueBook`
  - review-query
  - subject-repository
  - group-book-repository `requestable` (not public)
  - standings-query (select `moderationStatus`, use a public helper)
- [ ] In memory: `BookService.search`, `linkSubjects`, the `IsbnTakenError` branch, `club-book.ts`, `user-service.ts` (library view gets `isPublic`).
- [ ] Integration test `tests/integration/book-moderation-visibility-api.test.ts`:
  - an approved book is searchable and openable by a stranger
  - a rejected book returns 404 to a stranger
  - adding a taken ISBN of an approved book shelves it
  - an approved book survives its creator unshelving it

### Task 5: `lookupIsbn` on the catalogue port (TDD)
- [ ] Tests in `open-library-catalog.test.ts` (found, not found, HTTP error, timeout → unavailable) and `cached-book-catalog.test.ts` (unavailable is not cached).
- [ ] Implement, and update the test fakes that implement `BookCatalog`.

### Task 6: The chain and the checks (TDD)
- [ ] `tests/unit/moderation-chain.test.ts`:
  - chain order, the first non-pass wins, a throwing check gives unknown
  - `IsbnCatalogCheck` with a fake catalogue
  - `DuplicateTitleCheck` with a fake finder
- [ ] Repository method `findSimilarPublic(book)` (title similarity ≥ 0.5 or equal folded title, shared folded author, public, not itself). Integration test in `book-repository.test.ts`.
- [ ] Implement `moderation-chain.ts`, `duplicate-title-check.ts`, `isbn-catalog-check.ts`.

### Task 7: `PreModerationListener` and the event (TDD)
- [ ] `tests/unit/pre-moderation-listener.test.ts`: flag, pass, unknown, already moderated, missing book.
- [ ] `tests/unit/book-service.test.ts`:
  - a created book notifies the listeners without waiting
  - a listener failure does not fail the request
  - an existing book does not notify
- [ ] Implement, and wire in `ApiBuilder.withBooks`.

### Task 8: Platform admin and admin API (TDD)
- [ ] `User.isPlatformAdmin` (read-only, from the row, never written by `toRow`). `/me` returns it.
- [ ] `requirePlatformAdmin` plus `PlatformAdminRequiredError`, with a test in `auth-middleware.test.ts`.
- [ ] Repository `moderationQueue()` (status order, then oldest first, joined with users).
- [ ] `ModerationService` (`queue`, `approve`, `reject`) and `moderation-routes.ts`.
- [ ] Integration test `tests/integration/book-moderation-api.test.ts`:
  - 403 for a reader who is not an admin
  - the queue order and `addedBy`
  - approve, reject, a 409 on a second decision, and a 400 on a blank reason
- [ ] `BookDto` and the library view: `moderationStatus` and `moderationReason`, only for books that are not public.

### Task 9: Frontend
- [ ] `services/api/moderation.ts` and its re-export.
- [ ] `ApiMe.isPlatformAdmin`, plus `moderationStatus` and `moderationReason` on `ApiBook`.
- [ ] `ModerationView.vue` and its spec.
- [ ] Route plus guard (`meta.platformAdmin`), with a test.
- [ ] `AppHeader` `showModeration` prop.
- [ ] `BookDetailView` badge and its test.

### Task 10: Docs
- [ ] ADR-0007 goes to Accepted, with `checks-passed` and the chosen checks.
- [ ] `requirements.md` F-BOOK-02 rule 5, the scenarios and Q10. `features_priority.md`.
- [ ] `api_routes.md`, iteration log, LLM log, docs index.
- [ ] `make lint typecheck test` (CI target).
