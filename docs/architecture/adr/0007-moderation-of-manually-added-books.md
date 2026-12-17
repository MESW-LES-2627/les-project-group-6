# ADR-0007: Moderation of Manually Added Books (State, Observer, Chain of Responsibility)

- **Status:** Accepted (2026-12-15, implemented without the AI check, see [Amendment](#amendment-2026-12-15-no-ai-check-yet))
- **Date:** 2026-12-15
- **Deciders:** Group 6
- **Context area:** Book catalogue, moderation (`apps/backend`)

## Context

A reader can add a book that no catalogue knows (F-BOOK-02). Today such a book has `isCommunityAdded = true` and stays private to its creator forever. A challenge admin can let it count for its creator in one challenge (#178, [`GroupBookRequest`](../../../apps/backend/src/features/groups/book-requests/group-book.ts)).

Two new stories let a manually added book become public for everyone:

- **#180, platform approval.** A platform admin opens a moderation queue, sees each pending book with its details and who added it, and approves or rejects it. An approved book can be found and opened by every reader. A rejected book stays visible only to its creator; others get "not found". Regular readers cannot open the queue.
- **#181, AI pre-moderation.** An AI check runs on each manually added book. An offensive book is marked **flagged** with a reason and goes to the top of the queue. A clean book is marked **AI check passed** and still waits for an admin. When the AI service fails, the book is still created as **pending review** without an AI result. The AI only flags; the final decision stays with an admin.

Constraints:

- The backend is grouped by feature (DDD style). The book is the [`Book`](../../../apps/backend/src/features/book/book.ts) aggregate, and [`BookService.addMissingBook`](../../../apps/backend/src/features/book/book-service.ts) creates it.
- Patterns already in the code: State ([`ReadingState`](../../../apps/backend/src/features/reading/status/reading-state.ts)), Observer ([`SessionCompletedListener`](../../../apps/backend/src/features/reading/session/reading-session-service.ts), [`GroupEventListener`](../../../apps/backend/src/features/groups/group/group-events.ts)), Adapter behind a port ([`BookCatalog`](../../../apps/backend/src/features/book/book-catalog.ts) and `OpenLibraryCatalog`), Decorator (`CachedBookCatalog`) and Null Object (`DenyAllAuthProvider`, `NoopChatNotifier`).
- There is no platform admin role today. Group roles (`group_members.role`) only apply inside a group.
- Adding a book must stay fast and must not fail because an outside service is down.

## Decision

### 1. State: the book's moderation lifecycle

A manually added book gets a moderation state. Each state is a class that says which transitions it allows and who can see the book, as `ReadingState` does for the reading status.

| State | Meaning | Who sees the book |
|---|---|---|
| `pending-review` | Just added; no AI result yet (or the AI failed) | Its creator |
| `flagged` | An automatic check found a problem; has a reason | Its creator |
| `checks-passed` | Every automatic check passed; waits for an admin | Its creator |
| `approved` | A platform admin approved it | Everyone |
| `rejected` | A platform admin rejected it; has a reason | Its creator |

```mermaid
stateDiagram-v2
  [*] --> pending_review: reader adds a book
  pending_review --> flagged: a check flags it
  pending_review --> checks_passed: every check passes
  pending_review --> approved: admin approves
  pending_review --> rejected: admin rejects
  flagged --> approved: admin approves
  flagged --> rejected: admin rejects
  checks_passed --> approved: admin approves
  checks_passed --> rejected: admin rejects
  approved --> [*]
  rejected --> [*]
```

A sketch of the shape, matching `ReadingState`:

```ts
export abstract class ModerationState {
  abstract readonly type: ModerationStatusType;
  /** Whether a reader other than the creator can find and open the book. */
  abstract readonly isPublic: boolean;

  flag(reason: string): ModerationState { throw new InvalidModerationTransitionError(this.type, 'flagged'); }
  passChecks(): ModerationState { throw new InvalidModerationTransitionError(this.type, 'checks-passed'); }
  approve(): ModerationState { throw new InvalidModerationTransitionError(this.type, 'approved'); }
  reject(reason: string): ModerationState { throw new InvalidModerationTransitionError(this.type, 'rejected'); }

  isVisibleTo(viewer: UserId, creator: UserId): boolean {
    return this.isPublic || viewer.equals(creator);
  }
}
```

Catalogue books (imported from Open Library) have no moderation state: they are public as today.

### 2. Observer: start pre-moderation after the book is saved

`BookService.addMissingBook` saves the book and shelves it, as today. Then it publishes a `BookAddedManually` event to its listeners. A `PreModerationListener` runs the automatic checks and stores the result (`flagged` or `checks-passed`).

The book is saved first. A failing or slow check therefore cannot block or undo the creation. When the AI is unavailable, the listener records nothing and the book stays `pending-review` (#181). Listeners are best-effort and logged, as in `ReadingSessionService.finish`. The request does not wait for them.

```ts
export interface BookAddedManuallyListener {
  bookAddedManually(event: { bookId: BookId; addedBy: UserId; at: Date }): Promise<void>;
}
```

Later reactions (for example, telling the creator their book was approved) become new listeners, not edits in `BookService`.

### 3. Chain of Responsibility: the automatic checks

Pre-moderation runs a chain of checks. Each check either flags the book with a reason, which stops the chain, or passes it to the next check. Cheap, deterministic checks come first and the AI comes last, so the AI is only called when the simple checks find nothing.

Example order: `SimilarTitleCheck` (a book with a very similar title and author exists, F-BOOK-02 rule 8) → `BannedWordsCheck` (a word list) → `AiContentCheck`. Exact ISBN duplicates are already refused when the book is created (`books_isbn13_key`, `IsbnTakenError`), so they need no check.

A check is added, removed or moved by changing the list in the composition root. The other checks do not change.

```ts
export type CheckResult =
  | { verdict: 'flag'; reason: string }
  | { verdict: 'pass' }
  /** The check could not run (AI down): the book stays pending. */
  | { verdict: 'unknown' };

export interface ModerationCheck {
  check(book: Book): Promise<CheckResult>;
}

/** Runs the checks in order; the first one that does not pass ends the chain. */
export class ModerationChain {
  constructor(private readonly checks: readonly ModerationCheck[]) {}

  async run(book: Book): Promise<CheckResult> {
    for (const step of this.checks) {
      const result = await step.check(book);
      if (result.verdict !== 'pass') return result;
    }
    return { verdict: 'pass' };
  }
}
```

The list-based chain is chosen over linked handlers with `setNext()`: the order is visible in one place, and a check does not need to know the next one.

> **Amendment (2026-12-15):** the implementation now follows the GoF form instead: `ModerationCheck` is an abstract class that holds a `next` check, `setNext()` links them, and `handle(book)` calls `next.handle(book)` only when the book passes. `ModerationChain` was removed. The order is still built in one place, `ApiBuilder.withBooks()`, with `setNext()` calls. The rest of this decision (cheap checks first, the first non-pass ends the chain, a check that throws counts as `unknown`, checks never approve or reject) is unchanged.

### 4. Adapter and Null Object: the AI behind a port

`AiContentCheck` depends on a `ContentModerator` port, not on an AI vendor:

```ts
export interface ContentModerator {
  /** Never throws: answers 'unknown' when the service is down, slow or not configured. */
  review(text: { title: string; description: string | null; authors: readonly string[] }): Promise<CheckResult>;
}
```

- `LlmContentModerator` is the adapter for the chosen LLM API. It translates the request and the answer, with a timeout.
- `NoopContentModerator` always answers `unknown`. It is used in tests, in local work and when the API key is missing, like `NoopChatNotifier` and `DenyAllAuthProvider`. With it, books stay `pending-review` and admins still review them.

The choice of LLM vendor is left to a later ADR. It only changes the adapter.

### 5. Platform-admin access to the queue

A `requirePlatformAdmin` middleware is added after `authenticate` and `requireUser` in the existing Express chain ([`middleware/auth.ts`](../../../apps/backend/src/middleware/auth.ts)). It answers `403` when the signed-in user is not a platform admin (#180, last scenario). The middleware chain is itself a Chain of Responsibility, so this is one more handler, not a new mechanism.

The queue (`GET /admin/books/moderation`) lists `flagged` books first, then `checks-passed` and `pending-review`, oldest first. `POST /admin/books/:id/approve` and `POST /admin/books/:id/reject` (with a reason) call the state's transitions.

## Considered options

| Option | Why not chosen |
|---|---|
| **Chain of Responsibility for the whole escalation "AI → platform admin"** | The AI never decides (#181: the final decision stays with an admin), so it is not a handler that can end the request. The admin acts later and asynchronously from a queue, not as the next synchronous handler. Group approval (#178) is a different scope (one book, one reader, one challenge), not a lower escalation level. CoR fits only the automatic checks. |
| **A status string and `switch`/`if` in `BookService`** | The transition and visibility rules would spread across the service, the repository and the routes. `ReadingState` exists for the same reason. |
| **Run the AI check inside the add-book request** | It slows or blocks creation on an outside call, and when the AI fails the book could not be created, which breaks the "AI is unavailable" scenario of #181. |
| **Linked handlers with `setNext()`** | Works, but the order is hidden across objects. A list in the composition root is simpler and still lets each check stay independent. |

## Consequences

### Positive

- The moderation rules live in one place per state. Adding a state (for example, `appealed`) means adding a class.
- Creating a book never depends on the AI. A failure leaves it `pending-review`.
- New checks are added or reordered without editing the others. The AI is called only when the cheap checks pass.
- Tests run without an AI: `NoopContentModerator` and fake checks.
- It reuses patterns the team already knows (State, Observer, Adapter, Null Object).

### Negative / risks

- **More classes:** five state classes, the chain, three checks, the port, two adapters and a listener. *Mitigation:* each is small and follows an existing model in the code.
- **Wiring:** the listener and the chain must be built in [`ApiBuilder`](../../../apps/backend/src/api/api-builder.ts) (`withBooks`), and the LLM adapter in `server.ts`. Forgetting the listener means books stay `pending-review`, which is safe.
- **A migration:** `books` needs `moderation_status`, `moderation_reason` and `created_by` (the creator is only known from the library today, and #180 shows who added the book). Users need a platform-admin flag. Existing manually added books start as `pending-review`.
- **Requirements change:** F-BOOK-02 rule 5 says a manually added book "never becomes public; there is no app-level approval", and question Q10 in [requirements.md](../../requirements/requirements.md) says there is no app-level administrator (decided 2026-12-03). [features_priority.md](../../requirements/features_priority.md) lists app-level approval as cut. These must be updated if this ADR is accepted.
- **Visibility queries:** the repository's `isCommunityAdded = false` filters (search, Explore, trending) must also accept `approved` books. *Mitigation:* one shared query condition from the state's `isPublic`.
- **The AI result is not run again** if the AI was down. *Mitigation:* admins review pending books anyway; a retry job can be added later.

## Amendment (2026-12-15): no AI check yet

This is a university project with no paid AI service, so the first implementation keeps the State, Observer and Chain of Responsibility design but **runs no AI**:

- **The chain** (wired in `ApiBuilder.withBooks`) has two deterministic checks:
  1. `DuplicateTitleCheck` flags a book when a public book (catalogue or approved) has a similar title (pg_trgm similarity ≥ 0.5 on folded titles) and shares an author (F-BOOK-02 rule 8).
  2. `IsbnCatalogCheck` asks Open Library through a new `BookCatalog.lookupIsbn`, which answers `found`, `not-found` or `unavailable`. The check flags an ISBN that belongs to a clearly different title. `unavailable` ends the chain as `unknown`, so the book stays `pending-review` (the "service unavailable" scenario of #181).
- **Dropped:** the banned-word check, the `ContentModerator` port, `LlmContentModerator` and `NoopContentModerator`. An AI check can be added later as one more `ModerationCheck` at the end of the list, with no other change.
- **Renamed:** the `ai-passed` state is `checks-passed`.
- **Writes:** the listener and the admin decisions store a state with a compare-and-set update (`IBookRepository.updateModeration(book, expected)`). A decision taken while the checks run therefore wins, and a book deleted meanwhile is never written back.
- **Platform admins:** `users.is_platform_admin`, granted with SQL only.
- **Requirements:** F-BOOK-02 rule 5, the new rule 9, Q10 and [features_priority.md](../../requirements/features_priority.md) were updated.

Spec: [2026-12-15-book-moderation-design.md](../../superpowers/specs/2026-12-15-book-moderation-design.md).

## References

- GitHub issues #180 (platform approval) and #181 (AI pre-moderation), #178 (group approval)
- [Requirements: F-BOOK-02](../../requirements/requirements.md)
- [design.md §5](../../design.md): existing design patterns (State, Observer, Adapter)
- [Refactoring Guru: State](https://refactoring.guru/design-patterns/state), [Observer](https://refactoring.guru/design-patterns/observer), [Chain of Responsibility](https://refactoring.guru/design-patterns/chain-of-responsibility)
