# E2E tests

Playwright tests of the main path of every route (#127, [spec](../../../docs/superpowers/specs/2026-11-13-e2e-tests-design.md)). They run against the built frontend, the backend and the **shared database**, as a dedicated test user.

## Fixtures (once, by hand)

1. A Supabase test user with a finished profile.
2. The seeded book "Emma" on the test user's shelf with status **in progress** (`in-progress` in the database; starting a session would otherwise change it); its id is `E2E_BOOK_ID`.
3. A group named `E2E fixture group` owned by the test user; its id is `E2E_GROUP_ID`.
4. A second Supabase user that has **not** finished its profile.

## Run locally

    cp .env.e2e.example .env.e2e   # fill in the values
    pnpm test:e2e                  # starts the backend and the preview if they are not running
    pnpm exec playwright show-report

## Rules

- Tests only change what they can undo (reading sessions, shelf entries). Teardown runs even when a test fails.
- One exception: `streak.spec.ts` logs pages on the fixture book, which counts today for the test user's streak (F-READ-04). The page is restored; the counted day stays, which is harmless because a day only counts once.
- `library-add-book.spec.ts` takes the fixture book off the shelf, adds it again through the modal and restores its status, page and dates in teardown. A shelf entry is reversible, and the book, its tags and its folders are not touched.
- `chat-sender.spec.ts` sends one message to the fixture group's chat and removes that row again with a guarded `DELETE` (its id, group, author and body) because the API only soft-deletes. It never edits or deletes another reader's message.
- `chat-actions.spec.ts` sends its own message, edits it through the three-dot menu, deletes it, and hard-deletes the row with the same guarded `DELETE`. The permission rules (no editing or deleting another member's message) are covered by the component and backend tests, because the shared fixture has a single test user.
- The new-group test never submits. Do not add tests that create groups or books: there is no delete route.
- Never write to other users' rows, truncate or reseed.

## CI

`.github/workflows/e2e.yml` runs on pushes to `main` and on manual dispatch. It is not a pull request check.

## Deterministic recovery/auth regression

`recovery.spec.ts` runs separately with `pnpm exec playwright test --config playwright.recovery.config.ts` from `apps/frontend`. Install Chromium with `pnpm exec playwright install chromium` first. The configuration uses a frontend-only preview on port 4175, synthetic Supabase network fixtures, desktop/mobile Chromium and no shared account or database. It does not read `.env.e2e` or run `auth.setup.ts`. The ordinary stack configuration ignores this file. See the [recovery guide](../../../docs/architecture/password-recovery.md) for external setup and live verification gaps.

## Deterministic session navigation (#188)

From `apps/frontend`, run `corepack pnpm exec playwright test --config playwright.session.config.ts`. This configuration uses desktop/mobile Chromium and an isolated frontend preview on port 4176, with its build under `dist-ssr/session`. `continue-session.spec.ts` restores a synthetic Supabase session and mocks the API at the network boundary; it never starts the backend or reads `.env.e2e`. The ordinary stack configuration excludes it.

The scenarios cover Start with no running session, Continue from Home and another book, refresh, stale direct URLs, finish/cancel, refreshed personal reading speed on return to the profile (#242), and failed active-session lookup. Request counters verify that continuing and refresh send no new `POST /reading-sessions` and that the profile requests statistics again after a finish. The live-stack `session.spec.ts` now supports an already-running fixture session and only removes sessions the test creates; that live suite requires approved fixtures and was not run for this change.

## Deterministic friends list (#185, F-SOC-01)

From `apps/frontend`, run `pnpm test:e2e:friends` (or `corepack pnpm exec playwright test --config playwright.friends.config.ts`). This configuration uses desktop/mobile Chromium and an isolated frontend preview on port 4177, with its build under `dist-ssr/friends`. `friends.spec.ts` restores a synthetic Supabase session and mocks `GET /me/friends` and `DELETE /friends/:userId`, so it covers the four acceptance scenarios (see both friends on the profile, open a profile, remove a friend, empty state to Explore) without the shared account or database. The ordinary stack configuration excludes it.
