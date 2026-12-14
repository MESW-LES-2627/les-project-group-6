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

Added migration 0028 and a recipient-scoped REST inbox. Connected friend requests, invites, and saved chat messages to transactional notification delivery. Reused the chat room lifecycle to suppress delivery across a reader's open tabs and reused the Home and Groups actions for the notification destinations. Replaced the header mock with an accessible bell and foreground polling. Added backend and frontend regression tests and left the changes local. [Iteration log](log.md#2026-12-14-in-app-notifications-for-requests-invitations-and-chat-200-f-not-01)
