# Iteration 3 log

### 2026-11-25: Sender names in the group chat (F-GRP-02)

- Every message in the group chat now names its sender, both for the history loaded when the chat opens and for messages pushed live over the socket: both paths build the item through the same `toItem`/`authorOf` code in [`GroupChat.vue`](../../../apps/frontend/src/components/groups/GroupChat.vue).
- The reader's own messages are marked with a gold **You** pill next to the name and a tinted body (`.mine`), so they are clearly theirs. The author is resolved from the group's member list, with the signed-in reader's own profile as a fallback, so the reader's name never shows as "Former member". System messages still have no author.
- **Tests.** Three component tests in [`GroupChat.spec.ts`](../../../apps/frontend/src/components/groups/__tests__/GroupChat.spec.ts): names on the history, names on a live message, and no name on a system message. New e2e [`chat-sender.spec.ts`](../../../apps/frontend/e2e/chat-sender.spec.ts): sends a message to the fixture group, checks the sender's name and the **You** mark, reloads to check the history path, and removes the row again in teardown because the API only soft-deletes. Frontend: 599 tests pass; typecheck, ESLint and Prettier pass. The e2e spec was not run locally, which needs the `.env.e2e` fixtures and the built stack.

### 2026-11-30: Edit and delete my messages from the chat (F-GRP-02)

- Branch `feat-186-187-delete-edit-chat`. Hovering or focusing an own message reveals a three-dot **Message actions** menu; it offers **Edit** and **Delete**. Choosing **Edit** opens an inline field with **Save** and **Cancel**, and a successful save marks the message **edited** next to its time. Deleting replaces the text with **Message deleted** for every reader, replacing the earlier "This message was deleted" wording. The admin keeps **Delete** on any message but never sees **Edit** on another member's message. See [`GroupChat.vue`](../../../apps/frontend/src/components/groups/GroupChat.vue).
- **Backend:** new `PATCH /groups/:groupId/messages/:messageId` (`body`) returns the updated message. [`ChatMessage.editBy`](../../../apps/backend/src/features/group-chat/chat-message.ts) allows only the author, rejects system and deleted messages; [`ChatService.edit`](../../../apps/backend/src/features/group-chat/chat-service.ts) stores first and then pushes `message:edited` with the full DTO, following ADR-0006. New `edited_at` column in migration [`0015_chat_message_edited_at.sql`](../../../apps/backend/src/database/migrations/0015_chat_message_edited_at.sql) and in the DTO. The [API routes doc](../../architecture/api_routes.md) lists the route, `editedAt` and the new socket event.
- **Decision: only the author may edit; the admin's extra power stays delete.** The rules in [requirements](../../requirements/requirements.md) say members delete their own messages and the admin deletes any, and the task explicitly says a reader must not edit another member's message. *Rejected:* letting the admin edit too, which would rewrite someone else's words.
- **Decision: keep the editor open when saving fails.** The error shows above the composer and the attempted text stays in the field, so the reader can retry or cancel instead of losing it.
- **Tests.** New unit cases for author-only edit, deleted/system messages and the service push in [`chat-message.test.ts`](../../../apps/backend/tests/unit/chat-message.test.ts) and [`chat-service.test.ts`](../../../apps/backend/tests/unit/chat-service.test.ts); API and socket coverage in [`chat-api.test.ts`](../../../apps/backend/tests/integration/chat-api.test.ts). Component cases for menu permissions, edit success, cancel, failure and the live `message:edited` push, plus the socket forwarding test. New e2e [`chat-actions.spec.ts`](../../../apps/frontend/e2e/chat-actions.spec.ts) sends, edits, reloads, deletes and hard-deletes its row in teardown. Frontend: 608 tests pass; typecheck, ESLint and Prettier pass. Backend: 312 unit tests pass; the integration suite needs Postgres and was not run locally. The new e2e spec was listed but not run, like the rest of the suite.
A running record of project work and decisions for iteration 3, with the newest entries at the bottom. See the [iteration 2 log](../2/log.md) for earlier work.

## Status

| Area | State |
|---|---|
| Reading sessions (#188, F-READ-01) | Home/book actions continue the existing session; the timer reads it without a start request. 605 unit/component tests and 10 mocked desktop/mobile scenarios pass on `feat/188-continue-session` |
| Explore trending (#197, F-EXP-04) | **Trending this month**: additions in 30 days, ties by newest `published_year`, no year last, then title. Year from Open Library, the add-book form and a backfill script. 481 backend and 621 frontend tests pass on `docs/197-trending-order` after the review fixes |

## Next steps

- Run the live reading session browser test when the shared test fixtures are available.
- Run `pnpm --filter @bookmarked/backend db:backfill-years` once on staging and once on production after migration `0016` is deployed (#197).

## Log

### 2026-11-27: Continue a running reading session (#188, F-READ-01)

- Home and book details show **Continue session** when a session is running and open its book. With no running session, they show **Start session**. The timer uses the existing active-session endpoint to restore the session ID and elapsed time on continuation or refresh. [Issue #188](https://github.com/MESW-LES-2627/les-project-group-6/issues/188) · [Timer page](../../../apps/frontend/src/views/ActiveSessionView.vue)
- On `feat/188-continue-session`, 605 unit and component tests and 10 mocked desktop and mobile browser scenarios passed. Line coverage reached 98.2%, and lint, formatting, typecheck and production build passed. [Browser scenarios](../../../apps/frontend/e2e/continue-session.spec.ts) · [Test guide](../../../apps/frontend/e2e/README.md#deterministic-session-navigation-188)

### 2026-12-01: Before/after screenshots in pull requests

- Added the [`before-and-after`](../../../.claude/skills/before-and-after/SKILL.md) skill and a "Show visual changes in the pull request" section in [`AGENTS.md`](../../../AGENTS.md): when a PR changes a screen, the agent screenshots production (before) and the branch (after) with `agent-browser` and puts a before/after table in the PR description. Screenshots go to `captures/`, which is git-ignored.
- The skill is copied unchanged from [vercel-labs/before-and-after](https://github.com/vercel-labs/before-and-after) at `8306d34`, with its PolyForm Shield license. Its only script formats the Markdown and replaces its own marked block in the description; uploads use `gh pr edit --attach` (GitHub CLI 2.99+).
- **Decision: an agent skill instead of a CI workflow.** *Rejected for now:* a GitHub Action that builds the base and the PR, screenshots every screen with Playwright and posts a diff comment (as group 8 does). Identical screenshots need a seeded local database in CI, and our e2e suite runs against the shared database, so it cannot run on pull requests. The skill needs no CI change but only runs when someone asks their agent, and it has no diff image.

### 2026-12-01: Design for #197, trending order

- Trending will count additions in the last 30 days, with ties broken by a new `published_year` (newest first, no year last), then title. The year comes from Open Library, an optional field on the add-book form, and a one-off backfill script. *Rejected:* 7-day and all-time windows, and sorting by year inside the reading-status SQL. See the [design spec](../../superpowers/specs/2026-12-01-trending-order-design.md). Implementation follows on branch `docs/197-trending-order`.

### 2026-12-01: Trending order by additions and recency (#197, F-EXP-04)

- Implemented the [design spec](../../superpowers/specs/2026-12-01-trending-order-design.md) following the [implementation plan](../../superpowers/plans/2026-12-01-trending-order.md) on branch `docs/197-trending-order`. **Trending this month** counts the readers who added a book in the last 30 days; ties go to the newest `published_year`, books with no year come after, then title. *Most read this week* is unchanged.
- **Backend.** Migration [`0016_book_published_year.sql`](../../../apps/backend/src/database/migrations/0016_book_published_year.sql) adds a nullable `books.published_year` (`c0b855a`, formatting in `4deae48`). `Book.publishedYear` and the `PublishedYear` value object (1000 to the current year), stored by the repository and sent in every book DTO (`6a37948`). `POST /book` accepts `publishedYear` and answers `400` otherwise (`4844c79`). Open Library's `first_publish_year` is imported with the book; an invalid year becomes `null` instead of dropping the book (`e227c06`). `mostAdded` uses `FETCH FIRST n ROWS WITH TIES`, so every book tied at 10th place reaches `ExploreService` (`b77063d`), which asks for a 30-day window, sorts the ties and keeps 10 (`19354bd`).
- **Backfill.** [`backfill-published-years.ts`](../../../apps/backend/src/database/backfill-published-years.ts) (`pnpm --filter @bookmarked/backend db:backfill-years`) asks Open Library one ISBN every 300 ms for books without a year and prints `updated`, `not found` and `skipped` (no ISBN or a failed request); a re-run only touches books still without a year (`97a8bba`). It was not run against any real database.
- **Frontend.** Optional **Year published** field (1000 to this year) on the "Add this book" form; the Explore tab reads **Trending this month** and its empty texts say "this month" (`1d18fdb`). [API routes](../../architecture/api_routes.md) and the README deploy section document the year and the backfill (`9818721`).
- **Decision: the Drizzle store of the backfill lives in its own `published-year-repository.ts`.** ESLint only lets `*-repository.ts`, `*-query.ts` and `*-routes.ts` import Drizzle, so the backfill logic stays plain TypeScript with ports and is unit-tested with fakes. *Rejected:* adding two backfill-only methods to `IBookRepository`, which every fake would have to implement.
- **Tests.** Backend: 475 tests pass on a local Postgres (new unit tests for the year, the catalogue mapping, the trending order and the backfill; integration tests for the 30-day window, the ties, `POST /book` and the backfill store). Frontend: 620 tests pass. Lint, typecheck, format check and builds pass. Playwright was not run (it writes to the shared database).

### 2026-12-01: Review fixes for #197, trending order

- An independent review found nothing blocking; its points were fixed on `docs/197-trending-order`.
- **Ceiling on ties.** In a small deployment 10th place is often "1 reader", so `WITH TIES` could return every book added in 30 days and `ExploreService` would load them all. `mostAdded` now wraps the query in `LIMIT limit × 20` (`MOST_ADDED_CEILING_FACTOR`); ties beyond it are cut arbitrarily. Added to the [design spec](../../superpowers/specs/2026-12-01-trending-order-design.md) (`048824b`).
- **Safer backfill.** It pauses 1 s between requests and stops after 5 failed requests in a row, reporting it with exit code 1, so a 429/503 storm does not mark every book skipped (`5ef7746`). It refuses to run without `DATABASE_URL` and prints the target host and database, never the password ([`database-target.ts`](../../../apps/backend/src/database/database-target.ts), `610bd66`).
- **Year field.** The form now uses the UTC year like the API, and the field is a text input with `inputmode="numeric"` that accepts digits only, because a number input turned text such as "19e" into an empty value and sent no year (`8fb0fd0`). The [API routes](../../architecture/api_routes.md) say `publishedYear` must be a JSON number, `null` or omitted (`9fa7d66`).
- *Not changed, as agreed:* filling the year when `POST /book` hits an existing ISBN, and a test for the request timeout.
- **Tests.** Backend: 481 pass on a local Postgres; frontend: 621 pass. Lint, typecheck, format check and builds pass.

