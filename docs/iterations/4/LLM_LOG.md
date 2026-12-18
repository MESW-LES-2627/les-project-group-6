# LLM Usage Log - Iteration 4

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

### 2026-12-06: Storage buckets for uploaded images (#217)

- **Date:** 2026-12-06
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** database, architecture

#### Prompt

```text
Add images as group cover, to books added manually and to the group chat. I need an object storage that keeps the images and save only the URLs in the database. Should I create an object storage inside the backend container? [...] Add this migration to create the buckets in a PR.
```

#### Explanation of Changes

Recommended Supabase Storage over a folder in the Render container, whose disk is wiped on every deploy. Wrote the #217 issue description and migration `0022_storage_buckets.sql`, which creates the `group-covers`, `book-covers` and `chat-media` buckets and is skipped on databases without Supabase's `storage` schema. [Iteration log](log.md#2026-12-06-storage-buckets-for-uploaded-images-217)

### 2026-12-06: Image uploads for chat, group covers and manual books (#217)

- **Date:** 2026-12-06
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, database, testing, docs

#### Prompt

```text
The idea is now to add images to chat inside groups, add images as group cover and add images of book cover in the add manually form. [...] The option B (signed upload URL) looks good because the backend has low resources. [...] how must we build the POST endpoints to upload each image? [...] ok, implement it and add to a pr
```

#### Explanation of Changes

Compared multipart uploads through the backend with signed uploads straight to Supabase Storage; the user chose signed uploads. Generated the backend image-upload module, the upload, cover and chat endpoints, migration `0023`, the frontend upload helper, picker and cover components, tests and docs. [Iteration log](log.md#2026-12-06-image-uploads-for-chat-group-covers-and-manual-books-217)

### 2026-12-06: Design for "For you" recommendations (#218)

- **Date:** 2026-12-06
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** architecture, docs

#### Prompt

```text
here we need to add estimate 5 and description. the idea is to create in explore page a For you recomendation. For this we need to create a recommendation system. Idk where I can start. [...] based on the genres you read, similar books themes, similar authors [...] go straight with B [...] Create a PR with the spec
```

#### Explanation of Changes

Brainstormed the recommender design: found that books store no genres although Open Library returns `subject`, chose join tables, TF-IDF with cosine similarity and genre display in scope. Wrote the design spec. [Iteration log](log.md#2026-12-06-design-for-for-you-recommendations-218)

### 2026-12-06: For you recommendations implementation (#218)

- **Date:** 2026-12-06
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** database, backend, frontend, testing, docs

#### Prompt

```text
(https://github.com/MESW-LES-2627/les-project-group-6/pull/238) implement
```

#### Explanation of Changes

Wrote the implementation plan from the spec and built it: subjects/genres storage and backfill, the TF-IDF recommender and `GET /api/explore/for-you`, the For you row, genre chips and the Library genre filter, with tests. [Iteration log](log.md#2026-12-06-for-you-recommendations-built-218)

### 2026-12-09: Book genres split from For you (#218)

- **Date:** 2026-12-09
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** database, backend, frontend, testing, docs

#### Prompt

```text
split this pr in 2. one with the genre backfill and migration and the other with the algoritghm + components
```

#### Explanation of Changes

Moved the subjects and genres storage, migration `0024`, the backfill script, the genre chips and the Library genre filter out of the For you PR into their own PR; the recommender and the For you row stay in the original PR, stacked on this one. [Iteration log](log.md#2026-12-09-book-genres-from-open-library-subjects-218)

### 2026-12-10: Friends list (#185, F-SOC-01)

- **Date:** 2026-12-10
- **Author:** Nimot Imran
- **Model:** DeepSeek V4.1 Flash Free
- **Tool:** OpenCode
- **Domain:** frontend, testing, docs

#### Prompt

```text
As a reader, I want a place that lists my friends, so that I can see who I am connected to and open their profiles.
```

#### Explanation of Changes

Added `/friends` and a **Friends** navigation item. The new `FriendsView` loads `GET /me/friends` through a new `getFriendList()` client helper, shows each friend's name and `@username`, links the name to `/users/:username`, and removes a friend through `DELETE /friends/:userId` with an inline status message; the empty state links to Explore. The backend already had both routes, so it was left unchanged. Added view, router, header and API-client tests. The e2e suite is deterministic (`playwright.friends.config.ts`): a synthetic Supabase session and mocked API cover all four acceptance scenarios on desktop and mobile without touching the shared database or another reader's friendship. Updated the API route table, the frontend and e2e guides, and the iteration 4 log. [Iteration log](log.md#2026-12-10-friends-list-185-f-soc-01)

### 2026-12-11: Public and private profile (#252)

- **Date:** 2026-12-11
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, database, frontend, testing, docs

#### Prompt

```text
Implement GitHub issue #252: a reader can switch their profile between Public and Private (default Private). Public: any signed-in user sees the profile and all reviews. Private: only friends see profile and reviews; non-friends see only name, picture and an "Add friend" button, and the private user's reviews are hidden from them on book pages. Enforce visibility in the backend, add a migration, tests, docs, and open a PR.
```

#### Explanation of Changes

Added `profileVisibility` to `PATCH /me`, hid the bio of hidden profiles, added migration `0025` (check constraint on `profile_visibility`), turned the bookplate privacy label into a switch, and wrote backend integration and unit tests plus frontend specs for F-PROF-02. [Iteration log](log.md#2026-12-11-public-and-private-profile-252)

### 2026-12-11: Auto-finish a book at its last page (#249)

- **Date:** 2026-12-11
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, testing, docs

#### Prompt

```text
Implement GitHub issue #249: when logged progress on a book reaches its page count or 100%, its library status automatically becomes Finished (finish date recorded, F-LIB-01; finishing counts for the streak per F-READ-04). Books without a page count don't auto-finish. Reuse the existing finish path and make the frontend reflect the new status.
```

#### Explanation of Changes

Added `ReadingStatus.logProgress`, which finishes the entry through the existing `finish` transition when the page reaches the page count, used by the status service and by timed sessions; the book page now shows the status returned by the server. Added backend and frontend tests. [Iteration log](log.md#2026-12-11-books-finish-on-their-own-at-the-last-page-249)

### 2026-12-11: Collapsible subjects on the book page (#250)

- **Date:** 2026-12-11
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** frontend, testing, docs

#### Prompt

```text
Implement GitHub issue #250: show a book's themes and subjects in the book metadata component on the book page (F-BOOK-01); long lists collapse with an expand control; no empty section when a book has none. Build on f961f36 (feat/218-book-genres) and complete what the acceptance criteria still miss.
```

#### Explanation of Changes

Found the subjects already shown (merged with #248). Added the missing collapse: the first 5 subjects show with a "Show N more" toggle, plus a component spec covering subjects, the long list and the empty case. [Iteration log](log.md#2026-12-11-subjects-collapse-on-the-book-page-250)

### 2026-12-11: Profile picture and bio (#251)

- **Date:** 2026-12-11
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** database, backend, frontend, testing, docs

#### Prompt

```text
Implement GitHub issue #251 and open a PR. Story: reader can upload/remove a profile picture (JPG/PNG/WebP, size-limited, falls back to initials avatar) and write a bio (max 160 chars) shown on the profile; picture shown where the user appears (profile, friends list, leaderboards). Requirement F-PROF-01. Reuse the existing image storage approach.
```

#### Explanation of Changes

Added the `avatars` bucket migration (`0026`), the bio and photo rules on `User`, `ProfilePhotoService` with the `/me/photo` routes, `bio` on `PATCH /me` and `photoUrl` in the friends list and standings; on the frontend the `ProfileEditor`, pictures in `MemberAvatar`, the bookplate and the header, with tests and docs. [Iteration log](log.md#2026-12-11-profile-picture-and-bio-251)

### 2026-12-11: Friends reading now on Home (#253)

- **Date:** 2026-12-11
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, testing, docs

#### Prompt

```text
Implement GitHub issue #253 "[Story] See which friends are reading now" (requirement F-SOC-04) and open a PR. Replace the mocked "friends reading now" component on the home page with real data. "Reading now" = a reading session currently running (not stopped). Only friends shown (show the friend's name, picture/initials and the book). When nobody is reading, show an empty state. Scenarios: friend with running session shows; stopped session disappears; non-friend never shown; empty state.
```

#### Explanation of Changes

Added `FriendsReadingNowService` and `GET /me/friends/reading-now` (friends only, running sessions only), the `FriendsReadingNow` Home component with an empty and an error state, and removed the mock; with backend unit and integration tests, a frontend spec and docs. [Iteration log](log.md#2026-12-11-friends-reading-now-on-home-253)

### 2026-12-11: Public and invite-only groups (F-GRP-01)

- **Date:** 2026-12-11
- **Author:** Nimot Imran
- **Model:** DeepSeek V4.1 Flash Free
- **Tool:** OpenCode
- **Domain:** database, backend, frontend, testing, docs

#### Prompt

```text
As a group creator, I want to choose whether my group is public or invite only, so that I decide who can join it. 
```

#### Explanation of Changes

Added migration `0027_group_privacy.sql` (`groups.privacy`, default `invite-only`, check constraint), the `GroupPrivacy` value object threaded through both aggregates, repositories, DTOs and routes, `POST /groups/:id/join`, and public visibility in both group reads. On the frontend, the create form now has Public/Invite only radio cards (invite only by default) and both group pages show the privacy and a join action for non-members of public groups. Added unit, integration and frontend tests tagged `F-GRP-01`, plus API route docs. Integration tests need a live PostgreSQL and were not run in this environment. [Iteration log](log.md#2026-12-11-public-and-invite-only-groups-f-grp-01)

### 2026-12-12: Confirm before removing a friend (F-SOC-01)

- **Date:** 2026-12-12
- **Author:** Nimot Imran
- **Model:** DeepSeek V4.1 Flash Free
- **Tool:** OpenCode
- **Domain:** frontend, testing, docs

#### Prompt

```text
implement this on the "feat-185-friends-list" branch "A confirmation dialog before removing a friend would help prevent accidental removals, especially on mobile."
```

#### Explanation of Changes

Added a `window.confirm` check before removing a friend in both `FriendsView.vue` (friends list) and `UserView.vue` (friend's profile), naming the friend in the question. Cancelling leaves the list and sends no request. Updated both specs to cover confirming and cancelling, and logged the change in the iteration log. [Iteration log](log.md#2026-12-12-confirm-before-removing-a-friend-f-soc-01)

Added the `activity` backend feature (`GET /me/activity`, a `union all` query over `reviews` and finished `reading_status` rows with a keyset cursor, friends only) and the `FriendActivity` Home component with load more and an empty state, replacing the mock. Badges do not exist yet, so they are left for later. Tests and docs updated. [Iteration log](log.md#2026-12-11-friends-activity-on-the-home-page-254)

### 2026-12-13: Personal reading goals (#263)

- **Date:** 2026-12-13
- **Author:** Vasco Gonçalves
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** database, backend, frontend, testing, docs

#### Prompt

```text
Go for the backend integration with the endpoints, one is expected to be able to:

1. GET /profile/goals this will retrieve the user goals given its token on the call
2. POST /progile/goals/ this is the endpoint to create a new goal and the info will come on the request
3. PUT /profile/goals/{goalId} this is done to edit the goal given the id
4. GET /profile/goals/{goalId} this is to retrieve the info about a certain specific goal
5. DELETE /profile/goals/{goalId} this is to delete a specific created goal for a user

For now we have this ones, let's set it clear that a user can only apply 1 reading goal for minutes per year and apply a reading goal for books per year also, so for each year it has atmost 2 goals
```

```text
Go for the front end, in the profile, the user should be able to see in the bottom the current goals, no need for a new page, it has a +, if there is already a goal to the current year then the + does not appear
```

```text
yeah alter that on the home page to support the ones that are not mocked and allow to edit them also there. Goals can be edited at any time, they are purelly private
```

#### Explanation of Changes

Rewrote the goals migration (now `0031`) to one row per goal (`id`, `metric`, `target`, unique per reader, year and metric); added the `reading-goal` backend feature with the five `/profile/goals` routes, progress computed on read from finished books and session minutes of that year, and `409 GOAL_EXISTS` for a third goal; added the shared `ReadingGoals` component on the profile and Home (add, edit, delete, on-schedule summary) and removed the Home goals mock; with backend unit and integration tests, frontend specs and the API routes and table UML docs. [Iteration log](log.md#2026-12-13-personal-reading-goals-263)

### 2026-12-14: Backend features grouped by bounded context

- **Date:** 2026-12-14
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** architecture, backend, docs

#### Prompt

```text
I need you to look at my repo structure of folders an the code and see if the structure is good or if we can improve. I am looking here on document Document 4–8 existing design patterns for my OOP classes and to solve 3-6 existing code smells that already exists and possible refactorations. Also amybe simplify or improve the folder structure with the best practices

ok, so, first of all lets reestructure the features by bounded contexts like you said. Thes belong together is in sync with component diagram? do you think we need to rename the features name of the folder?
```

#### Explanation of Changes

Reviewed the backend for patterns, code smells and folder structure, then compared the proposed bounded contexts with the iteration 3 component diagram. The author chose to put reading status with reading sessions, to shorten subfolder names but keep file names, and to move the streak to `statistics/` now. A script moved the folders with `git mv` and updated every relative import in `src/` and `tests/`; Stryker and the doc links were updated as well. No behaviour changed. [Iteration log](log.md#2026-12-14-backend-features-grouped-by-bounded-context)

### 2026-12-14: Streak moved out of the User entity

- **Date:** 2026-12-14
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, architecture, testing, docs

#### Prompt

```text
can you already to the migration of streak out of user entity?
```

#### Explanation of Changes

Extracted the `ReadingStreak` aggregate and `IStreakRepository` (Drizzle and in-memory) into `features/statistics/`, removed the streak state and behaviour from `User` and `DrizzleUserRepository`, and updated `StreakService`, the `/me` routes, `UserService`, the router, `server.ts`, the seed and the tests. The data stays in the `users` columns (no migration). [Iteration log](log.md#2026-12-14-streak-moved-out-of-the-user-entity)

### 2026-12-14: Code smells fixed: streak, periods, membership, friendship, usernames

- **Date:** 2026-12-14
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, architecture, testing, docs

#### Prompt

```text
I already merged the pr that reestructure the folder structure by bounded contexts. Now, Can we focus on fix 3-6 codings smells and refactorings?

Create an PR, each commit must be an smell refactoring, add a commit description and also explain each one in the PR description
```

#### Explanation of Changes

Refactored five smells from the earlier review: the streak now observes `ProgressRecorded` and `SessionCompleted` instead of being called by the reading services; `DatePeriod` holds the period rules shared by `ChallengePeriod` and `RoundPeriod`; `MembershipList` holds the membership rules of the three group types; `Friendship.relationTo` moves the friendship status logic into the aggregate; and `Username.parse` replaces the repeated `@` cleaning. Added unit tests, updated the existing tests, and documented each smell in `design.md` §6 (6.5 and 6.6 are new). The long-parameter-list smell was left for later. The work was then split into one commit per smell, each with a description of the smell and the refactoring, and opened as a pull request. [Iteration log](log.md#2026-12-14-code-smells-fixed-streak-periods-membership-friendship-usernames)


### 2026-12-14: Builder for the API router and Decorator for the catalogue cache

- **Date:** 2026-12-14
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, architecture, testing, docs

#### Prompt

```text
ok, so, we made 3-6 code smells, now, I need to document 4-8 design patterns we are using in this repo, can you see where we are usind design patterns that are not already catalogued in desing.md'

I was thinking in Design pattenrns only such as: sinlgeton, strategy, factory, builder, oberserver and etc. But I would keep the query object /cqrs read side

can we do extra ones in the code? for instance, builder in router?

apply the builder and decorator in this repo
```

#### Explanation of Changes

Listed the GoF patterns already in the backend but missing from `design.md` §5 (Template Method, Factory, Null Object, plus Query Object/CQRS) and the ones that would only be decoration (Singleton, Command, Builder for test books). Then applied two new ones where the code already had the problem: a `CachedBookCatalog` Decorator that takes the cache out of the Open Library adapter, and an `ApiBuilder` that assembles the API router one bounded context at a time. Added unit tests for both and updated the docs that pointed at the old wiring. [Iteration log](log.md#2026-12-14-builder-for-the-api-router-and-decorator-for-the-catalogue-cache)

### 2026-12-14: Skill to find coupling that design patterns could reduce

- **Date:** 2026-12-14
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs, architecture

#### Prompt

```text
Create for me an claude skill to look at the repo code and see if we can use some of these design patterns: https://refactoring.guru/design-patterns/catalog to reduce the coupling
```

#### Explanation of Changes

Created the `decoupling-patterns` skill in `.claude/skills/`. It has coupling-measurement commands tested on this repository, a table that maps each kind of coupling to one of the 22 refactoring.guru patterns, rules that limit patterns to cases where they pay for themselves, and a report format. Listed it in the root README and the [iteration log](log.md#2026-12-14-skill-to-find-coupling-that-design-patterns-could-reduce).

### 2026-12-14: Decoupling with design patterns

- **Date:** 2026-12-14
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, architecture, testing

#### Prompt

```text
/decoupling-patterns
i liked the change 1, 5 because they apply patterns, more usage of design pattenrs explicitly?
add the 3, 6 too, implement them in this branch
```

#### Explanation of Changes

Ran the `decoupling-patterns` review on both apps and applied four of its findings, one commit each. Observer: the group services publish `GroupEvent`s and a `GroupAnnouncer` writes the chat text. Factory Method: `createScoreStrategies` builds the leaderboard strategies from injected Reading ports. Observer: the reading status listens to `SessionCompleted` to move to the session's end page. Facade: the frontend `services/api.ts` became a re-export of one module per feature. See the [iteration log](log.md#2026-12-14-decoupling-with-design-patterns).

### 2026-12-14: Move the friends list onto the profile (#185, F-SOC-01)

- **Date:** 2026-12-14
- **Author:** Nimot Imran
- **Model:** DeepSeek V4.1 Flash Free
- **Tool:** OpenCode
- **Domain:** frontend, testing, docs

#### Prompt

```text
Remove the Friends tab from the app and move the friends list and its implementation into the profile section. Keep the work on feat-185-friends-list.
```

#### Explanation of Changes

Extracted the friends list from `FriendsView.vue` into the new `FriendsList.vue` profile section and embedded it in `ProfileView.vue`; removed the **Friends** navigation item and the `/friends` route and deleted the old view. Moved its spec to the profile components, added a profile embedding test, and updated the header, router and deterministic e2e checks. Updated the frontend route table, the frontend and e2e guides, and the iteration log. [Iteration log](log.md#2026-12-14-friends-list-moves-onto-the-profile-185-f-soc-01)

### 2026-12-14: Implement the in-app notification inbox (#200)

- **Date:** 2026-12-14
- **Author:** Segun Israel Adesanya
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** database, backend, frontend, testing

#### Prompt

```text
Implement GitHub issue #200 (F-NOT-01) in Bookmarked. Read AGENTS.md first
and inspect the current frontend, backend, and test conventions. Work on
feat/200-in-app-notifications from up-to-date main. Leave the changes
local for my review.

Acceptance criteria
- A new friend request creates an in-app notification for the recipient
  and increases their unread count.
- A group invite creates a notification that opens the specific invite,
  including when the group is invite-only.
- A new group chat message notifies group members who do not have that
  specific chat open. Opening it takes them to the chat.
- Opening a notification marks it as read and decreases the unread
  count. Read state persists after refresh.

Implement in this order
1. Add a migration and recipient-scoped endpoints for listing
   notifications, getting the unread count, and marking one as read.
2. Connect new friend requests to the notification service. Replace the
   mocked badge in App.vue with real data and make the AppHeader bell
   open an accessible notification list. Show new notifications while
   the recipient is signed in, without requiring a manual refresh.
3. Connect group invites. Reuse existing request and invite views and
   actions. Handle items that have already been answered or removed.
4. Connect newly saved user chat messages. Inspect the authenticated
   Socket.IO room lifecycle and confirm it represents the target chat
   being open. Handle multiple tabs and disconnects. Exclude the sender,
   system messages, edits, and duplicate sends.
5. Add targeted tests for the four acceptance scenarios, recipient
   isolation, duplicate events, and marking the same item read twice.
   Run the relevant backend and frontend checks and update the
   applicable project docs and iteration logs.

Keep the scope to the three event types in #200. Leave email, browser
push, notification preferences, and the Friends page redesign out of
this PR. Summarize the changes, tests run, and remaining staging checks.
Do not commit, push, deploy, or open a PR.
```

#### Explanation of Changes

Added migration 0030 and a recipient-scoped REST inbox. Connected friend requests, invites, and saved chat messages to transactional notification delivery. Reused the chat room lifecycle to suppress delivery across a reader's open tabs and reused the Home and Groups actions for the notification destinations. Replaced the header mock with an accessible bell and foreground polling. Added backend and frontend regression tests and left the changes local. [Iteration log](log.md#2026-12-14-in-app-notifications-for-requests-invitations-and-chat-200-f-not-01)

### 2026-12-15: ADR for moderating manually added books (#180, #181, F-BOOK-02)

- **Date:** 2026-12-15
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** architecture, docs

#### Prompt

```text
Draft a new ADR that records the design-pattern decision for moderating manually added books, covering GitHub issues #180 and #181 (F-BOOK-02). Documentation only. Ground it in the real code (ReadingState, the Observer listeners, the BookCatalog port and adapters, the Null Objects, GroupBookRequest, the Express middleware chain). Decision: State for the moderation lifecycle, Observer to trigger AI pre-moderation after the book is saved, Chain of Responsibility for the automatic checks (cheap checks first, AI last), Adapter + Null Object for the AI, and a platform-admin middleware for the queue. Reject CoR for the whole AI-to-admin escalation, a status string with a switch, and a synchronous AI check. Include consequences and a state diagram.
```

#### Explanation of Changes

Wrote [ADR-0007](../../architecture/adr/0007-moderation-of-manually-added-books.md) (Proposed) with the decision, TypeScript sketches of the state class, the listener, the list-based check chain and the `ContentModerator` port, a Mermaid state diagram, the rejected options and the consequences (new classes, wiring in `ApiBuilder`, a migration, and the F-BOOK-02 rule 5 / Q10 conflict to resolve). Used a similar-title check instead of a duplicate-ISBN check because ISBNs are already unique in `books`. Added it under `docs/architecture/adr/` and updated the root README, the docs index and the [iteration log](log.md#2026-12-15-design-patterns-for-moderating-manually-added-books-180-181-f-book-02). No code changed.

### 2026-12-15: Spec for moderating manually added books without AI (#180, #181, F-BOOK-02)

- **Date:** 2026-12-15
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** architecture, docs

#### Prompt

```text
docs/architecture/adr/0007-moderation-of-manually-added-books.md can we create an spec and implement this into another pr?
We cant add a true llm to do the verifications because this is a university project, not a real product. I would like to keep the chain of responsibility to check if the book is true or a scam, but without using AI yet.
```

#### Explanation of Changes

Brainstormed the scope (checks: duplicate title and ISBN vs Open Library; backend plus admin queue page and creator badge; platform admin as a DB column) and wrote the [design spec](../../superpowers/specs/2026-12-15-book-moderation-design.md). Updated the docs index and the [iteration log](log.md). No code changed yet.

### 2026-12-15: Implement moderation of manually added books (#180, #181, F-BOOK-02)

- **Date:** 2026-12-15
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** database, backend, frontend, testing, docs

#### Prompt

```text
its good, implement
```

(Following the approved [book moderation spec](../../superpowers/specs/2026-12-15-book-moderation-design.md).)

#### Explanation of Changes

Wrote the [implementation plan](../../superpowers/plans/2026-12-15-book-moderation.md) and implemented it test-first on `feat/book-moderation`:

- the migration and the `ModerationState` classes
- the shared visibility predicate
- `lookupIsbn` on the catalogue port
- the check chain and its two checks
- the pre-moderation listener
- the platform-admin middleware and the moderation API
- the Vue queue page, the route guard, the header link and the creator's badge

Two deviations from the spec were found while building and recorded in the spec:

- The CHECK constraint only limits the allowed values, because other branches share the dev database.
- States are written with a compare-and-set update, to avoid races with deleted books and admin decisions.

Updated ADR-0007 (accepted, with an amendment), the requirements, the API routes doc, the docs index and the [iteration log](log.md).

### 2026-12-15: Iteration 4 domain model, architecture and OOP presentation

- **Date:** 2026-12-15
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs, architecture

#### Prompt

```text
I need to create a slide to present the OOP patterns. 15 min presentation, create a Claude artifact. Present the escalation pattern and state of moderation of manually added books, the strategy/factory of creating groups with different metrics (minutes, pages, books), the observer patterns we have and the CQRS-like friends activity. Also add the folder structure divided by bounded contexts and aggregates.
Then: update docs/design.md with the new domain model and architecture model with the changes of this iteration. This should also be in the presentation.
Then: simplify the text, increase the architecture image, and add the design patterns and code smells of the latest PRs (#267, #269).
```

#### Explanation of Changes

Generated a 16-slide presentation (Claude artifact) on the backend's bounded contexts, aggregates and patterns. Wrote the iteration 4 class and component diagrams as Mermaid ([class](../../oop_assets/class_diagram_iteration_4.md), [component](../../oop_assets/component_diagram_iteration_4.md)), rendered them to PNG, and added [design.md §2.2.5](../../design.md#225-iteration-4) and [§3.5](../../design.md#35-iteration-4) in plain language. Added the Builder and Chain of Responsibility sections to design.md §5, the Decorator to §5.3 and `ModerationState` to §5.1, from the code of PRs #267 and #269.


### 2026-12-15: Clearer iteration 4 domain model text

- **Date:** 2026-12-15
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs, architecture

#### Prompt

```text
In docs/design.md section 2.2.5 (domain model of iteration 4) the explanations are hard to understand for people outside the project. Explain: the reading streak moved out of User to decouple statistics from the user; why groups now need a list of members; challenges now have more metrics and manually added books count if the group admin accepts them; remove the date period item; the friends' activity feed (queues/event streaming rejected because our scale is low); book genres and subjects used by the recommendation formula; pictures stored in Supabase buckets.
```

#### Explanation of Changes

Rewrote the bullets of [design.md §2.2.5](../../design.md#225-iteration-4) in plain language with the reason behind each change, removed the `DatePeriod` bullet, and checked the facts against the code (activity query, storage bucket migrations).

### 2026-12-15: Patterns and code smells split by iteration

- **Date:** 2026-12-15
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs, architecture

#### Prompt

```text
in index 5 and 6, we should also divide by iteration 3 and 4 (just these 2 iterations have code smells and design patterns)
```

#### Explanation of Changes

Split [design.md §5 and §6](../../design.md#5-existing-design-pattern-instances) into Iteration 3 and Iteration 4 subsections, moved the iteration 4 Decorator and moderation State out of the iteration 3 sections into their own sections, and updated the table of contents and every link to the renumbered sections.

### 2026-12-15: The frontend API split reclassified as a code smell

- **Date:** 2026-12-15
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs, frontend

#### Prompt

```text
The facade is not really a facade, right? When I think in facade I think in having a method that hides complexity, here the api.ts is just exporting everything without calling nothing.
(then) yes
```

#### Explanation of Changes

Moved the frontend API client split from design.md §5 (Facade) to §6.2.3 (large module, fixed by Extract Module), renumbered the iteration 4 patterns, fixed the links and removed the Facade wording from the READMEs, the `decoupling-patterns` skill and the `api.ts` comment.

### 2026-12-15: Facade for the home page

- **Date:** 2026-12-15
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** frontend, testing, docs

#### Prompt

```text
but can we implement a true facade somewhere?
(then) make sense, add this facade in a PR and add this as a pattern added in iteration 4
```

#### Explanation of Changes

Generated `apps/frontend/src/services/home.ts` (a Facade with one method per section of the home page), moved the loading rules out of `HomeView.vue` into it, added `home.spec.ts`, and wrote [design.md §5.2.6](../../design.md#526-one-call-per-section-of-the-home-page--facade).

### 2026-12-15: Simpler English for the iteration 4 patterns and smells

- **Date:** 2026-12-15
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs

#### Prompt

```text
ok, so, for now we will not add anything, but, the iteration 4 in sections 5 and 6 of design.md are hard to understand. Can you have a simply b2 english level? with more easy explanation of what we did and why this is benefical?
```

#### Explanation of Changes

Rewrote design.md §5.2 (Factory Method, Decorator, Builder, Chain of Responsibility, State, Facade) and §6.2 (feature envy, primitive obsession, large module) in simpler English, adding a "Why it helps" paragraph to each section. Headings, tables and links were kept so the table of contents still works.

### 2026-12-15: Chain of Responsibility moved to the GoF form

- **Date:** 2026-12-15
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, testing, docs

#### Prompt

```text
so, in the chain of responsability desing, arent we supposed to have each step callind another?
I want to use like gof
```

#### Explanation of Changes

Turned `ModerationCheck` into an abstract handler with a `next` link, `setNext()` and `handle()`, removed `ModerationChain`, made `DuplicateTitleCheck` and `IsbnCatalogCheck` extend it, and linked them with `setNext` in `ApiBuilder`. Rewrote the chain and listener unit tests for the linked form, and updated design.md §5.2.4, the ADR-0007 amendment and the iteration 4 class diagram source.

### 2026-12-16: Reconcile notifications with main (#200)

- **Date:** 2026-12-16
- **Author:** Segun Israel Adesanya
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** database, backend, frontend, testing

#### Prompt

```text
Resolve the merge already in progress on feat/200-in-app-notifications.
Preserve the changes from origin/main and keep all #200 notification behavior.

- Keep main's ApiBuilder and wire the notification routes and dependencies
  into it. Preserve notification delivery for friend requests, group
  invitations, and chat messages.
- Keep main's modular frontend API. Move the notification API calls into
  a module and export them through services/api.ts. Preserve the bell
  and the links to the existing request, invite, and chat views.
- Preserve main's Drizzle journal and snapshots through 0029. Remove the
  superseded feature-branch migration 0028_in_app_notifications.sql from
  this merge and regenerate the notification migration from the merged
  schema. The generated SQL should only add the notification schema.
  Verify its timestamp is greater than 1797333407378.
- Resolve the documentation conflicts, preserving both branches' entries
  and updating the notification migration references.
- Run the relevant checks with a local test database. Leave the merge
  resolved for my review before committing, pushing, or touching staging.
```

#### Explanation of Changes

Wired the inbox into the protected social routes in `ApiBuilder`. Moved the notification calls into a module that uses the shared HTTP client and kept the deep links through main's Home facade. Regenerated the inbox migration as `0030` from the main snapshots and verified the upgrade on disposable PostgreSQL. [Iteration log](log.md#2026-12-16-merge-main-into-the-notification-branch-200-f-not-01)

### 2026-12-16: Monthly recap (#239)

- **Date:** 2026-12-16
- **Author:** João Taveira
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, testing, docs

#### Prompt

```text
quero que planeies a implementaçao das issues 239 e 245
```

Follow-up choices: badges through an empty port until #219, challenge winners computed in the backend, reading days derived from sessions, two PRs. For the UI: "like Spotify Wrapped, but in our app's style", with a grid where each month opens its own wrapped.

#### Explanation of Changes

Planned #239 and #245, then built the monthly part.

- **Backend:** the `statistics/recap/` module (`RecapPeriod`, `ReadingRecap`, `DrizzleRecapQuery`, `RecapService`, the routes), the `ChallengeWinsQuery` adapter with `isWinner`, and the `withRecaps()` builder step.
- **Frontend:** the profile card with real data, the `/profile/recaps` grid and the `/profile/recaps/:period` story.
- **Tests:** unit and integration tests for both apps.
- **Docs:** the API routes and this iteration's log.

### 2026-12-16: Yearly recap (#245)

- **Date:** 2026-12-16
- **Author:** João Taveira
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, testing, docs

#### Prompt

```text
agora faz o anual recapped
```

#### Explanation of Changes

Built the yearly recap on top of the monthly one.

- **Backend:** `RecapPeriod` became an abstract value object with `MonthPeriod` and `YearPeriod`. `periodTotals` adds up by either kind, `list()` returns the yearly recaps and `get()` accepts a year.
- **Frontend:** the story got its year plates (a wall of covers, a bar per month, book of the year). The grid shows each year's recap above its months, and the profile shows the newest yearly recap. The card was renamed to `RecapCard`.
- **Tests and docs:** new and updated tests in both apps. The API routes, the READMEs and the iteration log were updated.

### 2026-12-16: Yearly recap, challenges taken part in and the 365-day grid (#245)

- **Date:** 2026-12-16
- **Author:** João Taveira
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, testing, docs

#### Prompt

```text
ok mete as seguintes coisas, quando houver dados sobre ou seja, caso tenha participado, mete em quantos challenges participei. na zona de dias que li por mês era fixe ver tipo os 365 dias em quadrdos e so ter os que li pintados, nao sei o quão viavel seria pela questao de ser uma pwa mas em full scren no pc talvez de para fazer
```

#### Explanation of Changes

- **Backend:** the `ChallengeWins` port became `ChallengeResults`, whose `tally()` returns the challenges taken part in and those won. Recaps now carry `challengesJoined`.
- **Frontend:** the challenges plate and the summary show the challenges taken part in when there are any. The yearly days plate replaced its twelve bars with every day of the year as a square: a strip of 53 weeks on a wide screen and twelve small months below 900 px. A screen-reader list gives each month's reading days. A follow-up prompt ("na cover do recap anual nao metas os livros, mete tipo o ano em destaque") made the yearly opening plate show only the year, at full plate size, without covers.
- **Tests and docs:** tests for `yearGrid`, the challenge copy and the tally. The API routes and the iteration log were updated.

### 2026-12-16: Reading badge backend and backfill (#219)

- **Date:** 2026-12-16
- **Author:** raindas
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** backend, database, testing, docs

#### Prompt

```text
Work on issue #219 in the current branch, feat/219-badges-achievements.
Read AGENTS.md first. For this pass, implement the backend and migration.

Use the existing records for finished books, reading streaks, counted
minutes, completed sessions, and club rounds. Implement the seven badges
in #219: First Book, Ten Books, Week Warrior, Month Master, Thousand
Minutes, Marathon, and Group Reader. Champion depends on saved challenge
winners and is outside this pass.

Award badges automatically when the qualifying reading activity is saved.
Store one award per reader and badge with an earned date. Keep the
original award and date when progress falls or a write is retried.
Backfill badges for eligible existing readers in the migration.

Add an authenticated endpoint for the signed-in reader's badge catalogue
and current progress. Use the existing profile visibility rule to expose
only earned badges on profiles the viewer may see. Add tests for the
tenth book, backfill, streak reset, and private profile access.

Generate the migration against this branch's Drizzle journal. Flag any
migration collision with the open #200 PR. Leave changes local for review.
```

#### Explanation of Changes

Added transactional badge awards and backfilled eligible readers. Added the authenticated catalogue and the earned badge list on visible profiles. Added integration tests for award persistence, live streak progress, profile access, timed sessions, club reading and backfill. Verified the notifications branch also uses Drizzle index `0030`.

### 2026-12-16: Badges and achievements on reader profiles (#219)

- **Date:** 2026-12-16
- **Author:** raindas
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** frontend, testing, docs

#### Prompt

```text
Continue #219 by adding a Badges and achievements section to the reader's
own profile and to visible reader profiles. Follow the existing profile
layout and styles.

On my profile, show earned badges with their earned date. Show unearned
badges with their unlock condition and progress, such as Week Warrior
with 4/7 days. On another visible profile, show their earned badges only.
A private profile hidden by the existing visibility rules should show
no badge section.

Add frontend tests for earned dates, unearned progress, and the hidden
profile case. Update the API docs and Iteration 4 logs as AGENTS.md
requires. Leave changes local for review.
```

#### Explanation of Changes

Built a shared profile badge section using the profile styles and the existing API responses. The owner's catalogue shows conditions and progress for unearned badges. Visible reader profiles show earned awards only. Tests exercise date display, live progress and the visibility gate. The API docs explain how each profile uses the badge data.

### 2026-12-16: Badge transaction review (PR #276)

- **Date:** 2026-12-16
- **Author:** raindas
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** backend, database, testing, docs

#### Prompt

```text
Address Robert's review comment on PR #276 for issue #219.
Read AGENTS.md first. Work in the #219 review checkout.

Move badge thresholds, eligibility, and award decisions from the SQL
view and trigger function into TypeScript. Use Drizzle queries to read
the existing book, streak, session, and club data. Keep PostgreSQL's
award table, RLS, and unique reader-and-badge key.

Inspect the existing status, session, auto-finish, and streak save paths.
Make awards run within the transaction that saves the qualifying
activity. Preserve safe concurrent awards, permanent earned dates, and
idempotency. The existing SessionCompleted listeners are best-effort,
so do not rely on them alone for a persisted award.

Give existing readers an idempotent backfill that uses the same
TypeScript rules. Document how it runs at release. Check whether
0030_reading_badges.sql has been applied to any shared environment
before changing it. If that is uncertain, flag it for review.

Preserve profile visibility and the #219 API response. Run make check
with a disposable local PostgreSQL database and test retry behavior,
rollback, concurrent awards, and historical backfill. Leave changes
local for review.
```

#### Explanation of Changes

Moved badge rules to TypeScript and evaluated awards inside the qualifying save transactions. Added the backfill and a forward migration to retire the SQL objects while keeping the award table. Documented the unresolved shared migration history and the journal collision with notifications. Added integration tests for retries, rollback, concurrent finishes and historical eligibility.

### 2026-12-16: Reconcile the badge migration with main (#219, PR #276)

- **Date:** 2026-12-16
- **Author:** raindas
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** database, backend, testing, docs

#### Prompt

```text
In the bookmarked-219-review checkout, reconcile the #219 review fix
with the latest origin/main. Preserve the current uncommitted TypeScript
changes. I verified that the original badge migration was not applied
to any relevant shared database.

Keep main's 0030_in_app_notifications SQL, snapshot, and journal entry.
Fold the two unshipped #219 migrations into a single badge migration at
the next available index. It should create the final badge award table,
constraints, and RLS. Keep badge rules and backfill in TypeScript.

Regenerate the Drizzle metadata from the updated base. Update the docs
and run the migration chain, badge backfill, and make check against a
fresh disposable PostgreSQL database. Leave changes local for review.
```

#### Explanation of Changes

Merged the notifications base, generated the table-only badge migration and metadata after it, and restored the uncommitted TypeScript review changes. Updated the release instructions for the consolidated migration and backfill.

### 2026-12-16: Secret reading badges (#244)

- **Date:** 2026-12-16
- **Author:** Segun Israel Adesanya
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** backend, database, testing, docs

#### Prompt

```text
Implement the backend for issue #244 (F-GAM-01) on the current branch.
Read AGENTS.md first. Inspect #219's badge catalogue, award logic, and
profile visibility checks. Extend that implementation.

Add three secret badges earned from completed timed reading sessions.
Use the persisted session end time and the reader's saved timezone.

- Night Reader: from 00:00 inclusive to 04:00 exclusive.
- Early Bird: from 04:00 inclusive to 06:00 exclusive.
- Comeback: at least 30 elapsed days since the previous completed
  session ended. Exclude the current session when finding the previous
  one. A reader's first session cannot earn Comeback.

Preserve #219's permanent award and earned-date behavior. Award once,
even if a session finish is retried. For #244, evaluate secret badges on
sessions completed after release. Use earlier history to measure the
Comeback gap, without retroactively revealing secret badges.

On GET /me/badges, return an unearned secret as a generic placeholder.
If the UI needs a stable key, use an opaque slot identifier. The
response must withhold the real badge ID, name, icon, condition,
threshold, and progress until the badge is earned. Return full details
after unlock. Another reader's visible profile should include only
earned badges. Reuse the existing profile visibility rule.

Add backend tests for Lisbon session ends at 00:40 and 05:30, the
00:00/04:00/06:00 boundaries, Comeback at 31 days, first sessions,
retries, and the API response before and after earning a secret.
Generate any migration after the latest migration in the branch.
Leave changes local for review.
```

#### Explanation of Changes

Extended the timed session save with secret badge awards and a release cutoff. Added generic locked entries to the catalogue and full metadata for earned secrets. The existing profile rule guards earned awards. Added tests for local time boundaries, elapsed gaps, pre-release sessions, retries and API visibility.

### 2026-12-16: Secret badge cards on profiles (#244)

- **Date:** 2026-12-16
- **Author:** Segun Israel Adesanya
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** frontend, backend, testing, docs

#### Prompt

```text
Finish the frontend for #244. Reuse the badge section built in #219.

On my profile, render an unearned secret badge as "???" with a generic
icon and no hint or progress. Use the placeholder supplied by the API.
Keep real secret badge names, assets, and unlock rules out of the
frontend bundle.

After a badge is earned, show its name, icon, condition, and earned date
using the existing earned-badge card. On another reader's profile,
render earned badges only. Keep the existing private-profile behavior.

Add tests for the owner seeing "???" before unlock, the full card after
unlock, and another reader's profile showing no unearned secret badge.
Update the API docs and iteration logs per AGENTS.md. Leave changes
local for review.
```

#### Explanation of Changes

Extended the shared badge section to render generic locked slots and earned secret details. Added earned-only filtering to reader profiles. The API supplies each earned secret's SVG as an image URL, keeping the artwork on the backend. Added frontend render tests and an API assertion for the earned image.

### 2026-12-16: First-visit welcome story before login (#220, F-ONB-01)

- **Date:** 2026-12-16
- **Author:** João Taveira
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** frontend, testing, docs

#### Prompt

```text
faz me o planeamente de um onboarding em qeu apresentes o que é a nossa site, mas apenas da primeira vez em que abrimos o site, e que nos leva para o primeiro log in.
```

#### Explanation of Changes

- Planned first, then built after approval. Choices made with the user: story slides like the recap, shown only when the root `/` is opened, English copy.
- **Frontend:** a `/welcome` story of four plates (what Bookmarked is, timed sessions and streaks, reading together, badges and recaps) ending on sign-up or login; a `bookmarked.welcome-seen` flag in `localStorage`; the auth guard sends a signed-out first visit of `/` to it; `/login?mode=signup` opens the sign-up tab. Fixed a redirect loop found while trying it in the browser (a guard redirect keeps `redirectedFrom`).
- **Tests and docs:** unit specs for the flag, the view, the guard and the sign-up tab, an e2e spec, the F-ONB-01 and F-AUTH-01 requirement text, and the iteration log.

### 2026-12-16: Public group discovery and joining (#241, F-GRP-01)

- **Date:** 2026-12-16
- **Author:** Nimot Imran
- **Model:** DeepSeek V4.1 Flash
- **Tool:** OpenCode
- **Domain:** backend, frontend, testing, docs

#### Prompt

```text
Implement public group discovery and joining so readers can find public clubs and challenges beyond friend invites. The Groups page must list public groups the reader is not a member of with kind, member count and dates; joining must make them a member and open chat and leaderboard; the leaderboard must count only reading on or after the join date; invite-only groups stay hidden and unjoinable; completed public challenges must not appear; discovery must support search by group name. Fix edge cases before finishing; do not commit or push.
```

#### Explanation of Changes

Added `GET /groups/discover` with `findDiscoverable` queries on both group repositories, a discovery service that hides completed public challenges, and escaped case-insensitive name search. Added the discovery section, search box, join flow and card to `GroupsView.vue`, plus frontend API mapping. Added unit, integration, frontend view and API client tests. Updated the API route docs and the iteration 4 log. [Iteration log](log.md#2026-12-16-public-group-discovery-and-joining-241-f-grp-01)

### 2026-12-17: Verify notifications-only upgrade (#219, PR #276)

- **Date:** 2026-12-17
- **Author:** raindas
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** database, testing, docs

#### Prompt

```text
Continue the #219 review fix in this worktree. Preserve the current
uncommitted TypeScript changes and bring in the latest origin/main.

I verified that staging has the notifications table, has no badge_awards
table, and has no journal entry for the original badge migration.

Keep main's 0030_in_app_notifications migration and metadata. Replace
the two unshipped badge migrations with one migration at the next
available index. Generate it against main's latest snapshot so it
creates the final badge award table and constraints with RLS enabled.
Keep the award rules and historical backfill in TypeScript.

Verify the migration on a fresh local database and on a local database
already migrated through notifications. Run the backfill twice to check
that it preserves award dates and creates no duplicates, then run
make check. Leave the changes local for review.
```

#### Explanation of Changes

Confirmed the latest origin/main was already merged, regenerated the badge snapshot from the final schema, and verified the fresh-install and notifications-only upgrade paths. Checked the backfill for idempotency and preserved the pending TypeScript changes.

### 2026-12-17: Integrate secret badges with the reviewed badge architecture (#244)

- **Date:** 2026-12-17
- **Author:** raindas
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** backend, database, frontend testing, docs

#### Prompt

```text
Continue issue #244 on feat/244-secret-badges.

Resolve the merge already in progress with the updated #219 branch
(origin/feat/219-badges-achievements).

Robert's review required moving badge logic from PostgreSQL triggers,
views and functions into TypeScript. Issue #219 now implements this
using badge-rules.ts, badge-activity-query.ts and
badge-award-repository.ts.

Integrate Night Reader, Early Bird and Comeback into that architecture.

Requirements:
- Night Reader: session ends between 00:00 inclusive and 04:00 exclusive.
- Early Bird: session ends between 04:00 inclusive and 06:00 exclusive.
- Both use the reader's saved timezone and persisted session end time.
- Comeback: at least 30 elapsed days since the previous completed
  session ended. Exclude the current session and first-time readers.
- Award secret badges only when a qualifying session is completed.
- Historical sessions can establish the Comeback gap, but the #219
  release backfill must not unlock secret badges.
- Award each badge only once and preserve the original earned date.
- Reuse #219's transaction and reader-locking mechanism.

Preserve the existing #244 frontend behavior:
- Unearned secrets appear as "???" on the owner's profile.
- API responses reveal no secret names, conditions, icons or badge IDs.
- Earned secrets reveal their full details.
- Other readers see only earned badges, subject to profile visibility.

Migration requirements:
- Preserve main's 0030 notifications migration.
- Preserve #219's 0031 reading badges migration and metadata.
- Remove #244's unshipped SQL trigger migration.
- Generate a new migration at the next available index if a database
  index or other structural change is needed.
- Keep badge business rules in TypeScript.

Update the backend and frontend tests, API documentation, and
Iteration 4 logs according to AGENTS.md.

Leave the merge resolved locally for review before committing or pushing.
```

#### Explanation of Changes

Integrated the secret badge rules and metadata with the reviewed TypeScript catalogue, Drizzle activity queries and reader-locked award transaction. The first persisted completion of an active session evaluates secret eligibility and saves the original session end as the earned date. Existing completed history is used for gap calculation and the visible badge backfill stays independent. Regenerated the session history index at migration 0032 and combined the backend and frontend tests and documentation from both branches.

### 2026-12-17: Personal reading speed backend (#242)

- **Date:** 2026-12-17
- **Author:** raindas
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** backend, testing, docs

#### Prompt

```text
Implement the backend for GitHub issue #242, Personal reading speed
(F-READ-02), on feat/242-reading-speed.

Read AGENTS.md and F-READ-02 in the project requirements. Inspect the
existing reading-session repository, reading statistics service,
API endpoints, and completed-session data model.

Reuse the existing statistics architecture and keep the business
logic in TypeScript, consistent with the review feedback on #219.

Requirements:
- Calculate personal reading speed using completed reading sessions
  with positive logged pages and positive counted reading minutes.
- Calculate total eligible pages divided by total eligible minutes.
- Require at least 5 eligible sessions before displaying reading speed.
- If the reader has fewer than 5 eligible sessions, return the number
  of additional sessions required.
- Exclude active, cancelled, and page-less sessions.
- Recalculate from persisted session data after every qualifying session.
- Preserve the precision of the calculation and round appropriately
  for display.
- Restrict personal reading statistics to the authenticated reader.

Extend the existing personal reading statistics endpoint if appropriate.
Avoid adding a database migration unless the existing schema genuinely
requires one.

Add automated tests covering all four acceptance scenarios, zero-minute
sessions, the fifth-session threshold, and the weighted calculation.

Leave changes local for review.
```

#### Explanation of Changes

Extended the existing reading-session query to expose persisted pages read and calculated personal speed and totals together in TypeScript. The authenticated statistics endpoint retains its existing totals and adds the weighted full-precision ratio, display value and eligibility counts. The existing session schema supports all required inputs. Added integration tests for the four acceptance scenarios in issue #242, threshold and eligibility edge cases, and authenticated reader isolation, and updated the API documentation and iteration log.

### 2026-12-17: Personal reading speed on the reader's profile (#242)

- **Date:** 2026-12-17
- **Author:** raindas
- **Model:** GPT-6
- **Tool:** Codex
- **Domain:** frontend, testing, docs

#### Prompt

```text
Continue issue #242 by implementing reading speed on the reader's
own profile.

Reuse the existing profile statistics components and API client.
Follow the current Bookmarked design system.

When the reader has sufficient eligible sessions, display:

Reading speed
0.8 pages/minute

When the reader has only three eligible sessions, display:

Reading speed
Log 2 more reading sessions with pages to unlock your reading speed.

Handle loading, empty, and API error states appropriately.
Use the backend's calculated value and remaining-session count.
Refresh the statistics when the reader returns to their profile
after completing a session.

Add frontend tests for the available reading speed, insufficient
sessions, singular/plural wording, and updated statistics.

Update the API documentation, relevant README sections, and
Iteration 4 log and LLM log according to AGENTS.md.

Leave changes local for review.
```

#### Explanation of Changes

Extended the existing reading time component and typed statistics client with the backend's personal reading-speed response. The owner's profile presents the display value or remaining-session hint and uses its existing loading and error states. The route requests fresh statistics on return from a reading session. Added tests for the speed, wording, loading, errors, API response, navigation refresh and privacy, and updated the README files, API documentation and iteration log.

### 2026-12-17: Profile links open books, folders and challenges (#283)

- **Date:** 2026-12-17
- **Author:** Vasco Gonçalves
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** frontend, testing

#### Prompt

```text
You are going to fix the links in the profile page that are supposed to lead to other tabs. Meaning the Challanges, books and folders. The endpoints and pages are already created, only route the links to the correct page on the app.
```

#### Explanation of Changes

Turned the profile's shelf books, folder cards and "See challenges" into router links to the book page, the library on that folder (`/library?folder=<id>`, which the library page now reads) and the groups page, and "New folder" into a link to the library with its create form open (`/library?newFolder=1`); with tests for each link and for opening the library on a folder. [Iteration log](log.md#2026-12-17-profile-links-open-books-folders-and-challenges-283)

### 2026-12-17: Account settings and password change (#285)

- **Date:** 2026-12-17
- **Author:** Vasco Gonçalves
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** frontend, testing

#### Prompt

```text
Implement a page in settings that allows to change display name time zone profile visibility, make a change password part that needs to input the current password and the new one to change.
```

#### Explanation of Changes

Added the `/settings` page with a Profile form (display name, time zone, profile visibility through the existing `PATCH /me`) and a Password form that checks the current password with Supabase before setting the new one; added `usesPassword` and `changePassword` to the auth service, linked "Settings" in the account menu, and wrote the tests. The issue #285 was written first, and per-item privacy settings were left for a separate story. [Iteration log](log.md#2026-12-17-account-settings-and-password-change-285)

### 2026-12-17: Public group search at the top of Groups

- **Date:** 2026-12-17
- **Author:** Nimot Imran
- **Model:** DeepSeek V4.1 Flash
- **Tool:** OpenCode
- **Domain:** frontend

#### Prompt

```text
In terms of design, I think the search bar to find public groups must be in the beginning of the page. currently we need to scroll down the whole page to find it.
```

#### Explanation of Changes

Moved the "Discover public groups" section and its search box to the top of `GroupsView.vue`, before invites and the reader's groups. Added a frontend test that checks the discovery section is the first content of the page column. [Iteration log](log.md#2026-12-17-public-group-search-at-the-top-of-groups)

### 2026-12-17: Who can see each part of a profile (#287)

- **Date:** 2026-12-17
- **Author:** Vasco Gonçalves
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** database, backend, frontend, testing, docs

#### Prompt

The work was done in parts, one prompt per part, each building on the previous one.

```text
Go for that migration on the database, just a new column for the user table nothing more is needed, the main setting is kept while an attribute with JSON type is added and will store the value for each privacy subsetting
```

```text
Now adapt the privacy endpoints to support the new privacy settings, we should be able to unpack the JSON values and pass them to be used by other routes to get directly a users settings on privacy.
```

```text
Ok. Now we have the database set to also send out the json with the privacy settings and implementation on backend. We need to adapt the backend when a user requests info on another user we filter the information passed based on the privacy settings of the user the info is being requested about. Apply that on the backend only, meaning the filtering of requests to outside data should take into account the settings.
```

```text
For the frontend. The content management on areas where users accessed each other areas should hide or show the widgets accordingly to privacy settings. Widgets are already modular so just do a mixed aproach between the public and private settings appearance. For the privacy page, make a basic one like settings with the selections only for each possible setting with the options for everyone, just friends or only the user.  
```

```text
The reading now and activity should only have the options for friends and only me. For everyone should not be able to view that a random person is reading a book nor see a random review without a specific algorithm handling that. Remove the option for "everyone" on those in the privacy page settings and remove the checks for those options on the rest of the project.
```

```text
Also keep the friends list part on the privacy settings but add it also in the seing the profile of other people, make the friends list of a user on its profile for other people to see according to theior privacy settings. Keep the same format as the frontend for the profile page, make sure to adjust the widget to not have the remove friend buttons and specific user actions.
```

#### Explanation of Changes

The implementation was divided into parts and built incrementally, each part tested before the next. Created story #287 (estimate 8) with sub-issues #288 to #292. Added the `users.visibility` jsonb column with a check constraint, the `Visibility` value object and `CanSeeProfilePart` policy, and `visibility` on `GET`/`PATCH /me`. Applied the rule on the server to profiles, reviews and the public average, the friends' feed and "reading now". Added the Privacy page and per-part hiding on other readers' profiles. Limited activity and "reading now" to friends, showed the friends list on profiles, and gave the seed readers per-part settings after checking that the seed deletes no staging data. Updated F-PROF-02 and the API docs. [Iteration log](log.md#2026-12-17-who-can-see-each-part-of-a-profile-287-f-prof-02)

### 2026-12-18: Iteration 4 retrospective

- **Date:** 2026-12-18
- **Author:** João Taveira
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs

#### Prompt
```text
i want to do our retrospective,

what went good: we finished all features of our MVP
every high prio and crytical feature we planned was finished only leaving 1 medium behind

what went bad:
last iteration we did more of a cleaning up iteration with little feature aditions so this iteration we really needed to do many features and get some work back
some features, even tho lower prio we're left behind

i want to include a table with: all issues done in this iteration organized by effort

what to do next:

claen up the app and find and fix any buggs. 
```

#### Explanation of Changes
Wrote `docs/iterations/4/retrospective.md` in the Iteration 3 format. The team's points went into "What went well" and "What went wrong". The open work table and the effort points table were built from the Iteration 4 items on the sprint board (26 done, 105 points). After review, the action points became broader goals for the time before the final presentation: stability, team testing and bug fixing, cleanup, and a deployed app that works end to end. [Iteration log](log.md#2026-12-18-iteration-4-retrospective)


### 2026-12-18: Iteration 4 claim

- **Date:** 2026-12-18
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** docs

#### Prompt
```text
we added retrospective file in iteration 4. Now , we need to add CLAIM.md for iteration 4
```

#### Explanation of Changes
Wrote `docs/iterations/4/CLAIM.md` following the Iteration 3 claim: a sprint summary built from the retrospective and the log's status table, permalinks on tag `iter-4`, and the CI/CD pipelines table. [Iteration log](log.md#2026-12-18-iteration-4-claim)
