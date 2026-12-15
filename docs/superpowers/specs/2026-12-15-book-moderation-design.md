# Moderation of manually added books (F-BOOK-02, #180, #181)

**Date:** 2026-12-15 · **Issues:** #180, #181 · **Requirement:** F-BOOK-02 · **Decision record:** [ADR-0007](../../architecture/adr/0007-moderation-of-manually-added-books.md)

> **Implementation notes (2026-12-15):** what changed from this design while building it:
> - The CHECK constraint only limits the allowed values. Other branches share the dev database and still insert reader-added books without a status.
> - `createdBy` is optional on `Book.create`.
> - Moderation states are written with a compare-and-set `updateModeration(book, expected)` instead of `save`.
> - Approve and reject return `{ id, status, reason }`.
> - The creator only receives an admin's rejection reason, never a check's reason.
> - See the [plan](../plans/2026-12-15-book-moderation.md).

## Goal

A book a reader adds by hand can become public for every reader once a **platform admin** approves it. Before the admin looks at it, a chain of **automatic checks** (no AI) flags books that look like duplicates or whose ISBN belongs to another book, so the admin sees the suspicious ones first.

## Decisions

| Decision | Chosen | Rejected and why |
|---|---|---|
| Automatic checks | Deterministic chain: duplicate title, then ISBN against Open Library | An LLM check: this is a university project with no paid AI service. It can be added later as one more check. Spam regex and banned-word list: not wanted by the team. |
| Name of the "checks passed" state | `checks-passed` | `ai-passed` (ADR draft): no AI runs. |
| When the checks run | After the book is saved, fire-and-forget (Observer) | Awaited inside the request: adding a book would wait up to the Open Library timeout (3 s). |
| Platform admin | `users.is_platform_admin` column, granted with SQL | Env var allowlist: needs a redeploy and differs per environment. |
| Scope | Backend, admin queue page, creator badge | A real AI adapter (`ContentModerator`, `LlmContentModerator`): left out. |

## 1. Data

Migration `0028_book_moderation.sql`:

- `books.moderation_status varchar(20)`, nullable. `null` for catalogue books; one of `pending-review`, `flagged`, `checks-passed`, `approved`, `rejected` for manually added books. A `CHECK` constraint keeps it to those values and requires it when `is_community_added` is true.
- `books.moderation_reason text`, nullable: the reason of a flag or a rejection.
- `books.created_by uuid` references `users(id)` `ON DELETE SET NULL`, nullable. Set for new manually added books.
- `users.is_platform_admin boolean NOT NULL DEFAULT false`.
- Backfill: every existing manually added book gets `pending-review`, and `created_by` is the reader with the oldest `reading_status` row for it.

The seed makes one demo user a platform admin. In production an admin is granted with `update users set is_platform_admin = true where username = '…'`.

## 2. Domain: `ModerationState` (State pattern)

New folder `apps/backend/src/features/book/moderation/`. `moderation-state.ts` follows `ReadingState`:

```ts
export type ModerationStatusType =
  'pending-review' | 'flagged' | 'checks-passed' | 'approved' | 'rejected';

export abstract class ModerationState {
  abstract readonly type: ModerationStatusType;
  abstract readonly isPublic: boolean;
  readonly reason: string | null = null;
  flag(reason: string): ModerationState   // throws InvalidModerationTransitionError by default
  passChecks(): ModerationState
  approve(): ModerationState
  reject(reason: string): ModerationState
  static from(type: string, reason: string | null): ModerationState
}
```

| State | `isPublic` | Allows |
|---|---|---|
| `PendingReview` | no | `flag`, `passChecks`, `approve`, `reject` |
| `Flagged` (has reason) | no | `approve`, `reject` |
| `ChecksPassed` | no | `approve`, `reject` |
| `Approved` | yes | nothing |
| `Rejected` (has reason) | no | nothing |

- `InvalidModerationTransitionError` extends `BusinessRuleViolationError` (409, code `INVALID_MODERATION_TRANSITION`).
- A blank flag or reject reason throws `InvalidValueError` (400).

`Book` gains `moderation: ModerationState | null` and `createdBy: UserId | null`, and:

- `get isPublic(): boolean`: `!isCommunityAdded || moderation?.isPublic === true`. Every in-memory "is this book public?" question uses it.
- `isVisibleTo(viewer: UserId): boolean`: public, or `viewer` is `createdBy`.
- `flag(reason)`, `passChecks()`, `approve()`, `reject(reason)`: return a new `Book` with the next state. Calling them on a catalogue book throws `InvalidModerationTransitionError`.

`Book.create` with `isCommunityAdded: true` needs `createdBy` and starts in `PendingReview`.

## 3. Automatic checks (Observer + Chain of Responsibility)

### Event

```ts
export interface BookAddedManually { bookId: BookId; addedBy: UserId; at: Date }
export interface BookAddedManuallyListener {
  bookAddedManually(event: BookAddedManually): Promise<void>;
}
```

`BookService` takes `BookAddedManuallyListener[]` (default `[]`). When `addMissingBook` **creates** a book (not when it returns an existing one), after shelving it calls each listener without awaiting. Each call is wrapped so a rejection is caught and logged with `console.warn`, as `ReadingSessionService` does. The request returns right away.

### Chain

```ts
export type CheckResult =
  | { verdict: 'flag'; reason: string }
  | { verdict: 'pass' }
  | { verdict: 'unknown' };   // the check could not run: the book stays pending-review

export interface ModerationCheck { check(book: Book): Promise<CheckResult> }

export class ModerationChain {
  constructor(private readonly checks: readonly ModerationCheck[]) {}
  // Runs the checks in order; the first result that is not 'pass' ends the chain.
  async run(book: Book): Promise<CheckResult>
}
```

`PreModerationListener` (implements `BookAddedManuallyListener`) loads the book, skips it if it is no longer `pending-review` (an admin may have been faster), runs the chain and saves:

- `flag` → `book.flag(reason)`
- `pass` → `book.passChecks()`
- `unknown` → nothing is saved; the book stays `pending-review`.

A check that throws counts as `unknown`: the chain catches it and logs it.

### Checks, in this order

1. **`DuplicateTitleCheck`** (F-BOOK-02 rule 8). Asks the repository for a **public** book (catalogue or approved, never itself) whose title is similar to this one (pg_trgm, the same `bookMatch`/threshold as search) **and** that shares at least one author name (case and accent insensitive). Found → `flag` with `Looks like a duplicate of "<title>"`. A book with no authors only matches on an exact folded title. Otherwise `pass`.
2. **`IsbnCatalogCheck`**. A book without an ISBN → `pass`. Otherwise calls the new `BookCatalog.lookupIsbn(isbn)`:
   - `{ status: 'found', book }` and the titles are clearly different (folded trigram similarity below 0.4, and neither folded title contains the other) → `flag` with `ISBN belongs to "<catalogue title>"`.
   - `found` with a similar title, or `{ status: 'not-found' }` → `pass`.
   - `{ status: 'unavailable' }` → `unknown`.

### Port change

```ts
export type IsbnLookup =
  | { status: 'found'; book: CatalogBook }
  | { status: 'not-found' }
  | { status: 'unavailable' };

export interface BookCatalog {
  search(query: string, limit: number): Promise<CatalogBook[]>;
  /** Never throws: a timeout or an error answers 'unavailable'. */
  lookupIsbn(isbn: Isbn13): Promise<IsbnLookup>;
}
```

- `OpenLibraryCatalog.lookupIsbn` queries `search.json?q=isbn:<isbn>` with the existing timeout.
- `CachedBookCatalog` caches `found` and `not-found`, never `unavailable`.
- Test fakes implement it.

### Wiring

In `ApiBuilder.withBooks`: `new PreModerationListener(bookRepository, new ModerationChain([new DuplicateTitleCheck(bookRepository), new IsbnCatalogCheck(bookCatalog)]))`. Without a `bookCatalog`, `IsbnCatalogCheck` is left out of the list.

## 4. Visibility

The rule is the same everywhere: **a book is public when it is a catalogue book or an approved one**. A book that is not public is seen only by its creator (and, as today, by readers who have it in their library) and answers "not found" to everyone else.

- **SQL:** one helper `publicBook()` in `features/book/book-visibility.ts` returns `or(eq(books.isCommunityAdded, false), eq(books.moderationStatus, 'approved'))`. It replaces each `isCommunityAdded = false` filter:
  - `book-repository.ts`: `findVisibleTo`, `search`, `findByIds` (public ones), `random`
  - `subject-repository.ts`
  - `review-query.ts`
  - `reading-activity-query.ts`
  - `group-book-repository.ts` (the `isCommunityAdded = true` filter becomes "not public")
- **In memory:** `book.isPublic` replaces `!book.isCommunityAdded` in:
  - `BookService.search` and `linkSubjects`
  - `user-service.ts` (profile lists)
  - `club-book.ts` (an approved book can be a club book)
  - `standings-query.ts` (an approved book counts for everyone and shows its cover)
- **Adding a book with a taken ISBN:** when the existing book is public, it is shelved and returned, as a catalogue book is today. `IsbnTakenError` is only for a book that is not public.
- **Removing from the library:** `deleteIfUnshelvedCommunityBook` never deletes an approved book (it now belongs to the catalogue).
- **DTO:** `BookDto` gains `moderationStatus` and `moderationReason`, sent only to the creator (`null` for everyone else and for catalogue books).

## 5. Admin API

- `requirePlatformAdmin` in `middleware/auth.ts`, after `requireUser`. When `currentUser(res).isPlatformAdmin` is false it throws `PlatformAdminRequiredError` (403, code `PLATFORM_ADMIN_REQUIRED`).
- `User` gains `isPlatformAdmin`. `GET /me` returns it.
- New `features/book/moderation/moderation-routes.ts` and `ModerationService`:

| Route | Does |
|---|---|
| `GET /admin/books/moderation` | Books in `flagged`, `checks-passed`, `pending-review`, in that order, oldest first inside each. Each item: `id`, `title`, `authors`, `isbn13`, `coverUrl`, `description`, `pageCount`, `publishedYear`, `status`, `reason`, `createdAt`, `addedBy: { id, username, displayName } \| null`. |
| `POST /admin/books/:id/approve` | `book.approve()` and save. Returns the item. 404 for an unknown id or a catalogue book. 409 when the transition is not allowed. |
| `POST /admin/books/:id/reject` | Body `{ reason }`, required, trimmed, 1–500 characters. `book.reject(reason)` and save. Same errors as approve, plus 400 for a bad reason. |

`docs/architecture/api_routes.md` lists the three routes.

## 6. Frontend

- **Route `/admin/moderation`** (`ModerationView.vue`). Its route guard sends readers who are not platform admins to `/`. The backend refuses them anyway.
- **Queue page:**
  - One card per book: cover (or the default title cover), title, authors, ISBN, a short description, "Added by @username on <date>", and a status badge:
    - Flagged: burgundy `#6f1d1b`, with the reason
    - Checks passed: gold `#bb9457`
    - Pending review: copper `#99582a`
  - **Approve** removes the card. **Reject** opens an inline reason field (required) and confirms.
  - Empty state: "Nothing to review."
- **Navigation:** a "Moderation" link, shown only when `isPlatformAdmin`.
- **Book page:** the creator sees a badge under the title, either "Pending review" or "Rejected: <reason>". There is no badge for `flagged` and `checks-passed` (both shown as "Pending review", so the creator does not see the automatic verdict) or for `approved`.
- **Service:** `services/api/moderation.ts` with `listQueue`, `approve` and `reject`.

## 7. Errors and edge cases

- **Open Library is down:** the book stays `pending-review`, and the admin can still approve or reject it.
- **An admin acts before the checks finish:** the listener sees the book is no longer `pending-review` and does nothing.
- **The creator deletes their account:** `created_by` becomes null, and the queue shows "Added by a deleted account".
- **The creator removes a pending or rejected book from their library:** it is deleted as today and leaves the queue.
- **Approved is final.** No route undoes it in this PR.

## 8. Tests

Every test file starts with `// @req F-BOOK-02`.

- **Unit:**
  - each state's transitions and `isPublic`
  - `Book.isPublic` and `isVisibleTo`
  - `ModerationChain`: order, first non-pass wins, a throwing check gives `unknown`
  - `DuplicateTitleCheck` and `IsbnCatalogCheck` with fakes
  - `PreModerationListener`: flag, pass, unknown, already-moderated book
  - `OpenLibraryCatalog.lookupIsbn`: found, not found, timeout
  - `CachedBookCatalog` does not cache `unavailable`
- **Integration (database):**
  - `DuplicateTitleCheck` query
  - `publicBook()` in search, `findVisibleTo`, random, reviews and standings: an approved book is visible to others, a rejected one returns 404
  - an ISBN taken by an approved book is shelved
  - `deleteIfUnshelvedCommunityBook` keeps approved books
- **Routes:**
  - 403 for a reader who is not an admin
  - queue order
  - approve and reject, including 409 on a second decision and 400 on a blank reason
  - `GET /me` returns `isPlatformAdmin`
- **Frontend:**
  - the queue page renders the badges and removes a card on approve
  - reject needs a reason
  - the guard redirects readers who are not admins
  - the creator badge on the book page

## 9. Docs in the same PR

- **ADR-0007:** status becomes Accepted. Rename `ai-passed` to `checks-passed`, list the two chosen checks, and move the AI check and the `ContentModerator` port to "future work".
- **`requirements.md`:**
  - F-BOOK-02 rule 5: a manually added book is private until a platform admin approves it; once approved it is a normal catalogue book.
  - Add the #180 and #181 scenarios.
  - Update Q10.
- **`features_priority.md`:** remove "app-level approval" from the F-BOOK-02 cut list.
- **Logs and indexes:** iteration 4 `log.md`, `LLM_LOG.md`, `docs/README.md`, `docs/architecture/api_routes.md`.

## Out of scope

- An LLM or other AI check.
- Re-running the checks for books left `pending-review` while Open Library was down.
- Notifying the creator of a decision.
- Undoing an approval.
- A UI to grant the admin role.
