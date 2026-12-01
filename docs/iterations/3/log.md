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

## Next steps

- Run the live reading session browser test when the shared test fixtures are available.

## Log

### 2026-11-27: Continue a running reading session (#188, F-READ-01)

- Home and book details show **Continue session** when a session is running and open its book. With no running session, they show **Start session**. The timer uses the existing active-session endpoint to restore the session ID and elapsed time on continuation or refresh. [Issue #188](https://github.com/MESW-LES-2627/les-project-group-6/issues/188) · [Timer page](../../../apps/frontend/src/views/ActiveSessionView.vue)
- On `feat/188-continue-session`, 605 unit and component tests and 10 mocked desktop and mobile browser scenarios passed. Line coverage reached 98.2%, and lint, formatting, typecheck and production build passed. [Browser scenarios](../../../apps/frontend/e2e/continue-session.spec.ts) · [Test guide](../../../apps/frontend/e2e/README.md#deterministic-session-navigation-188)

### 2026-12-01: Before/after screenshots in pull requests

- Added the [`before-and-after`](../../../.claude/skills/before-and-after/SKILL.md) skill and a "Show visual changes in the pull request" section in [`AGENTS.md`](../../../AGENTS.md): when a PR changes a screen, the agent screenshots production (before) and the branch (after) with `agent-browser` and puts a before/after table in the PR description. Screenshots go to `captures/`, which is git-ignored.
- The skill is copied unchanged from [vercel-labs/before-and-after](https://github.com/vercel-labs/before-and-after) at `8306d34`, with its PolyForm Shield license. Its only script formats the Markdown and replaces its own marked block in the description; uploads use `gh pr edit --attach` (GitHub CLI 2.99+).
- **Decision: an agent skill instead of a CI workflow.** *Rejected for now:* a GitHub Action that builds the base and the PR, screenshots every screen with Playwright and posts a diff comment (as group 8 does). Identical screenshots need a seeded local database in CI, and our e2e suite runs against the shared database, so it cannot run on pull requests. The skill needs no CI change but only runs when someone asks their agent, and it has no diff image.

### 2026-12-01: Design for #191, count only reading done after joining

- Groups will count only reading done after the member joined and inside the period, in the shared read contracts so challenges and book clubs both follow it. Pages and books metrics get scores, pages are recorded when a session stops (end page above the start page, confirmation when unchanged), books use `finished_on`, and the `streak` metric is removed (existing ones become minutes). *Rejected:* challenge-only rule, splitting sessions at the join time, a server `finished_at`, and a challenge streak without a per-day history. See the [design spec](../../superpowers/specs/2026-12-01-count-reading-after-joining-design.md). Implementation follows on branch `docs/191-count-reading-after-joining`.
