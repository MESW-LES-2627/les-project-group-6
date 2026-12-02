# Iteration 3 log

A running record of project work and decisions for iteration 3, with the newest entries at the bottom. See the [iteration 2 log](../2/log.md) for earlier work.

## Status

| Area | State |
|---|---|
| Reading sessions (#188, F-READ-01) | Home/book actions continue the existing session; the timer reads it without a start request. 605 unit/component tests and 10 mocked desktop/mobile scenarios pass on `feat/188-continue-session` |
| OOP design assets (iteration 3) | Domain model and component diagram updated; four existing patterns and four code smells documented; the duplicated profile-visibility rule is refactored to a `CanViewProfile` Specification |

## Next steps

- Run the live reading session browser test when the shared test fixtures are available.
- Add the second design-pattern refactoring for the OOP deliverable (the teammate's pattern) and link it from the design report.
- Extract the `DatePeriod` and `MembershipList` refactorings from [6.2 and 6.3](../../design.md#62-duplicated-code-challenge-and-round-periods) when there is time.

## Log

### 2026-11-25: Sender names in the group chat (F-GRP-02)

- Every message in the group chat now names its sender, both for the history loaded when the chat opens and for messages pushed live over the socket: both paths build the item through the same `toItem`/`authorOf` code in [`GroupChat.vue`](../../../apps/frontend/src/components/groups/GroupChat.vue).
- The reader's own messages are marked with a gold **You** pill next to the name and a tinted body (`.mine`), so they are clearly theirs. The author is resolved from the group's member list, with the signed-in reader's own profile as a fallback, so the reader's name never shows as "Former member". System messages still have no author.
- **Tests.** Three component tests in [`GroupChat.spec.ts`](../../../apps/frontend/src/components/groups/__tests__/GroupChat.spec.ts): names on the history, names on a live message, and no name on a system message. New e2e [`chat-sender.spec.ts`](../../../apps/frontend/e2e/chat-sender.spec.ts): sends a message to the fixture group, checks the sender's name and the **You** mark, reloads to check the history path, and removes the row again in teardown because the API only soft-deletes. Frontend: 599 tests pass; typecheck, ESLint and Prettier pass. The e2e spec was not run locally, which needs the `.env.e2e` fixtures and the built stack.

### 2026-11-27: Continue a running reading session (#188, F-READ-01)

- Home and book details show **Continue session** when a session is running and open its book. With no running session, they show **Start session**. The timer uses the existing active-session endpoint to restore the session ID and elapsed time on continuation or refresh. [Issue #188](https://github.com/MESW-LES-2627/les-project-group-6/issues/188) · [Timer page](../../../apps/frontend/src/views/ActiveSessionView.vue)
- On `feat/188-continue-session`, 605 unit and component tests and 10 mocked desktop and mobile browser scenarios passed. Line coverage reached 98.2%, and lint, formatting, typecheck and production build passed. [Browser scenarios](../../../apps/frontend/e2e/continue-session.spec.ts) · [Test guide](../../../apps/frontend/e2e/README.md#deterministic-session-navigation-188)

### 2026-11-30: Edit and delete my messages from the chat (F-GRP-02)

- Branch `feat-186-187-delete-edit-chat`. Hovering or focusing an own message reveals a three-dot **Message actions** menu; it offers **Edit** and **Delete**. Choosing **Edit** opens an inline field with **Save** and **Cancel**, and a successful save marks the message **edited** next to its time. Deleting replaces the text with **Message deleted** for every reader, replacing the earlier "This message was deleted" wording. The admin keeps **Delete** on any message but never sees **Edit** on another member's message. See [`GroupChat.vue`](../../../apps/frontend/src/components/groups/GroupChat.vue).
- **Backend:** new `PATCH /groups/:groupId/messages/:messageId` (`body`) returns the updated message. [`ChatMessage.editBy`](../../../apps/backend/src/features/group-chat/chat-message.ts) allows only the author, rejects system and deleted messages; [`ChatService.edit`](../../../apps/backend/src/features/group-chat/chat-service.ts) stores first and then pushes `message:edited` with the full DTO, following ADR-0006. New `edited_at` column in migration [`0015_chat_message_edited_at.sql`](../../../apps/backend/src/database/migrations/0015_chat_message_edited_at.sql) and in the DTO. The [API routes doc](../../architecture/api_routes.md) lists the route, `editedAt` and the new socket event.
- **Decision: only the author may edit; the admin's extra power stays delete.** The rules in [requirements](../../requirements/requirements.md) say members delete their own messages and the admin deletes any, and the task explicitly says a reader must not edit another member's message. *Rejected:* letting the admin edit too, which would rewrite someone else's words.
- **Decision: keep the editor open when saving fails.** The error shows above the composer and the attempted text stays in the field, so the reader can retry or cancel instead of losing it.
- **Tests.** New unit cases for author-only edit, deleted/system messages and the service push in [`chat-message.test.ts`](../../../apps/backend/tests/unit/chat-message.test.ts) and [`chat-service.test.ts`](../../../apps/backend/tests/unit/chat-service.test.ts); API and socket coverage in [`chat-api.test.ts`](../../../apps/backend/tests/integration/chat-api.test.ts). Component cases for menu permissions, edit success, cancel, failure and the live `message:edited` push, plus the socket forwarding test. New e2e [`chat-actions.spec.ts`](../../../apps/frontend/e2e/chat-actions.spec.ts) sends, edits, reloads, deletes and hard-deletes its row in teardown. Frontend: 608 tests pass; typecheck, ESLint and Prettier pass. Backend: 312 unit tests pass; the integration suite needs Postgres and was not run locally. The new e2e spec was listed but not run, like the rest of the suite.

### 2026-12-02: OOP design assets for iteration 3

- **Domain model (updated).** Added [2.2.4 Iteration 3](../../design.md#224-iteration-3) and the [iteration 3 class diagram](../../oop_assets/class_diagram_iteration_3.png) with its [Mermaid source](../../oop_assets/class_diagram_iteration_3.md). Iteration 3 adds behaviour to existing classes rather than a new aggregate: `ChatMessage.editedAt`/`editBy`, the shared `GroupRoster` read model used by invites and membership changes, the leaderboard `ScoreStrategy`, and the new `CanViewProfile` specification.
- **Component diagram (updated).** Added [3.4 Iteration 3](../../design.md#34-iteration-3) and the [iteration 3 component diagram](../../oop_assets/component_diagram_iteration_3.png) with its [Mermaid source](../../oop_assets/component_diagram_iteration_3.md). The invite feature is shown separately from group membership, and the chat, reading-session and books services show their new responsibilities.
- **Patterns documented (4).** State ([5.1](../../design.md#51-reading-status-transitions--state)), Observer ([5.2](../../design.md#52-reacting-to-domain-events--observer)), Adapter ([5.3](../../design.md#53-finding-books-outside-our-database--adapter-port)) and Strategy ([5.4](../../design.md#54-scoring-the-challenge-leaderboard-strategy)). Each section maps the pattern roles to the real classes and files, explains why the pattern fits and gives the trade-off.
- **Code smells documented (4).** Streak shotgun surgery ([6.1](../../design.md#61-shotgun-surgery-the-streak-rules)), duplicated challenge/round date rules ([6.2](../../design.md#62-duplicated-code-challenge-and-round-periods)), duplicated group membership ([6.3](../../design.md#63-duplicated-code-group-membership)) and duplicated profile visibility ([6.4](../../design.md#64-duplicated-code-profile-visibility-fixed)). Each one names the evidence, the design consequence and a possible refactoring.
- **Pattern implementation: profile visibility (Specification).** `UserService` and `ReviewService` both wrote the same "owner, public, or friend" rule. It now lives in [`CanViewProfile`](../../../apps/backend/src/features/user/profile-visibility.ts); the review service skips the friend lookup when the owner or a public profile makes it unnecessary. New unit tests in [`profile-visibility.test.ts`](../../../apps/backend/tests/unit/profile-visibility.test.ts); the existing user and review service tests still pass (43 tests in the three files). Backend typecheck and ESLint pass.
- **OOP index.** [`docs/oop_assets/iteration_3.md`](../../oop_assets/iteration_3.md) links the four deliverables and maps each pattern and smell to its file, so the folder is self-contained.
- **Decision: document four patterns and four smells, and implement one refactoring.** The professor asks for 2–4 of each, so four keeps the report complete without adding pattern decoration. The Specification is the one refactoring that removes real duplication today; the date-period and membership refactorings are documented but left for a follow-up because they touch two aggregates each. *Rejected:* adding a pattern only to show one, which would violate the proportionality rule in the OOP review skill.
