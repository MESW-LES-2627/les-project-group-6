# LLM Usage Log - Iteration 3

## Template

````markdown
### YYYY-MM-DD: [Short Topic / Task Description]

- **Date:** YYYY-MM-DD
- **Author:** [Name]
- **Model:** [e.g. Gemini 3.8 Flash, Claude Sonnet 4.6, GPT-4o]
- **Tool:** [e.g. Antigravity, ChatGPT, Cursor, GitHub Copilot]
- **Domain:** [e.g. docs, database, architecture, frontend, backend, testing]

#### Prompt
```text
[Insert prompt here]
```

#### Explanation of Changes
[Brief explanation of what was changed, generated, or decided.]
````

---

## Logs

### 2026-11-24: Invite friends to an existing group, including pending invites

- **Date:** 2026-11-24
- **Author:** Nimot Imran
- **Model:** DeepSeek V4.1 Flash Free
- **Tool:** OpenCode
- **Domain:** backend, frontend, testing, docs

#### Prompt
```text
Implement inviting friends to an existing group (admin only), while ensuring invites work both during group creation and after creation.
Scenario: group admin of an existing group invites friend Ana -> Ana receives a group invite.
Scenario: if Ana is already a member or has a pending invite -> admin cannot invite her again.
Scenario: a non-admin member must not see the invite option.
Make sure both the invite while creating the group and an existing group invite is working.
```

#### Explanation of Changes
Added `GET /groups/:id/invites` (admin only) through `IGroupInviteRepository.pendingForGroup`, `GroupInviteService.pendingForGroup` and `groupInviteRoutes`, so the invite list knows which friends already have an unanswered invite. `InviteFriends.vue` now loads friends and pending invites together and shows a pending friend as a disabled **Invited** row instead of letting the admin click and get a server error. Kept the existing creation-time invite flow in `CreateGroupView.vue` unchanged. Added backend unit and repository tests for the admin-only list, a component test for the disabled state, an API client case, and challenge-page tests for the admin invite, the pending-invite block and the non-admin view. The challenge creation test now also asserts that the selected friend is invited. Updated `docs/architecture/api_routes.md`, the iteration log and this LLM log.


### 2026-11-24: Fix the empty invite list and the groups page after a failed request

- **Date:** 2026-11-24
- **Author:** Nimot Imran
- **Model:** DeepSeek V4.1 Flash Free
- **Tool:** OpenCode
- **Domain:** frontend, testing, docs

#### Prompt
```text
the group does not appear on the invited user's page, and there is no button to add user to existing group

this is the message I got
Admin & settings
Invite friends
All your friends are already here.
```

#### Explanation of Changes
Found that `InviteFriends.vue` loaded friends and the admin-only pending-invite list with one `Promise.all`, so a failing pending request emptied the friend list and left the "All your friends are already here" message; `GroupsView.vue` used the same pattern for the reader's groups and invites, so a failing invite request hid the groups. Both now load the two requests independently, with separate empty states ("You have no friends to invite yet" with a link to Explore, or "All your friends are already in this group") and an error that replaces the empty state when friends cannot load. Added a component test for a failed pending request and a groups-page test for a failed invite request, and updated the book club error test. Updated the iteration log.

### 2026-11-27: Continue a running reading session (#188)


### 2026-11-25: Sender names in the group chat

- **Date:** 2026-11-25
- **Author:** Nimot Imran
- **Model:** DeepSeek V4.1 Flash Free
- **Tool:** OpenCode
- **Date:** 2026-11-27
- **Author:** Segun Adesanya
- **Model:** GPT-6 (Codex)
- **Tool:** Codex
- **Domain:** frontend, testing, docs

#### Prompt
```text
Implement this feature, 
As a group member, I want to see the sender each message, so that I can follow the conversation.
```

#### Explanation of Changes
Kept the existing sender-name rendering in `GroupChat.vue` and made it explicit: the author is resolved from the group's member list with the signed-in reader's own profile as a fallback, and a new `isMine` helper marks the reader's messages with a gold **You** pill and a tinted body. History loaded on open and live socket pushes share the same mapping, so both show names. Added three component tests (history names, live names, no name on system messages) and a new e2e spec `chat-sender.spec.ts` that sends a message, checks the name and the **You** mark, reloads to cover the history path, and hard-deletes its own message row in teardown. Documented the e2e cleanup in `e2e/README.md` and updated the iteration log and status row. No commit yet, as requested.

### 2026-11-30: Edit and delete messages in the group chat

- **Date:** 2026-11-30
- **Author:** Nimot Imran
- **Model:** DeepSeek V4.1 Flash Free
- **Tool:** OpenCode
- **Domain:** backend, database, frontend, testing, docs

#### Prompt
```text
Implement message actions in the group chat, use should be able to edit and delete their message


```

#### Explanation of Changes
Added a three-dot **Message actions** menu to `GroupChat.vue`, shown on the reader's own messages (and for the admin on any message, where it only offers Delete). Edit opens an inline field with Save and Cancel; a successful save marks the message "edited" next to its time, and Delete shows **Message deleted**. On the backend, `ChatMessage.editBy` allows only the author (not the admin) and rejects system or deleted messages, `ChatService.edit` stores before pushing `message:edited`, the new `PATCH /groups/:groupId/messages/:messageId` route serves it, and migration `0015_chat_message_edited_at.sql` adds `edited_at`, exposed as `editedAt` in the DTO. Updated the frontend API client, socket wrapper, types and the API route docs. Added unit, integration (not run locally: needs Postgres), component, socket and a new `chat-actions.spec.ts` e2e test that edits, reloads and deletes its own message, then hard-deletes the row in teardown. Frontend: 608 tests pass, typecheck, ESLint and Prettier pass; backend: 312 unit tests pass. Updated the iteration log and status row. No commit yet, as requested.



Now lets work on issue #188

Remember, this is iteration 3, so logs and co should be under dedicated folders for iteration 3, my log name is Segun Adesanya, just like it was in previous logs in previous iterations.
```

#### Explanation of Changes
Updated Home and book details to continue a running session and made the timer restore the existing session before deciding whether a start request is needed. Added unit and component coverage and mocked desktop and mobile browser tests for continuation, refresh, and session creation. Recorded the work in iteration 3 and updated the documentation index and agent instructions to point to the current logs.

### 2026-12-02: OOP design assets for iteration 3

- **Date:** 2026-12-02
- **Author:**  Nimot Imran
- **Model:** DeepSeek V4.1 Flash Free
- **Tool:** OpenCode
- **Domain:** docs, architecture, backend, testing

#### Prompt
```text


Add 2-4 patterns. implement one design pattern implementation and document existing code smells and possible refactorings
```

#### Explanation of Changes
Updated `docs/design.md` with the iteration 3 domain model (2.2.4) and component diagram (3.4), added the Strategy pattern (5.4) to the existing State, Observer and Adapter sections, and added three code smells (6.2 challenge/round periods, 6.3 group membership, 6.4 profile visibility) next to the existing streak smell. Added `docs/oop_assets/class_diagram_iteration_3.md`/`.png` and `docs/oop_assets/component_diagram_iteration_3.md`/`.png` as Mermaid sources and generated PNGs, plus `docs/oop_assets/iteration_3.md` as the OOP index. Implemented one pattern: the duplicated profile-visibility rule is now the `CanViewProfile` Specification in `apps/backend/src/features/user/profile-visibility.ts`, used by `UserService` and `ReviewService`, with unit tests in `apps/backend/tests/unit/profile-visibility.test.ts`. Updated `docs/README.md`, the iteration 3 log and this LLM log. Verified the three affected backend test files (43 tests), backend typecheck and ESLint.
### 2026-12-01: Before/after screenshots skill for pull requests

- **Date:** 2026-12-01
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** tooling, docs

#### Prompt
```text
ok, so, can we add this skill in the repo and add the line to the agents md? this will do what? add the changes to the pr description? after vs before?
```

#### Explanation of Changes
Compared group 8's screenshot workflow (Playwright in CI, before/after/diff PR comment) with Vercel's `before-and-after` agent skill and chose the skill. Reviewed the skill's files, copied them unchanged into `.claude/skills/before-and-after/` with the license, added a "Show visual changes in the pull request" section to `AGENTS.md`, git-ignored `captures/`, and updated the README and the iteration 2 log.

### 2026-12-01: Clickable cards for people, books and groups

- **Date:** 2026-12-01
- **Author:** João Taveira
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code (impeccable skill)
- **Domain:** frontend, testing

#### Prompt
```text
User story: As a user, I want to click a whole card (person, book, group) with a hover effect, so that navigation feels natural and needs fewer buttons. [Scenarios: open a profile from Explore, hover feedback, keyboard access.] Notes: Replace buttons like "View profile" where the whole card can be the link.
where would you apply changes seeing this user story ? use the impeccable skill for the possible changes in UI you would like to do.
[...] implement 1-7 and also fix the gaps
```

#### Explanation of Changes
Proposed and then built a shared whole-card link pattern in `main.css` (one stretched link per card, buttons above it, a row tint or cover lift on hover, a focus ring around the card). Applied it to the Explore reader, book and trending cards, the group cards, the Home groups list and the library book card, removing the View / Open buttons. Also linked leaderboard readers and Home friend requests to their profiles and replaced the profile's dead `href="#"` links. Added unit tests and an e2e test, checked hover and focus in Chrome, and fixed a curved row separator found in that check.

### 2026-12-02: Profile streak count and redesign (#193, #194)

- **Date:** 2026-12-02
- **Author:** João Taveira
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code (VS Code)
- **Domain:** backend, frontend, testing, docs

#### Prompt
```text
[Pasted issues #193 "Count the streak on my profile" (F-READ-04) and #194 "Redesign the streak
on the profile", with their Gherkin]
this second one is mainly when visiting other profiles and seeing the streak
give me a plan to do these 2 user stories

1- per day
2- i think the calendar was empy
3- the full 28-day callendar
make the fixes show me how they look DONT COMMIT NOTHING AS USUSAL
for UI use the impeccable skill !
```

#### Explanation of Changes
Planned both stories, then implemented them. Backend: the streak rule became "5 counted minutes in total per day" (`dayMinutesCountForStreak`, `StreakService.recordSession`, which adds up the day's sessions), the calendar sums minutes per day, and one `StreakService.summaryFor` now feeds `GET /me/streak` and the new `streak` field of `GET /users/:username`, so Home, my profile and a friend's profile cannot disagree. Frontend: `UserView` stopped making up the calendar from the streak count (the empty-calendar bug), and the new `ReadingStreak.vue` (designed with the impeccable skill) replaced `StreakCalendar.vue` on both profiles with current and best streak, a line about today, ribbons for runs of reading days, and empty states for my profile and a friend's. Added and updated unit, integration, component and e2e tests, and updated the requirements, API docs, READMEs, design report and the iteration log. Checked the result with mocked-API screenshots on desktop and mobile. No commit, as requested.

### 2026-12-02: Friend profile redesign and local test setup (#194)

- **Date:** 2026-12-02
- **Author:** João Taveira
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code (VS Code)
- **Domain:** frontend, backend, testing, docs

#### Prompt
```text
como e que eu testo com o site mesmo
faz o 1 e 2 por mim ?
mano caga nisso faz so local
[screenshot of Bruno Costa's profile] the streak looks better but the friend profile still looks trash, make it beter
```

#### Explanation of Changes
Set up a local Supabase (CLI on Colima, config outside the repo), pointed the dev `.env` files at it, applied the missing migration 0015 locally and ran the seed. Then rebuilt the friend profile with the impeccable skill to match my own profile: currently reading (no Continue button), shelf, reviews with larger covers, Lora titles, dates and "You gave it" on books we both rated, and the streak and reading time in the right column. The backend now returns a visible reader's books in progress and finished on `GET /users/:username`, without folders or tags. Accepting a request now reloads the profile. Found that local backend test runs truncated `bookmarked_dev` (the test helper falls back to it); restored the seed, migrated `bookmarked_test` and ran the suite there (464/464), and recorded the incident and a follow-up in the iteration log. No commit, as requested.

### 2026-12-01: Design spec for #201, library fuzzy search

- **Date:** 2026-12-01
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs, architecture

#### Prompt
```text
ok, so, i need you know to go to the https://github.com/orgs/MESW-LES-2627/projects/23/views/11 and read the user stories that are assigned to me, (not the pet one) and create a spec implementation guide to each one with me. Gather information with me. When its done we will implement with subagents
```

#### Explanation of Changes
Read the story on the project board and the code it touches, asked the author one question at a time about the open choices, and wrote [`2026-12-01-library-fuzzy-search-design.md`](../../superpowers/specs/2026-12-01-library-fuzzy-search-design.md) with the agreed decisions, the rejected options, the backend and frontend changes and the tests.

### 2026-12-01: Implement #201, library fuzzy search

- **Date:** 2026-12-01
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, database, testing, docs

#### Prompt
```text
Implement user story #201 "Fuzzy search in my library" end to end following the approved spec docs/superpowers/specs/2026-12-01-library-fuzzy-search-design.md: write an implementation plan, then execute it task by task with TDD and small conventional commits, keep book search behaviour identical (restoring the "hary poter" test), run every backend test against a local database only, verify tests, lint, typecheck, format and build, update the API routes doc and the iteration 3 logs, and push the branch.
```

#### Explanation of Changes
Wrote the [implementation plan](../../superpowers/plans/2026-12-01-library-fuzzy-search.md) and carried it out with TDD. Moved the `pg_trgm` matching rules and a shared `bookMatch` builder to `apps/backend/src/database/text-search.ts`, used by book search and by the new `LibraryQuery.forUser(userId, { status, q })`. `GET /me/library` now reads `?q=`. On the frontend, `getUserLibrary` takes `{ status, q, signal }` and `LibraryView` searches on the server 300 ms after typing, with a **Best match** sort and an error fallback to the whole library. Added the backend integration tests and the frontend view, util and API tests. Updated `docs/architecture/api_routes.md`, the backend README and the iteration 3 log.

### 2026-12-01: Design spec for #195, single search bar in Explore

- **Date:** 2026-12-01
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs, architecture

#### Prompt
```text
ok, so, i need you know to go to the https://github.com/orgs/MESW-LES-2627/projects/23/views/11 and read the user stories that are assigned to me, (not the pet one) and create a spec implementation guide to each one with me. Gather information with me. When its done we will implement with subagents
```

#### Explanation of Changes
Read the story on the project board and the code it touches, asked the author one question at a time about the open choices, and wrote [`2026-12-01-explore-single-search-design.md`](../../superpowers/specs/2026-12-01-explore-single-search-design.md) with the agreed decisions, the rejected options, the backend and frontend changes and the tests.

### 2026-12-01: Implement #195, single search bar in Explore

- **Date:** 2026-12-01
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** frontend, testing, docs

#### Prompt
```text
You are implementing one user story end to end (GitHub issue #195 "Use a single search bar in Explore"). The agreed design spec is docs/superpowers/specs/2026-12-01-explore-single-search-design.md; it is the source of truth. Write an implementation plan to docs/superpowers/plans/2026-12-01-explore-single-search.md, then execute it task by task with TDD and small conventional commits. Frontend only. Verify test, lint, typecheck, format:check and build-only; update the e2e test but do not run it. Add the iteration 3 log entries and push the branch.
```

#### Explanation of Changes
Wrote the [implementation plan](../../superpowers/plans/2026-12-01-explore-single-search.md) and implemented it with TDD: new search bar copy, one parallel `Promise.allSettled` search for books and readers in `ExploreView.vue`, **Books (n)** / **Readers (n)** tabs with `?tab=readers` and keyboard support, the `?uq=` to `?q=` rewrite, removal of `UserSearchBar.vue`, a missing `@req` tag, and the updated Explore e2e test. Frontend tests went from 617 to 623; lint, typecheck, Prettier and build pass.

### 2026-12-01: Review fixes for #195, single search bar in Explore

- **Date:** 2026-12-01
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** frontend, testing

#### Prompt
```text
An independent review of your #195 branch found no critical issues. Please fix these in the same worktree, TDD, small conventional commits: per-tab loading instead of one shared flag; no count on a tab whose search failed; Enter on the same query keeps the tab and re-runs the search; keyboard tabs move from the pressed tab and focus via template refs; a test for searches aborted by a newer query; update the stale comment in UserSearchResults.vue.
```

#### Explanation of Changes
Applied the six review points to `ExploreView.vue` and `UserSearchResults.vue` with a failing test first for each behaviour change: a `runSearch(q)` that settles each tab independently, `countOf` hiding the count on failure, retry on Enter, keyboard handling from the pressed tab with `useTemplateRef`, and focus and abort tests. Frontend tests went from 623 to 628.

### 2026-12-01: Design spec for #197, trending order

- **Date:** 2026-12-01
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs, architecture

#### Prompt
```text
ok, so, i need you know to go to the https://github.com/orgs/MESW-LES-2627/projects/23/views/11 and read the user stories that are assigned to me, (not the pet one) and create a spec implementation guide to each one with me. Gather information with me. When its done we will implement with subagents
```

#### Explanation of Changes
Read the story on the project board and the code it touches, asked the author one question at a time about the open choices, and wrote [`2026-12-01-trending-order-design.md`](../../superpowers/specs/2026-12-01-trending-order-design.md) with the agreed decisions, the rejected options, the backend and frontend changes and the tests.

### 2026-12-01: Implementation of #197, trending order

- **Date:** 2026-12-01
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** database, backend, frontend, testing, docs

#### Prompt
```text
Implement GitHub issue #197 "Sort trending books by additions and recency" end to end in the
worktree on branch docs/197-trending-order, following the approved design spec
docs/superpowers/specs/2026-12-01-trending-order-design.md. Write an implementation plan in
docs/superpowers/plans first, then execute it task by task with TDD and small conventional
commits. Run every backend test and database command against the local test database only.
Verify tests, lint, typecheck, format and build for both apps, update the API routes doc,
the README deploy section and the iteration logs, then push the branch.
```

#### Explanation of Changes
Wrote the [implementation plan](../../superpowers/plans/2026-12-01-trending-order.md) and implemented it: migration `0016` with `books.published_year`, the `PublishedYear` value object, the year in the repository, DTOs, `POST /book` and the Open Library import, `WITH TIES` in `mostAdded`, the 30-day window and tie-break in `ExploreService`, the `db:backfill-years` script with fakes in its tests, the **Year published** field and the **Trending this month** tab. Updated the API routes doc, both READMEs and the iteration log.

### 2026-12-01: Review fixes for #197, trending order

- **Date:** 2026-12-01
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, testing, docs

#### Prompt
```text
An independent review of the #197 branch found nothing blocking. Fix with TDD and small
commits: cap the WITH TIES query at limit*20 and document it in the spec; make the backfill
refuse to run without DATABASE_URL and log the target host and database; pause 1000 ms and
stop after 5 failures in a row; use the UTC year in the add-book form; make the year a text
field with digit validation; document that publishedYear must be a JSON number. Re-run all
checks and push.
```

#### Explanation of Changes
Added the `MOST_ADDED_CEILING_FACTOR` ceiling with an integration test, the 1 s pause and early stop in the backfill with fake-catalogue tests, a `databaseTarget` helper that refuses a missing `DATABASE_URL` and hides the password, the UTC year and digit-only year field in `AddBookForm`, and the doc updates in the spec, API routes, README and iteration log.

### 2026-12-01: Design spec for #191, count only reading done after joining

- **Date:** 2026-12-01
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs, architecture

#### Prompt
```text
ok, so, i need you know to go to the https://github.com/orgs/MESW-LES-2627/projects/23/views/11 and read the user stories that are assigned to me, (not the pet one) and create a spec implementation guide to each one with me. Gather information with me. When its done we will implement with subagents
```

#### Explanation of Changes
Read the story on the project board and the code it touches, asked the author one question at a time about the open choices, and wrote [`2026-12-01-count-reading-after-joining-design.md`](../../superpowers/specs/2026-12-01-count-reading-after-joining-design.md) with the agreed decisions, the rejected options, the backend and frontend changes and the tests.

### 2026-12-01: Implement #191, count only reading done after joining

- **Date:** 2026-12-01
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, database, frontend, testing, docs

#### Prompt
```text
You are implementing one user story end to end in a university project repo. Story: GitHub issue #191 "Count only reading done after joining a group". The agreed design spec is docs/superpowers/specs/2026-12-01-count-reading-after-joining-design.md; it is the source of truth. Write an implementation plan, then execute it task by task with TDD and small conventional commits, verify backend and frontend test/lint/typecheck/format/build against a local database only, update the requirements and API routes docs and the iteration 3 logs, then push the branch.
```

#### Explanation of Changes
Wrote the [implementation plan](../../superpowers/plans/2026-12-01-count-reading-after-joining.md) and implemented it with tests first: a `memberWindows` helper, per-reader windows in the reading activity and progress contracts, pages and books scoring strategies, book club rounds following the join rule, `start_page` on reading sessions with the end page rule in the entity, migration `0016` (column plus streak challenges to minutes), the `endPage` on the finish route, and the session screen, create form and leaderboard changes. Updated the requirements, API routes and table UML docs and the iteration 3 log. Small deviations from the spec are listed in the [iteration log](log.md).

### 2026-12-01: Review fixes for #191

- **Date:** 2026-12-01
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, testing

#### Prompt
```text
An independent review of your #191 branch found nothing critical. Please fix these in the same worktree, TDD, small conventional commits: the timer freezes when a stop is refused; books without a page count cap the page at 1; the continue-session e2e meets the new confirm; a failure after the session is saved returns 500; re-reading a finished book; the library page moves backwards; check order and endPage error wording; a wrong comment; pre-migration sessions; tests for an unchanged end page and joining after the period end.
```

#### Explanation of Changes
Fixed each review point with a test first: the timer no longer stops itself, the page field carries an unknown page count, post-save steps are best-effort, finished books are re-read from page 0, the library page only moves forward, owner and finished checks run before the end page check, pre-migration sessions skip the page checks, and the e2e accepts the prompt. Details and commits are in the [iteration log](log.md).

### 2026-12-03: Reading session card on Home (#226)

- **Date:** 2026-12-03
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** frontend, testing

#### Prompt
```text
https://github.com/orgs/MESW-LES-2627/projects/23/views/11?pane=issue&itemId=326907109&issue=MESW-LES-2627%7Cles-project-group-6%7C226 implement, you can reuse the component styles we have. After implement, run locally because I want to see in localhost before
```

#### Explanation of Changes
Added a `SessionCard` component and shows it on Home while a reading session runs: cover, title, author, an Active mark and a ticking running time, linking to the existing session. Loads the book when it is not on the shelf, shares a new `formatClock` helper with the session timer, and adds component, view, unit and mocked e2e tests. Only the active scenarios are built because pause does not exist yet. Details are in the [iteration log](log.md).

### 2026-12-03: Drop unused database tables and columns

- **Date:** 2026-12-03
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** database, backend

#### Prompt
```text
Can you look at my database schema and clean or remove the tables / columns that are not being used by the app?
```

#### Explanation of Changes
Searched the backend for every table and column in the schema, then asked which ones to drop. The answer was to drop everything unused, including `reading_goals` and `notifications`. Generated migration `0018_drop_unused_schema` (12 tables, 8 columns) and fixed its statement order by hand. Updated `schema.ts`, `schema.sql`, the folder and book club repositories and the seed. Checked the migration on a throwaway Postgres with seeded data and ran the backend tests. Details are in the [iteration log](log.md).

### 2026-12-03: Private reader-added books decision (#178)

- **Date:** 2026-12-03
- **Author:** Vasco Gonçalves
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs

#### Prompt
```text
Let's make it this way, added books are visible to the user only and they can request aproval of a group admin for that book but nothing more than that, the book stays private, only barely public to count on groups.
```

#### Explanation of Changes
Rewrote F-BOOK-02 rule 5 (books private to their creator), added rules and scenarios for group-admin approval and for reading a private book in a group, answered Q10 (no app-level admin), and logged the decision in the iteration log.

### 2026-12-03: Private reader-added books, first part (#178)

- **Date:** 2026-12-03
- **Author:** Vasco Gonçalves
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** database, backend, testing

#### Prompt
```text
Let's start the implementation of issue #178, do not commit without my aproval:

1 - Database migration for the group books with the group, book, member with cascade on delete
2 - Start by filtering all books that are community added into not appearing in normal searches, can be altered in the backend level in the book retrieval query.
3 - When a community book is added, the user that added it has it automatically added to it's reading status as not started yet (if the user removes it from its reading status then the book should be deleted altogether)

Implement this part for now, the group part will come after.
```

#### Explanation of Changes
Added the `group_books` table (migration 0019) with a composite foreign key to `member`; filtered reader-added books out of book search, Explore lists and suggestions; made `POST /book` shelve the new book as "Not started" and refuse the ISBN of another reader's private book; deleted a reader-added book when its last reader removes it, unless a book club uses it. Added integration and unit tests.

### 2026-12-03: Ask the admin to count an added book in a challenge (#178)

- **Date:** 2026-12-03
- **Author:** Vasco Gonçalves
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, testing

#### Prompt
```text
For the request a book to be allowed we are going to do the following:

- In the right pannel we will have an "Request book allowed" for a normal user in the group to, from the community books that he has that, he hasnt read yet and that he did not request before, to request allowence to count for the challange.
- In the right pannel, for the administrator, a part where the book requests are listed and he can see only the name of the book, author and description that the user input, nothing more and a reject or accept button for each.

To count for the leaderboards, the functions that count them, before accepting need to check if it is a community book and if it is allowed for that user.
```

#### Explanation of Changes
Added the `group-book` backend feature (domain rules, repository, service and five routes on `group_books`) and a `GroupBookRequests` panel in the challenge page's right column: members request their not-started added books, the admin accepts or rejects them seeing only title, authors and description. The standings now count a reader-added book only for the member whose request was accepted in that group. Added API, unit and component tests. Details are in the [iteration log](log.md).

### 2026-12-03: Who an accepted added book counts for (#178)

- **Date:** 2026-12-03
- **Author:** Vasco Gonçalves
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, testing, docs

#### Prompt
```text
1. The book is only accepted for that person because its private to him and allowed by the admin, but info on that book should be ommited for tohers
2. The admins request are accepted automatically
3. That is intended
4. First of all, a book is only requested one time, if it was rejected one time it wont be requestable, as not read yet I meant that it wasnt finished, a book can count for pages and minutes if in the middle. For the full book follow the current logic in what books fit the description.

Fix these and then we will move on
```

#### Explanation of Changes
An accepted book no longer opens for the group's other members, and the leaderboard names it only to its reader (others see "Private book"). The admin's own requests are accepted at once, and the panel shows the admin both lists. Any added book not finished can be asked for. Rewrote F-BOOK-02 rules 6–7 and their scenarios, and updated the tests. Details are in the [iteration log](log.md).

### 2026-12-03: Accepted added books show their title to the group (#178)

- **Date:** 2026-12-03
- **Author:** Vasco Gonçalves
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, testing, docs

#### Prompt
```text
Now for the requirements. A book is only accepted for a challange after the aproval of the admins. For the other users the info on the book can stay only the surface like title, never clickable to access the book page
```

#### Explanation of Changes
Rewrote F-BOOK-02 rule 7 and its scenario: an added book counts only after the admin accepts it, and the group then sees its title as plain text, never a link to its page. Removed the "Private book" masking from the standings so the title shows to every member, kept the book page "not found" for them, and added a leaderboard test that book titles are never links. Details are in the [iteration log](log.md).

### 2026-12-03: Book request status, counting from acceptance, ISBN check (#178)

- **Date:** 2026-12-03
- **Author:** Vasco Gonçalves
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** database, backend, frontend, testing, docs

#### Prompt
```text
The gaps:

1. In the same place where the user requests, it has the status of its recent requests for that challange
2. 
3. Yes, those requests are deleted once he leaves the group and they can be requested again when he turns back
4. What do you mean the leaderboard being updated, what is supposed to appear there, the leaderboard should only be started to coutn after it is accepted
5. A book stays tied to a user only by the reading status set on the library, the book should be deleted if that member removes it from the library
6. The book added to a club can never be a community one 
7. Makes sense.
8. Make it a valid one
9. Then remove the add to library
```

#### Explanation of Changes
Added the member's request status list to the challenge panel; made an accepted book count only from the acceptance (new `answered_at` column, migration `0020`, and reader windows limited to one book); added migration `0021` to delete reader-added books no reader has; validated the ISBN-13 in the add-book form and showed the server's `ISBN_TAKEN` on the ISBN field; removed the extra `addToLibrary` call after adding a book. Updated F-BOOK-02 and the tests. Details are in the [iteration log](log.md).

### 2026-12-03: Keep the entered end page in the reading room

- **Date:** 2026-12-03
- **Author:** Segun Israel Adesanya
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** frontend, testing

#### Prompt

```text
now lets work on issue #189
```

#### Explanation of Changes

Traced the existing page persistence from PR #227 and fixed a reading-room regression where the group request reset an edited end page. Added a component test for the page 100 to 130 scenario.

### 2026-12-04: Review backend reading progress persistence (#206)

- **Date:** 2026-12-04
- **Author:** Segun Israel Adesanya
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** backend, testing

#### Prompt

```text
Review backend sub-issue #206 of #189 on fix/189-save-reading-progress.\
Do not edit files. Trace how PATCH /reading-sessions/:id/finish validates\
endPage, saves the reader's progress, and returns it on a later\
GET /me/library request.\
\
Run the existing reading-session unit tests. Run reading-session-api.test.ts\
only if DATABASE_URL_TEST explicitly points to a disposable local test\
database, because the integration test truncates tables. Otherwise, report it\
as pending. Tell me whether any backend implementation is still needed.
```

#### Explanation of Changes

Reviewed the existing implementation and found it covers the acceptance case. All 40 reading-session unit tests passed. The API integration test remains pending because the configured local database could not be verified as the running test instance. The review made no file edits. [Verification results](log.md#2026-12-04-verify-reading-progress-from-session-finish-to-reload-189-f-read-01)

### 2026-12-04: Verify frontend reading progress after reload (#207)

- **Date:** 2026-12-04
- **Author:** Segun Israel Adesanya
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** frontend, testing

#### Prompt

```text
Verify frontend sub-issue #207 of #189 on fix/189-save-reading-progress.\
Do not edit files. Run the existing ActiveSessionView\.server.spec.ts and\
api-group-scores.spec.ts tests, including the regression for late group data.\
\
If a local or staging test account is available, set a test book to page 100,\
start a session, finish at page 130, and verify that Library and Book Details\
both show page 130 after reload. Report which checks passed and which are\
still pending. If a check fails, identify the code path before proposing a fix.
```

#### Explanation of Changes

All 24 tests passed. With the local branch frontend and staging API, verified that the finish request sent page 130 and both views showed it after reload. Restored the original fixture page. The verification made no file edits. [Verification results](log.md#2026-12-04-verify-reading-progress-from-session-finish-to-reload-189-f-read-01)

### 2026-12-04: Implement the challenge leaderboard drill-down (#182)

- **Date:** 2026-12-04
- **Author:** Segun Israel Adesanya
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** frontend, testing

#### Prompt

```text
Implement the leaderboard drill-down for #182 (F-GRP-03).\
\
In GroupLeaderboard.vue, make clicking a challenge member's entry expand\
or collapse their book list. Show the existing title and metric-formatted\
score. Make the control keyboard accessible and expose its expanded state.\
\
The row currently opens the member's profile. Keep profile navigation\
available through a separate link and make sure it does not toggle the row.\
GroupLeaderboard is shared with book clubs, so preserve their current\
progress layout and navigation.\
\
Add component tests for expanding and collapsing Ana's entry, showing her\
books and scores, and keeping her leaderboard total the same. Keep pending\
book visibility and scoring on the server.
```

#### Explanation of Changes

Used a native disclosure button for challenge rows and provided a separate profile link. The component renders server-filtered books and formatted scores, with its tests checking Ana's total and the book club layout. Verified keyboard and pointer behavior in Chromium. [Iteration log](log.md#2026-12-04-expand-challenge-leaderboard-members-to-see-their-books-182-f-grp-03)

### 2026-12-04: Add covers to the challenge leaderboard drill-down (#182)

- **Date:** 2026-12-04
- **Author:** Segun Israel Adesanya
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** backend, frontend, testing

#### Prompt

```text
Complete cover support for #182. Extend the existing standings response from\
GET /groups/challenges/:id with a nullable coverUrl for each visible book.\
Use the existing batched book lookup in standings-query.ts. Return actual\
covers for catalogue books and null for approved reader-added books.\
\
Carry bookId and coverUrl through the frontend API mapper and types. Use\
bookId as the list key and render BookCoverImage in the expanded row. Preserve\
the current score, ranking, challenge dates, membership and approval rules.\
Pending and rejected book details must stay out of the API response.\
\
Update the existing standings, API mapping and component tests. Follow\
AGENTS.md for requirement tags and iteration logs.
```

#### Explanation of Changes

Added cover metadata to the batched standings lookup and returned catalogue covers after the existing approval filtering. The frontend maps each cover and book ID into the disclosure and renders the shared cover component on expansion. Updated the query, API, mapper and component tests for cover visibility and book identity. [Iteration log](log.md#2026-12-04-show-book-covers-in-challenge-standings-182-f-grp-03)

### 2026-12-04: Iteration 3 claim and retrospective file

- **Date:** 2026-12-04
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs

#### Prompt

```text
ok, so, I ran the iter-3 tag. Can you generate a retrospective.md in iter 3
with empty file, than Create a CLAIM.md for me with the correct links?
```

#### Explanation of Changes

Wrote `CLAIM.md` from the iteration 2 claim, with every repository link pinned to `iter-3` and checked against the tag, the Iteration 3 project view, `v0.29.0` and the design report. Created an empty `retrospective.md`. [Iteration log](log.md#2026-12-04-iteration-3-claim-and-retrospective-file)

### 2026-12-04: Iteration 3 claim and retrospective

- **Date:** 2026-12-04
- **Author:** Segun Israel Adesanya
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** documentation

#### Prompt

```text
Remove the two specified bullets from “What went wrong,” then push the claim and retrospective.
```

#### Explanation of Changes

Updated the claim and retrospective from the sprint review draft and team feedback. The retrospective identifies unfinished stories as the main problem and retains the proposed effort estimate and action points.
