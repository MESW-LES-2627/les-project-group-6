# Iteration 4 log

A running record of project work and decisions for iteration 4, with the newest entries at the bottom. See the [iteration 3 log](../3/log.md) for earlier work.

## Status

| Area | State |
|---|---|
| For you recommendations (#218, F-EXP-06) | Built: TF-IDF recommender, `GET /api/explore/for-you` and the For you row (#238), on top of the book genres (#248). Run `db:backfill-subjects` on each environment after the migration |
| Profile picture and bio (#251, F-PROF-01) | Built: `avatars` bucket (migration `0025`), `/me/photo` routes, `bio` on `PATCH /me`, the profile editor and pictures on the profile, header, friends list and leaderboards. Not yet tried against a real Supabase project |
| Friends reading now (#253, F-SOC-04) | Built: `GET /me/friends/reading-now` and the Home "Reading now" list with an empty state; the mock is gone |
| Friends' activity (#254, F-SOC-03) | Built: `GET /me/activity` (reviews and finished books of friends, cursor pages of 10) and the "From your circle" feed on Home with load more and an empty state. Badges are not built, so badge events are not in the feed yet |
| Backend structure | Features grouped by bounded context (`reading/`, `library/`, `groups/`, `social/`, `statistics/`); the streak is its own `ReadingStreak` aggregate. The component diagram still shows the iteration 3 layout |
| Image uploads (#217, F-GRP-01, F-BOOK-02, F-GRP-02) | Buckets (migration `0022`), signed-upload endpoints, the `ImageStorage` port, migration `0023` (`groups.cover_url`, `group_messages.image_path`) and the UI (chat pictures, group covers, manual book cover) are built. Not yet tried against a real Supabase project |
| Friends list (#185, F-SOC-01) | A section on `/profile` lists the reader's accepted friends with name and username, opens each profile and removes a friend; an empty state points to Explore. The Friends tab and `/friends` route are gone. Deterministic Playwright checks cover all four scenarios |
| Group privacy (F-GRP-01) | Built: the creator chooses Public or Invite only (default), migration `0027` stores it with `invite-only` for existing groups, public groups open to any signed-in reader and accept a join; the group page shows who can join and offers "Join this group" |
| In-app notifications (#200, F-NOT-01) | Built locally. The header inbox shows friend requests, group invitations, and new messages from chats the reader does not have open. Read state persists. Staging verification is pending. |

## Next steps

- #218: after migration `0024` reaches staging and production, run `pnpm --filter @bookmarked/backend db:backfill-subjects` there so existing books get genres and the recommender has data.
- #217: try the uploads end to end on staging, add before/after screenshots to the PR, and update the "Asset bucket" in the component diagram.
- #217: files uploaded but never saved stay in the buckets; add a cleanup job if they pile up.
- #217: add `SUPABASE_SERVICE_ROLE_KEY` to the backend's Render environment on staging and production (the backend needs it to upload).
- #251: apply migration `0025` to staging and production, then try a picture upload end to end.
- Group privacy: apply migration `0027` to staging and production, and decide whether public groups need a discovery list (the current change only opens a group the reader already has the link to).
- Apply migration `0022` to staging: [`backend-cd-stg.yml`](../../../.github/workflows/backend-cd-stg.yml) does not run migrations, only production CD does.
- Update the component diagram for iteration 4 so its components match the bounded-context folders (Reading, Library, Groups, Social, Statistics).
- #254: add `badge-earned` events to the friends' feed once badges exist (a third `union all` branch in `DrizzleActivityQuery` and a new `kind`).
- #200: after migration `0028` reaches staging, use two test accounts to verify the badge, exact invite-only invitation, chat delivery with two tabs and a reconnect, and read state after reload.

## Log

### 2026-12-06: Storage buckets for uploaded images (#217)

- **Decision:** uploaded images go to Supabase Storage and the database keeps only their path or URL, as planned in [infra.md](../../architecture/infra.md#not-needed-in-core). A folder inside the backend container was rejected because Render wipes its disk on every deploy and restart. Cloudflare R2 and S3 were rejected for now because they add a provider and keys, while Supabase already hosts Auth and Postgres.
- Migration [`0022_storage_buckets.sql`](../../../apps/backend/src/database/migrations/0022_storage_buckets.sql) creates `group-covers` and `book-covers` (public) and `chat-media` (private, served with signed URLs). Each one accepts JPG, PNG and WebP images up to 5 MB. Uploads go through the backend with the service role key, so the browser cannot write. The migration skips databases without a `storage` schema (local Docker and CI) and can run more than once. It was checked on a disposable PostgreSQL 16: skipped without `storage`, then created the three buckets and ran a second time without error. [Issue #217](https://github.com/MESW-LES-2627/les-project-group-6/issues/217)

### 2026-12-06: Image uploads for chat, group covers and manual books (#217)

- **Decision:** the browser uploads each image straight to Supabase Storage with a signed upload ticket; the backend only issues tickets and checks the returned path. Rejected: `multipart/form-data` through the backend, because every file would pass through the low-resource Render instance. The backend still builds every path (`groups/<id>/…`, `users/<id>/…`), checks it is in the reader's folder and that the file exists before saving it.
- Backend: `features/image-upload` (`ImageFile`, `ImageFolder`, `ImageUploads`, the `ImageStorage` port and its Supabase adapter); `POST /groups/:groupId/chat/uploads`, `POST /groups/:id/cover/uploads`, `PUT`/`DELETE /groups/:id/cover` (admin only) and `POST /book/cover-uploads`. Chat messages can carry `imagePath` with an empty caption and are served with a 1-hour signed `imageUrl`; challenge and book club responses carry `coverUrl`. Migration [`0023`](../../../apps/backend/src/database/migrations/0023_group_cover_and_chat_images.sql) adds `groups.cover_url` and `group_messages.image_path`. Needs `SUPABASE_SERVICE_ROLE_KEY`; without it the upload routes answer `400`. Routes in [api_routes.md](../../architecture/api_routes.md).
- Frontend: `services/image-upload.ts`, the `ImagePicker` (paperclip) and `GroupCover` (default cover with initials) components, wired into the group chat, the group pages and cards, and the add-book form.
- Tests: backend 624 pass (97% lines), frontend 760 pass.

### 2026-12-06: Design for "For you" recommendations (#218)

- **Decision:** a content-based recommender on Explore, scoring unread books by TF-IDF-weighted cosine similarity over genres, themes and authors. Genres and themes come from Open Library's `subject` field, stored in new `subjects` and `book_subjects` join tables and mapped to a fixed list of about 15 genres; genres also show on the book page and in the Library filter. Rejected: collaborative filtering (too few users), a `text[]` column (duplicated strings, harder scoring queries), plain weighted overlap (common genres dominate) and embeddings (too heavy). [Spec](../../superpowers/specs/2026-12-06-for-you-recommendations-design.md), [issue #218](https://github.com/MESW-LES-2627/les-project-group-6/issues/218)

### 2026-12-06: For you recommendations built (#218)

- [Implementation plan](../../superpowers/plans/2026-12-06-for-you-recommendations.md), following the [spec](../../superpowers/specs/2026-12-06-for-you-recommendations-design.md).
- **Data:** migration [`0024_book_subjects.sql`](../../../apps/backend/src/database/migrations/0024_book_subjects.sql) adds `subjects` and `book_subjects` (RLS on, like `0005`). [`genre-map.ts`](../../../apps/backend/src/features/book/genre-map.ts) maps subjects to 15 genres; a story's genre wins over its audience ("juvenile fantasy" is Fantasy). Imported catalogue books store their first 30 non-noise subjects; `db:backfill-subjects` fills older books and recomputes the idf, which the backend also recomputes at startup.
- **Recommender:** in [`features/explore/recommendation/`](../../../apps/backend/src/features/explore/recommendation/): `FeatureVector`, the pure `RecommendationScorer`, the `ReaderTasteQuery` and `BookFeatureQuery` read contracts and `RecommendationService`, served at `GET /api/explore/for-you` ([API routes](../../architecture/api_routes.md)). Every `BookDto` now has `genres`.
- **Frontend:** `ForYouRow` above the Explore lists (reason chips in Gold on Cream, "Start here" on fallback, hidden on error), up to 3 genre chips on the book page, and the Library genre filter now shows.
- **Decision:** candidates are prefiltered in SQL (shared author, then theme, then genre; at most 500) and scored in memory. Rejected: scoring every catalogue book, too slow as the catalogue grows. No separate ADR: the repository has no ADR folder and the decision is recorded in the spec and here.
- **Tests:** backend unit and integration tests (631 passing, run on a disposable local PostgreSQL 16) and frontend specs (726 passing), tagged `F-EXP-06`.

### 2026-12-09: Book genres from Open Library subjects (#218)

- First half of #218, split from the recommender so it can be reviewed and migrated alone. Follows the [spec](../../superpowers/specs/2026-12-06-for-you-recommendations-design.md) (merged with the recommender PR).
- **Data:** migration [`0024_book_subjects.sql`](../../../apps/backend/src/database/migrations/0024_book_subjects.sql) adds `subjects` and `book_subjects` (RLS on, like `0005`). [`genre-map.ts`](../../../apps/backend/src/features/book/genre-map.ts) maps subjects to 15 genres; a story's genre wins over its audience ("juvenile fantasy" is Fantasy). Imported catalogue books store their first 30 non-noise subjects; `db:backfill-subjects` fills older books and recomputes the idf, which the backend also recomputes at startup.
- **API and UI:** every `BookDto` has `genres` and `subjects` (themes, rarest first, at most 10); the book page shows up to 3 genre chips, lists every genre and the subjects in its "Your edition" panel, and the Library genre filter now shows.

### 2026-12-09: E2E workflow migrates its database

- The E2E run on main (`70375d3`) failed in the groups, group page and chat specs: the shared database it uses never received migration `0023`, so every query on `groups.cover_url` failed and the app showed "could not load your groups". [`e2e.yml`](../../../.github/workflows/e2e.yml) now runs `db:migrate` before starting the backend.

### 2026-12-10: Friends list (#185, F-SOC-01)

- The backend already served the two routes this story needs (`GET /me/friends`, `DELETE /friends/:userId`), so no backend change was made. The new page is [`FriendsView.vue`](../../../apps/frontend/src/views/FriendsView.vue) at `/friends`, also in the main navigation: it lists each accepted friend with their name and `@username`, the name opens the existing `/users/:username` profile, and **Remove** deletes the friendship and takes the row out at once. With no friends, the page says **No friends yet** and links to Explore. The API client gained `getFriendList()` (the raw `ApiFriend[]`), while `getFriends()` keeps returning group members for the invite lists.
- **Decision: test the page deterministically.** A live-stack spec would need a second reader with an accepted friendship in the shared database, and removing it would edit another reader's row. [`friends.spec.ts`](../../../apps/frontend/e2e/friends.spec.ts) instead restores a synthetic Supabase session and mocks the friends and delete routes, covering the four acceptance scenarios on desktop and mobile. It runs with [`playwright.friends.config.ts`](../../../apps/frontend/playwright.friends.config.ts); the ordinary e2e config excludes it.
- **Tests.** Six view tests in [`FriendsView.spec.ts`](../../../apps/frontend/src/views/__tests__/FriendsView.spec.ts), plus router, header and API-client cases. Frontend unit/component, typecheck and lint pass; the deterministic suite passes on desktop and mobile.

### 2026-12-09: Explore lists hold 12 books (#218)

- For you, Trending (and its random suggestions) and Most read this week now show up to 12 books instead of 10 (`FOR_YOU_SIZE`, `EXPLORE_LIST_SIZE`). Most read shares the Explore list size with Trending. [API routes](../../architecture/api_routes.md)

### 2026-12-09: Author weight lowered to 1.0 (#218)

- **Decision:** the For you author factor goes from 1.5 to 1.0, equal to genres and themes. With 1.5 a shared author (rare, so high idf) outweighed everything else and the row filled with "More from …" picks. Rejected for now: capping the picks per author. [`taste.ts`](../../../apps/backend/src/features/explore/recommendation/taste.ts)

### 2026-12-11: Public and private profile (#252)

- The reader switches their profile between Public and Private from the privacy button on their bookplate (F-PROF-02). `PATCH /me` now takes `profileVisibility` (`public` or `private`, anything else is `400`). [API routes](../../architecture/api_routes.md)
- **Access control (backend):** the existing `CanViewProfile` rule already guarded `GET /users/:userId/reviews` (`403` for strangers) and the book page reviews (a private author's review reaches only friends). `GET /users/:username` now also hides the `bio` of a hidden profile, so a stranger gets only the name, picture and friendship status ("Add friend").
- **Data:** the `profile_visibility` column already defaulted to `private`; migration [`0025_profile_visibility_check.sql`](../../../apps/backend/src/database/migrations/0025_profile_visibility_check.sql) adds a check constraint so only `private` and `public` can be stored.
- **UI:** the bookplate privacy label is now a button ("Private, friends only" or "Public profile") that switches the setting, with an error message if saving fails. The old "Private, only you" label was wrong for F-PROF-02 and was removed.
- **Tests:** backend integration tests for every acceptance scenario, including direct requests by user id ([`profile-visibility-api.test.ts`](../../../apps/backend/tests/integration/profile-visibility-api.test.ts)), unit tests in `user-service.test.ts`, and frontend specs for the bookplate and profile page, tagged `F-PROF-02`.

### 2026-12-11: Books finish on their own at the last page (#249)

- Logging progress up to the book's page count (100%) now moves it to Finished with today as the finish date (F-LIB-01), and it counts for the streak like a manual finish (F-READ-04). Applies to the status editor (`PUT`/`PATCH /reading-status`) and to a timed session ending on the last page. Books without a page count never finish on their own.
- **Decision:** the rule lives in the `ReadingStatus` aggregate (`logProgress`), which reuses the existing `finish` transition, so dates and progress follow the same path as a manual finish. Rejected: checking in the frontend, which would miss timed sessions.
- **Frontend:** the book page uses the status the server saved, so it shows Finished right after saving. [API routes](../../architecture/api_routes.md)
- **Tests:** backend unit and integration tests (668 passing, on a disposable local PostgreSQL 17) and frontend specs (768 passing), tagged `F-LIB-01`.

### 2026-12-11: Subjects collapse on the book page (#250)

- Subjects and genres in the "Your edition" panel already came from #218 ([`f961f36`](../../../apps/frontend/src/components/library/BookEditionPanel.vue)). [`BookEditionPanel.vue`](../../../apps/frontend/src/components/library/BookEditionPanel.vue) now shows the first 5 subjects with a "Show N more" / "Show less" toggle (`aria-expanded`), and still hides the section when a book has none. New spec [`BookEditionPanel.spec.ts`](../../../apps/frontend/src/components/library/__tests__/BookEditionPanel.spec.ts), tagged `F-BOOK-01`.

### 2026-12-11: Profile picture and bio (#251)

- **Decision:** profile pictures reuse the #217 image uploads (Supabase Storage, signed upload tickets, the `ImageStorage` port) in a new public `avatars` bucket, so no new provider or ADR. The database keeps the URL in the existing `users.photo_url`; `users.bio` already existed too, so migration [`0026_avatars_bucket.sql`](../../../apps/backend/src/database/migrations/0026_avatars_bucket.sql) only creates the bucket (JPG, PNG, WebP, 5 MB; skipped without a `storage` schema). Rejected: storing images in Postgres (`bytea`), which bloats the database and every backup.
- **Backend:** `User.describe` (bio, max 160 characters, trimmed, empty clears it) and `User.changePhoto`; `ProfilePhotoService` and `POST /me/photo/uploads`, `PUT`/`DELETE /me/photo`; `bio` on `PATCH /me`. Type and size are checked server-side by `ImageFile` and again by the bucket; the path must be in the reader's own `users/<id>/` folder. `photoUrl` added to `GET /me/friends` and the challenge and book club standings. [API routes](../../architecture/api_routes.md)
- **Frontend:** `ProfileEditor` (opened from "Edit profile" on the bookplate) uploads, changes and removes the picture and edits the bio with a live counter that shows how many characters are over and blocks saving. The picture shows on the bookplate, another reader's profile, the header, the friends invite list and the leaderboards; `MemberAvatar` falls back to the initials when there is none or it fails to load.
- **Tests:** backend 672 pass (unit and integration, on a disposable PostgreSQL 17); frontend 776 pass. New tests tagged `F-PROF-01`.

### 2026-12-11: Friends reading now on Home (#253)

- The Home "Reading now" section shows the reader's friends with a running (not stopped) reading session: picture or initials, name (links to their profile) and book; an empty state when nobody is reading (F-SOC-04). The mocked list in `src/mocks/home.ts` was removed.
- **Decision:** a dedicated `GET /me/friends/reading-now` served by `FriendsReadingNowService` in the friend feature, reusing the friend, reading session and book repositories; friendship is enforced on the server (only accepted friends are asked). The frontend loads it in its own [`FriendsReadingNow.vue`](../../../apps/frontend/src/components/home/FriendsReadingNow.vue), so a failure does not affect the rest of Home. Rejected: a new SQL query joining the tables (more code to keep in step with the session rules for a short friends list). [API routes](../../architecture/api_routes.md)
- **Tests:** backend unit ([`friends-reading-now.test.ts`](../../../apps/backend/tests/unit/friends-reading-now.test.ts)) and integration ([`friends-reading-now-api.test.ts`](../../../apps/backend/tests/integration/friends-reading-now-api.test.ts)) cover every acceptance scenario; backend 699 pass (on a disposable PostgreSQL 17), frontend 789 pass. Tagged `F-SOC-04`.

### 2026-12-11: Friends' activity on the home page (#254)

- **Decision:** the feed is derived from the tables that already record each event, with no new table or migration: a review added is a `reviews` row (at `created_at`, with its rating), a finished book is a `reading_status` row with status `finished` (at `updated_at`, because `finished_on` is a day without a time and could not be ordered against reviews). One `union all` query orders by `(occurred_at, event_id)` and pages with a keyset cursor, 10 per page. Rejected: an `activity_events` table written on every review and status change, which duplicates data, needs a backfill for past events and must be kept in sync on edits and deletes; and offset pagination, which repeats or skips events when new ones arrive between pages.
- **Badges:** there are no badges in the codebase yet, so the feed shows reviews and finished books only. A badge kind is one more branch in the query and one more `kind` value on both sides.
- **Visibility:** only the reader's accepted friends are queried, in the backend. A friend always passes `CanViewProfile` (F-PROF-02), so a friend's private profile does not hide their events, and strangers' events (public or not) never show. Events of reader-added books stay out (#178).
- **Backend** (`ff122b8`, #260): new feature [`features/activity`](../../../apps/backend/src/features/social/activity/) (`ActivityService`, `DrizzleActivityQuery`, the `FeedCursor` value object) and `GET /me/activity`, a dedicated endpoint so the Home aggregation is not touched. [API routes](../../architecture/api_routes.md#friends-activity-featuresactivityactivity-routests-254-f-soc-03)
- **Frontend:** [`FriendActivity.vue`](../../../apps/frontend/src/components/home/FriendActivity.vue) replaces the mocked "From your circle" list on Home: "Ana reviewed *Dune*" with gold stars, "Ana finished *Dune*", relative times, links to the friend's profile and the book, "Load more", an empty state and a retry on error. The activity mock and its type are removed.
- **Tests:** tagged `F-SOC-03`: backend [unit](../../../apps/backend/tests/unit/activity-feed.test.ts) and [integration](../../../apps/backend/tests/integration/activity-feed-api.test.ts) (private friend shown, public stranger hidden, 30 events in three pages, unfriending, reader-added books); frontend [component](../../../apps/frontend/src/components/home/__tests__/FriendActivity.spec.ts) and [utils](../../../apps/frontend/src/utils/__tests__/activity.spec.ts) specs. Backend 705 pass on a disposable PostgreSQL 17; frontend 792 pass.
### 2026-12-11: Close the profile editor after saving the bio (#251)

- **Fix:** the editor now closes once the bio is saved ([`ProfileView.vue`](../../../apps/frontend/src/views/ProfileView.vue)), with a regression test in [`ProfileView.spec.ts`](../../../apps/frontend/src/views/__tests__/ProfileView.spec.ts).

### 2026-12-11: Public and invite-only groups (F-GRP-01)

- **Decision:** the creator chooses **Public** or **Invite only** when creating a challenge or a book club, defaulting to invite only. Changing it later is out of scope. The choice is stored as `groups.privacy` so both group kinds share it; rejected: separate columns on `challenges`/`book_clubs`, which would duplicate the rule and the default for every aggregate.
- **Data:** migration [`0027_group_privacy.sql`](../../../apps/backend/src/database/migrations/0027_group_privacy.sql) adds `privacy` with default `'invite-only'` and a check for `'public'`/`'invite-only'`. Existing rows automatically become invite only.
- **Domain and API:** the `GroupPrivacy` value object in [`group.ts`](../../../apps/backend/src/features/groups/group/group.ts) is carried by both aggregates and the roster. `POST /groups/challenges` and `POST /groups/book-clubs` accept `privacy`; both GETs return it and now show a public group to any signed-in reader. `POST /groups/:id/join` joins a public group (`204`), answers `403` on an invite-only one and does nothing when already a member. Invites keep working in public groups. [API routes](../../architecture/api_routes.md)
- **Frontend:** the create form has Public/Invite only radio cards (invite only preselected) and previews the choice; the challenge and book club pages state "Public · anyone can join" or "Invite only · invited readers only", and a non-member of a public group gets "Join this group" instead of the member-only sections.
- **Tests:** unit tests for the value object, both creation services, join/leave and invites (invite in a public group included); integration [`group-privacy-api.test.ts`](../../../apps/backend/tests/integration/group-privacy-api.test.ts) covers public, invite-only, invalid privacy, legacy rows and invites; frontend specs for the create form and both group pages. Tagged `F-GRP-01`. Integration tests need a live PostgreSQL and were not run here; unit (467) and frontend (109 across the touched specs) pass.
- **Not included:** there is no public-group discovery list, so a reader reaches a public group through its link. The status and next steps record it.

### 2026-12-12: Confirm before removing a friend (F-SOC-01)

- **Fix:** removing a friend now asks for confirmation first, so a stray tap does not break the connection, especially on mobile. The prompt names the reader: `Remove <name> from your friends?`. A cancel leaves the list untouched and sends no request.
- Applies to both places that remove a friend: the friends list ([`FriendsView.vue`](../../../apps/frontend/src/views/FriendsView.vue)) and the friend's profile ([`UserView.vue`](../../../apps/frontend/src/views/UserView.vue)). Reuses the native `window.confirm` dialog already used by the other destructive actions (leave group, remove a library book, delete a review), so no new component or backend change.
- **Tests:** [`FriendsView.spec.ts`](../../../apps/frontend/src/views/__tests__/FriendsView.spec.ts) and [`UserView.spec.ts`](../../../apps/frontend/src/views/__tests__/UserView.spec.ts) check the prompt text, the removal after confirming, and that cancelling keeps the friend. Tagged `F-SOC-01`.

### 2026-12-14: Backend features grouped by bounded context

- **Decision:** the 18 flat folders in `apps/backend/src/features/` are grouped by bounded context, following the components of the [iteration 3 component diagram](../../oop_assets/component_diagram_iteration_3.md): `groups/` (`group`, `challenge`, `book-club`, `invite`, `chat`, `book-requests`), `social/` (`friend`, `activity`), `library/` (the library query, `folders`, `tags`), `reading/` (`status`, `session`) and `statistics/` (the streak service and rules, moved out of `user/`). `book`, `review`, `explore`, `user`, `auth` and `image-upload` stay where they were.
- **Why:** related features now sit together, so each context's boundaries are visible in the tree, and the streak no longer sits inside the Users context. Reading status goes with reading sessions rather than with the library because the session service updates it directly (`ensureInProgress`, `recordPageReached`). Subfolders drop the repeated prefix (`groups/invite/`), but file names are kept (`group-invite-service.ts`) because the ESLint and Stryker rules match on the `-repository`, `-query` and `-routes` suffixes. Rejected: renaming the files too (a bigger diff, and file names that repeat in several folders).
- **Scope:** only files were moved and relative imports updated, with no change in behaviour. The streak data still lives on `User`; making the streak react to events is still smell [6.1](../../design.md#61-shotgun-surgery-the-streak-rules).
- **Docs:** links updated in [`design.md`](../../design.md), the [API routes](../../architecture/api_routes.md), the [backend README](../../../apps/backend/README.md#folder-layout), the root README and the `oop-ddd-review` skill. Logs of past iterations and old specs keep their original paths.
- **Tests:** backend typecheck, lint, Prettier and build pass; 713 tests pass (unit and integration, on the local PostgreSQL).

### 2026-12-14: Streak moved out of the User entity

- **Decision:** the daily reading streak is now its own aggregate, [`ReadingStreak`](../../../apps/backend/src/features/statistics/reading-streak.ts), in the Statistics context, with [`IStreakRepository` and `DrizzleStreakRepository`](../../../apps/backend/src/features/statistics/streak-repository.ts). `User` no longer has `currentStreak`, `longestStreak`, `lastReadDate`, `recordReadingDay` or `streakOn`; `StreakService` loads the reader only for their timezone. This is the first half of the refactoring for smell [6.1](../../design.md#61-shotgun-surgery-the-streak-rules).
- **Persistence:** the streak keeps its columns in `users`, and only the streak repository reads or writes them. `DrizzleUserRepository` stopped writing them, so a profile edit loaded before a reading day can no longer write the old streak back. Rejected for now: a `reading_streaks` table, which needs a data migration and dropping columns from `users` on staging and production for no change in behaviour. It can be done later behind the same repository.
- **API:** no change in shape. `GET`/`PATCH /me`, `GET /me/streak` and `/users/:username` return the same fields; `ApiDependencies` has a new `streakRepository`.
- **Still to do:** Reading status and Reading session still call `StreakService` directly; replacing those calls with events completes 6.1.
- **Tests:** domain tests moved to `ReadingStreak`; `InMemoryStreakRepository` in the test helpers; new [`streak-repository.test.ts`](../../../apps/backend/tests/integration/streak-repository.test.ts) (empty streak, save and reload, a profile save leaves the streak alone). Backend typecheck, lint, Prettier and build pass; 716 tests pass on the local PostgreSQL.

### 2026-12-14: Friends list moves onto the profile (#185, F-SOC-01)

- **Decision:** friends belong on the reader's own profile rather than in a separate destination, so the **Friends** tab and the `/friends` route are gone. The list now lives in [`FriendsList.vue`](../../../apps/frontend/src/components/profile/FriendsList.vue), embedded in [`ProfileView.vue`](../../../apps/frontend/src/views/ProfileView.vue); it keeps the loading, empty and error states, the profile links and the remove confirmation, and `FriendsView.vue` was deleted. Rejected: keeping `/friends` as a redirect, because no page links to it any more and the profile is the only place friends live.
- **Tests:** the view spec moved to [`FriendsList.spec.ts`](../../../apps/frontend/src/components/profile/__tests__/FriendsList.spec.ts); [`ProfileView.spec.ts`](../../../apps/frontend/src/views/__tests__/ProfileView.spec.ts) checks the section is embedded, and the header and router specs were updated. The deterministic friends e2e suite now opens `/profile`.
- Updated the [frontend routes](../../architecture/api_routes.md#frontend-routes-vue-router), the frontend guide and the e2e guide.

### 2026-12-14: In-app notifications for requests, invitations and chat (#200, F-NOT-01)

- Added a recipient-scoped inbox with an unread count and persistent, idempotent read timestamps. Source writes and inbox entries commit together. Notification rows are unique per recipient, event kind and source. [Issue #200](https://github.com/MESW-LES-2627/les-project-group-6/issues/200) · [Migration 0028](../../../apps/backend/src/database/migrations/0028_in_app_notifications.sql) · [API routes](../../architecture/api_routes.md#in-app-notifications-200-f-not-01)
- The bell polls every 10 seconds in the foreground and also refreshes on focus. This uses the same REST endpoints for initial load and subsequent updates, avoiding a second always-open socket. Chat delivery uses the authenticated room for the specific chat and treats any joined tab as open. Links focus the existing request, invitation, or conversation. [Bell](../../../apps/frontend/src/components/layout/NotificationBell.vue) · [Socket rooms](../../../apps/backend/src/features/groups/chat/chat-socket.ts)
- All 735 backend tests passed on disposable PostgreSQL 17, and all 819 frontend tests passed. Local coverage includes recipient isolation, duplicate delivery, repeated mark-read, invite-only invitations, and chat room presence across tabs. Desktop and mobile Chromium checks with a fixture API verified keyboard controls, all three destinations and read state after reload. [Backend integration tests](../../../apps/backend/tests/integration/notifications-api.test.ts) · [Frontend notification tests](../../../apps/frontend/src/components/layout/__tests__/NotificationBell.spec.ts)

