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

### 2026-12-11: Friends' activity on the home page (#254)

- **Date:** 2026-12-11
- **Author:** Robert Gleison
- **Model:** Claude Opus 5.5
- **Tool:** Claude Code
- **Domain:** backend, frontend, testing, docs

#### Prompt

```text
Implement GitHub issue #254 "[Story] See my friends' activity on the home page" (requirement F-SOC-03) and open a PR. Replace the mocked activity component on the home page (apps/frontend) with a real feed of friends' events: reviews added (with rating), books finished, badges earned. Newest first, paginated ("load more", e.g. 10 per page with a cursor), empty state when none. Only friends' activity; respect profile visibility (F-PROF-02, `profile_visibility` on users, existing `CanViewProfile` rule) — a friend can always see. If badges do not exist in the codebase yet, implement reviews + finished books only, design so badges can be added later, and say so clearly in the PR and log. Prefer deriving events from existing tables (reviews, library/reading status finish dates) over a new events table unless the code strongly suggests otherwise; document the decision and what was rejected.
```

#### Explanation of Changes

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

Rewrote migration `0027` to one row per goal (`id`, `metric`, `target`, unique per reader, year and metric); added the `reading-goal` backend feature with the five `/profile/goals` routes, progress computed on read from finished books and session minutes of that year, and `409 GOAL_EXISTS` for a third goal; added the shared `ReadingGoals` component on the profile and Home (add, edit, delete, on-schedule summary) and removed the Home goals mock; with backend unit and integration tests, frontend specs and the API routes and table UML docs. [Iteration log](log.md#2026-12-13-personal-reading-goals-263)

