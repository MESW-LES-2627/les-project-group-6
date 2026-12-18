# Iteration 4 log

A running record of project work and decisions for iteration 4, with the newest entries at the bottom. See the [iteration 3 log](../3/log.md) for earlier work.

## Status

| Area | State |
|---|---|
| For you recommendations (#218, F-EXP-06) | Built: TF-IDF recommender, `GET /api/explore/for-you` and the For you row (#238), on top of the book genres (#248). Run `db:backfill-subjects` on each environment after the migration |
| Profile picture and bio (#251, F-PROF-01) | Built: `avatars` bucket (migration `0025`), `/me/photo` routes, `bio` on `PATCH /me`, the profile editor and pictures on the profile, header, friends list and leaderboards. Not yet tried against a real Supabase project |
| Friends reading now (#253, F-SOC-04) | Built: `GET /me/friends/reading-now` and the Home "Reading now" list with an empty state; the mock is gone |
| Friends' activity (#254, F-SOC-03) | Built: `GET /me/activity` (reviews and finished books of friends, cursor pages of 10) and the "From your circle" feed on Home with load more and an empty state |
| Reading badges (#219, F-GAM-01) | TypeScript award rules, the release backfill, and profile sections implemented on `feat/219-badges-achievements`. The badge table migration follows notifications in the Drizzle journal. Readers see their awards and live progress. Visible reader profiles show earned badges. |
| Secret badges (#244, F-GAM-01) | TypeScript session awards and profile UI integrated with #219. The owner sees generic placeholders until unlock, and visible reader profiles show only earned awards. |
| Backend structure | Features grouped by bounded context (`reading/`, `library/`, `groups/`, `social/`, `statistics/`); the streak is its own `ReadingStreak` aggregate. Iteration 4 class and component diagrams drawn ([design.md §2.2.5](../../design.md#225-iteration-4), [§3.5](../../design.md#35-iteration-4)) |
| Code smells ([design.md §6](../../design.md#6-existing-code-smells-and-possible-refactorings)) | 6.1 to 6.6 fixed: streak as an observer, `DatePeriod`, `MembershipList`, `Friendship.relationTo`, `Username.parse`. Still open: long constructor parameter lists in the services and the router |
| Image uploads (#217, F-GRP-01, F-BOOK-02, F-GRP-02) | Buckets (migration `0022`), signed-upload endpoints, the `ImageStorage` port, migration `0023` (`groups.cover_url`, `group_messages.image_path`) and the UI (chat pictures, group covers, manual book cover) are built. Not yet tried against a real Supabase project |
| Friends list (#185, F-SOC-01) | A section on `/profile` lists the reader's accepted friends with name and username, opens each profile and removes a friend; an empty state points to Explore. The Friends tab and `/friends` route are gone. Deterministic Playwright checks cover all four scenarios |
| Group privacy (F-GRP-01) | Built: the creator chooses Public or Invite only (default), migration `0027` stores it with `invite-only` for existing groups, public groups open to any signed-in reader and accept a join; the group page shows who can join and offers "Join this group" |
| Book moderation (#180, #181, F-BOOK-02) | Implemented on `feat/book-moderation` (not merged): [ADR-0007](../../architecture/adr/0007-moderation-of-manually-added-books.md) accepted without the AI check. Moderation states, automatic checks (duplicate title, ISBN against Open Library), platform admin queue page and the creator's badge |
| In-app notifications (#200, F-NOT-01) | Built locally. The header inbox shows friend requests, group invitations, and new messages from chats the reader does not have open. Read state persists. Staging verification is pending. |
| Personal reading goals (#263, F-READ-05) | Built: `reading_goals` table (migration `0031`), `/profile/goals` routes with live progress, and the goals section on the profile and Home (add, edit, delete); the Home goals mock is gone |
| Monthly recap (#239, F-RET-01) | Built, merged in PR #275: `GET /me/recaps` and `/me/recaps/:period`, the profile card with real data, the grid of months at `/profile/recaps` and the story at `/profile/recaps/:period`. Badges stay empty until #219 |
| Yearly recap (#245, F-RET-01) | PR #280 open against `main`: `GET /me/recaps/2026`, `yearly` in the list, the year's tile in the grid, a yearly story with a 365-day grid, the challenges taken part in, and a second card on the profile |
| First-visit welcome (#220, F-ONB-01 welcome step) | Built, PR open (not merged): a story of four plates at `/welcome`, shown once per browser to a signed-out visitor who opens `/`, ending on sign-up or login. The rest of F-ONB-01 (current book, import, goal) is not built |
| Personal reading speed (#242, F-READ-02) | Backend and owner profile implemented on `feat/242-reading-speed`. `GET /me/reading-stats` returns the weighted pace after five eligible sessions. The profile shows the speed or the remaining session count and refreshes on each visit. |

## Next steps

- #218: after migration `0024` reaches staging and production, run `pnpm --filter @bookmarked/backend db:backfill-subjects` there so existing books get genres and the recommender has data.
- #217: try the uploads end to end on staging, add before/after screenshots to the PR, and update the "Asset bucket" in the component diagram.
- #217: files uploaded but never saved stay in the buckets; add a cleanup job if they pile up.
- #217: add `SUPABASE_SERVICE_ROLE_KEY` to the backend's Render environment on staging and production (the backend needs it to upload).
- #251: apply migration `0025` to staging and production, then try a picture upload end to end.
- Group privacy: apply migration `0027` to staging and production, and decide whether public groups need a discovery list (the current change only opens a group the reader already has the link to).
- Apply migration `0022` to staging: [`backend-cd-stg.yml`](../../../.github/workflows/backend-cd-stg.yml) does not run migrations, only production CD does.
- #219: run the TypeScript backfill after releasing the badge migration and backend.
- #254: add `badge-earned` events to the friends' feed (a third `union all` branch in `DrizzleActivityQuery` and a new `kind`).
- #180, #181: review PR #269, add its before/after screenshots, apply migrations `0028` and `0029` to staging, and grant `is_platform_admin` to the other team accounts that need it with SQL.
- #200: after migration `0030` reaches staging, use two test accounts to verify the badge, exact invite-only invitation, chat delivery with two tabs and a reconnect, and read state after reload.
- #263: the API still accepts a `year` on create and edit, so only the frontend keeps goals on the current year; drop the field in the API if goals must never be for another year.
- #263: staging still has `reading_goals` from the old `0027`; drop the empty table and its `drizzle.__drizzle_migrations` row before `0031` runs there.
- #239: add before/after screenshots to PR #275, and try a closed month on staging with real sessions.
- #245 (PR #280): check that CI ran and #245 is linked; add its screenshots.
- #219: when badges exist, implement the `EarnedBadges` port and pass it to `ApiBuilder` as `earnedBadges`, so the recap's badge plate fills in.
- #220: add before/after screenshots of `/` for a signed-out visitor to the welcome story PR.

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

### 2026-12-13: Personal reading goals (#263)

- **Decision: one row per goal.** [`reading_goals`](../../../apps/backend/src/database/migrations/0031_reading_goals.sql) holds `id`, `user_id`, `year`, `metric` (`books` or `minutes`), `target` (> 0), with `UNIQUE (user_id, year, metric)`, so a reader has at most one books goal and one minutes goal a year, enforced by the database too. Rejected: the first draft of `0027` in `5e79771`, one row per reader and year with `target_books` and `target_minutes` columns, because each goal needs its own id to be read, edited and deleted. It was rewritten in place in `29b39d8` since it was not pushed; staging, which had the draft applied, was reset and migrated again. After merging `main`, which had taken `0027` to `0030` meanwhile, the migration was regenerated as `0031`. [Table UML](../../architecture/table_UML.md)
- **Decision: progress is worked out on every read, never stored.** A goal keeps only its target; `progress` comes from the reading modules' read contracts: books with a `finished_on` day in that year (`ReadingProgressQuery`) and counted minutes of sessions that ended in that year (`ReadingActivityQuery`), UTC years like challenge periods. So no endpoint updates progress and sessions or finished books need no change, the same way the leaderboards are computed. Whether a goal is reached, or on schedule, is worked out by the frontend.
- **Decision: goals are private and can change at any time,** also after they are reached (a reader may beat a goal and raise it). A goal of another reader answers `404`, so ids are not disclosed.
- **Backend** (`29b39d8`): feature [`features/reading/goal`](../../../apps/backend/src/features/reading/goal/) (in the Reading context since the merge with `main`; the `ReadingGoal` aggregate with `GoalYear`, `GoalTarget` and the metric, `DrizzleReadingGoalRepository` mapping a unique violation to `409 GOAL_EXISTS`, `ReadingGoalProgress`, `ReadingGoalService`) and `GET`/`POST /profile/goals`, `GET`/`PUT`/`DELETE /profile/goals/:goalId`, mounted in the `withReading` step of the API builder. The paths follow the issue's request rather than the `/me/...` convention. [API routes](../../architecture/api_routes.md#reading-goals-featuresreadinggoalreading-goal-routests-263-f-read-05) (`9078f6f`)
- **Frontend** (`93c7180`, `452e50f`, `22a2179`): [`ReadingGoals.vue`](../../../apps/frontend/src/components/profile/ReadingGoals.vue), shared by the bottom of the profile and Home ("Your 2026 goals"). Each goal shows "6 of 24 books" with a bar and "Goal reached"; a **+** adds a goal for the current year (the form has no year: the server takes the current one) and is shown while books or minutes is still free; **Edit** changes the target and holds **Delete goal**. Home adds a summary line ("On schedule · 6 books and 2,500 minutes to go."). The Home goals mock (`mocks/home.ts`, `YearGoals`) is removed.
- **Tests:** tagged `F-READ-05`: backend [unit](../../../apps/backend/tests/unit/reading-goal-service.test.ts) and [integration](../../../apps/backend/tests/integration/reading-goal-api.test.ts) (the two-goals rule, ownership, validation, progress from finished books and sessions of that year only); frontend [component spec](../../../apps/frontend/src/components/profile/__tests__/ReadingGoals.spec.ts) and the Home and profile view specs. Backend 734 pass on a disposable PostgreSQL 17 (97.35% lines); frontend 824 pass.

### 2026-12-14: Backend features grouped by bounded context

- **Decision:** the 18 flat folders in `apps/backend/src/features/` are grouped by bounded context, following the components of the [iteration 3 component diagram](../../oop_assets/component_diagram_iteration_3.md): `groups/` (`group`, `challenge`, `book-club`, `invite`, `chat`, `book-requests`), `social/` (`friend`, `activity`), `library/` (the library query, `folders`, `tags`), `reading/` (`status`, `session`) and `statistics/` (the streak service and rules, moved out of `user/`). `book`, `review`, `explore`, `user`, `auth` and `image-upload` stay where they were.
- **Why:** related features now sit together, so each context's boundaries are visible in the tree, and the streak no longer sits inside the Users context. Reading status goes with reading sessions rather than with the library because the session service updates it directly (`ensureInProgress`, `recordPageReached`). Subfolders drop the repeated prefix (`groups/invite/`), but file names are kept (`group-invite-service.ts`) because the ESLint and Stryker rules match on the `-repository`, `-query` and `-routes` suffixes. Rejected: renaming the files too (a bigger diff, and file names that repeat in several folders).
- **Scope:** only files were moved and relative imports updated, with no change in behaviour. The streak data still lives on `User`; making the streak react to events is still smell [6.1.1](../../design.md#611-shotgun-surgery-the-streak-rules).
- **Docs:** links updated in [`design.md`](../../design.md), the [API routes](../../architecture/api_routes.md), the [backend README](../../../apps/backend/README.md#folder-layout), the root README and the `oop-ddd-review` skill. Logs of past iterations and old specs keep their original paths.
- **Tests:** backend typecheck, lint, Prettier and build pass; 713 tests pass (unit and integration, on the local PostgreSQL).

### 2026-12-14: Streak moved out of the User entity

- **Decision:** the daily reading streak is now its own aggregate, [`ReadingStreak`](../../../apps/backend/src/features/statistics/reading-streak.ts), in the Statistics context, with [`IStreakRepository` and `DrizzleStreakRepository`](../../../apps/backend/src/features/statistics/streak-repository.ts). `User` no longer has `currentStreak`, `longestStreak`, `lastReadDate`, `recordReadingDay` or `streakOn`; `StreakService` loads the reader only for their timezone. This is the first half of the refactoring for smell [6.1.1](../../design.md#611-shotgun-surgery-the-streak-rules).
- **Persistence:** the streak keeps its columns in `users`, and only the streak repository reads or writes them. `DrizzleUserRepository` stopped writing them, so a profile edit loaded before a reading day can no longer write the old streak back. Rejected for now: a `reading_streaks` table, which needs a data migration and dropping columns from `users` on staging and production for no change in behaviour. It can be done later behind the same repository.
- **API:** no change in shape. `GET`/`PATCH /me`, `GET /me/streak` and `/users/:username` return the same fields; `ApiDependencies` has a new `streakRepository`.
- **Still to do:** Reading status and Reading session still call `StreakService` directly; replacing those calls with events completes 6.1.
- **Tests:** domain tests moved to `ReadingStreak`; `InMemoryStreakRepository` in the test helpers; new [`streak-repository.test.ts`](../../../apps/backend/tests/integration/streak-repository.test.ts) (empty streak, save and reload, a profile save leaves the streak alone). Backend typecheck, lint, Prettier and build pass; 716 tests pass on the local PostgreSQL.

### 2026-12-14: Code smells fixed: streak, periods, membership, friendship, usernames

- **Streak as an observer** ([6.1.1](../../design.md#611-shotgun-surgery-the-streak-rules)), `bc4827e`): `ReadingStatusService` publishes `ProgressRecorded` (the entry before and after) and `ReadingSessionService` publishes `SessionCompleted`; `StreakService` implements both listeners and applies the streak rules itself. Reading no longer imports Statistics; `ReadingSnapshot` moved to [`reading-status.ts`](../../../apps/backend/src/features/reading/status/reading-status.ts). **Decision:** listeners of `ProgressRecorded` are awaited without a guard, so a failing streak still fails the request as before; session listeners stay best-effort. Rejected: an event bus, since two lists of listeners wired in the router are enough.
- **`DatePeriod`** ([6.1.2](../../design.md#612-duplicated-code-challenge-and-round-periods)), `c4dd964`): new [`utils/date-period.ts`](../../../apps/backend/src/utils/date-period.ts); `ChallengePeriod` and `RoundPeriod` extend it. **Decision:** inheritance over composition, because both are periods in every sense and composition needed a forwarding getter per property. The round "end before start" message is now "The deadline is before the start date".
- **`MembershipList`** ([6.1.3](../../design.md#613-duplicated-code-group-membership)), `691577d`): one value object in [`group.ts`](../../../apps/backend/src/features/groups/group/group.ts), composed by `ChallengeGroup`, `BookClub` and `GroupRoster`; eight hand-written admin checks became `requireAdmin(by, action)`.
- **Friendship status** ([6.2.1](../../design.md#621-feature-envy-and-long-method-the-profiles-friendship-status), new), `2c8def4`): `Friendship.relationTo`, `isOpen` and `isAccepted`; `UserService.getProfileByUsername` split into small private methods.
- **Usernames** ([6.2.2](../../design.md#622-primitive-obsession-typed-usernames), new), `fe82261`): `Username.parse` and `withoutHandle` replace five copies of `.trim().replace(/^@/, '')`.
- **Not done:** long constructor parameter lists with optional dependencies (`BookService`, `UserService`, the `undefined` placeholders in [`router.ts`](../../../apps/backend/src/api/router.ts)). It touches every service and its tests, so it is left for a separate change.
- **API:** no change in shape.
- **Commits:** one per smell, each with its tests and its `design.md` section, so each one can be reviewed on its own.
- **Tests:** new unit tests for `Username.parse`, `Friendship.relationTo` and `MembershipList`; the streak tests now go through the listener methods. Backend typecheck, lint and Prettier pass; 721 tests pass (unit and integration, on a disposable PostgreSQL).

### 2026-12-14: Builder for the API router and Decorator for the catalogue cache

- **Decorator** (`657a782`): [`CachedBookCatalog`](../../../apps/backend/src/features/book/cached-book-catalog.ts) implements `BookCatalog` and wraps another catalogue with the 1 h LRU cache that used to live inside `OpenLibraryCatalog`; [`server.ts`](../../../apps/backend/src/server.ts) wraps the Open Library adapter in it. **Why:** the adapter now only translates Open Library, and any other catalogue gets the cache without changes. **Decision:** an empty answer is not cached, because the port never throws and an empty list may be a failure; before, an empty successful search was cached.
- **Builder** (`74f095c`): [`ApiBuilder`](../../../apps/backend/src/api/api-builder.ts) replaces the 250-line `apiRouter()`. It builds the shared parts (streak, chat, image uploads) once and has one step per bounded context (`withAccount`, `withBooks`, `withReading`, `withChat`, `withGroups`, `withSocial`, `withLibrary`, `withExplore`); `build()` puts the public routes before the authentication guard. [`router.ts`](../../../apps/backend/src/api/router.ts) is the director that calls every step. **Why:** the order of the old blocks decided what was public and which shared objects existed, and was easy to break. Rejected: a Singleton for the database pool (the pool is already created once in `server.ts` and injected) and a Chain of Responsibility for the error handler (a table would be simpler).
- **API:** no change in routes or status codes.
- **Tests:** new [`cached-book-catalog.test.ts`](../../../apps/backend/tests/unit/cached-book-catalog.test.ts) (the cache tests moved there from the adapter) and [`api-builder.test.ts`](../../../apps/backend/tests/unit/api-builder.test.ts) (only called steps are mounted, missing dependencies skip a step, public routes stay public whatever the step order, the chat service is handed over once). Backend typecheck, lint, Prettier and build pass; 727 tests pass (unit and integration, on a disposable PostgreSQL).

### 2026-12-14: Skill to find coupling that design patterns could reduce

- **Added:** the [`decoupling-patterns`](../../../.claude/skills/decoupling-patterns/SKILL.md) project skill. It runs shell commands that measure coupling (the files with the most imports, the most imported modules, imports from one bounded context into another, services that build their own collaborators with `new`, long constructors, `switch`es on a kind) in both apps. It maps each kind of coupling to a pattern from the [refactoring.guru catalog](https://refactoring.guru/design-patterns/catalog) and reports opportunities by priority, each with a sketch and its cost.
- **Why:** `oop-ddd-review` checks the domain model; this skill looks only at how modules depend on each other, so we can pick the next patterns for `design.md` §5 based on real coupling rather than adding them for show. It reuses the R7 proportionality rule and tells the agent to extend the patterns already in place (Observer, Adapter, Strategy, Builder, Decorator) before adding new ones.

### 2026-12-14: Decoupling with design patterns

Applied the opportunities found by the [`decoupling-patterns`](../../../.claude/skills/decoupling-patterns/SKILL.md) review, one commit each.

- **Observer for group events** (`76cab36`): `ChallengeGroupService`, `BookClubService` and `BookPollService` no longer call the chat with their own sentences. They publish a `GroupEvent` (`challenge-created`, `club-started`, `round-started`, `voting-opened`, in [`group-events.ts`](../../../apps/backend/src/features/groups/group/group-events.ts)) and the new [`GroupAnnouncer`](../../../apps/backend/src/features/groups/chat/group-announcer.ts) writes the system message, like `JoinAnnouncer` already did for joins. **Why:** in-app notifications (F-NOT-01) and the group activity feed (F-SOC-03) will react to the same moments; each becomes one listener instead of an edit in three services. Rejected: a Mediator between groups and chat (the dependency only goes one way). [design.md §5.2](../../design.md#512-reacting-to-domain-events--observer). Tests: new [`group-announcer.test.ts`](../../../apps/backend/tests/unit/group-announcer.test.ts); the book club tests run through the real announcer; the challenge test checks the published event.
- **Factory Method for the scoring strategies** (`74b13c2`): [`createScoreStrategies`](../../../apps/backend/src/features/groups/challenge/standings-query.ts) builds one Strategy per win metric from the Reading ports that `server.ts` passes in. `CountedMinutesScore`, `PagesReadScore`, `BooksFinishedScore` and `ClubProgressQuery` no longer default to `new DrizzleReadingActivityQuery(db)`, so the Groups context imports no Reading database class and `server.ts` builds each Reading query once. Rejected: an Abstract Factory for the whole Drizzle/in-memory family. [design.md §5.5](../../design.md#521-creating-the-scoring-strategies--factory-method). Tests: a new integration test scores a challenge through a fake `ReadingActivityQuery`; the other tests use [`reading-queries.ts`](../../../apps/backend/tests/helpers/reading-queries.ts).
- **Observer for the end page of a session** (`43479d1`): `SessionCompleted` now carries `endPage`, and [`ReadingStatusService`](../../../apps/backend/src/features/reading/status/reading-status-service.ts) is a `SessionCompletedListener` that moves the library entry to it. `ReadingSessionService.finish` no longer calls `recordPageReached`; `ApiBuilder` registers the status service before the streak, the order the finish had before. The session still asks the status service for the start page and to put the book in progress, because it needs those answers before it starts. [design.md §5.2](../../design.md#512-reacting-to-domain-events--observer). Tests: two new listener tests in [`reading-status-service.test.ts`](../../../apps/backend/tests/unit/reading-status-service.test.ts); the session tests register the library as a listener.
- **Facade for the frontend API client** (`684c641`): `apps/frontend/src/services/api.ts` (1,725 lines, 138 exports) is split into one module per feature in [`services/api/`](../../../apps/frontend/src/services/api/) on a shared [`http.ts`](../../../apps/frontend/src/services/api/http.ts) core; `api.ts` stays as the [Facade](../../design.md#623-large-module-the-frontend-api-client) that re-exports them with the same export list, so none of the 73 importers or 31 test mocks changed and the HTTP helpers are no longer reachable from views. Rejected: importing the feature modules directly from views. Frontend typecheck, lint and build pass; 797 tests pass. The frontend README and the `decoupling-patterns` skill point at the new layout.

### 2026-12-14: Friends list moves onto the profile (#185, F-SOC-01)

- **Decision:** friends belong on the reader's own profile rather than in a separate destination, so the **Friends** tab and the `/friends` route are gone. The list now lives in [`FriendsList.vue`](../../../apps/frontend/src/components/profile/FriendsList.vue), embedded in [`ProfileView.vue`](../../../apps/frontend/src/views/ProfileView.vue); it keeps the loading, empty and error states, the profile links and the remove confirmation, and `FriendsView.vue` was deleted. Rejected: keeping `/friends` as a redirect, because no page links to it any more and the profile is the only place friends live.
- **Tests:** the view spec moved to [`FriendsList.spec.ts`](../../../apps/frontend/src/components/profile/__tests__/FriendsList.spec.ts); [`ProfileView.spec.ts`](../../../apps/frontend/src/views/__tests__/ProfileView.spec.ts) checks the section is embedded, and the header and router specs were updated. The deterministic friends e2e suite now opens `/profile`.
- Updated the [frontend routes](../../architecture/api_routes.md#frontend-routes-vue-router), the frontend guide and the e2e guide.

### 2026-12-14: In-app notifications for requests, invitations and chat (#200, F-NOT-01)

- Added a recipient-scoped inbox with an unread count and persistent, idempotent read timestamps. Source writes and inbox entries commit together. Notification rows are unique per recipient, event kind and source. [Issue #200](https://github.com/MESW-LES-2627/les-project-group-6/issues/200) · [Migration 0030](../../../apps/backend/src/database/migrations/0030_in_app_notifications.sql) · [API routes](../../architecture/api_routes.md#in-app-notifications-200-f-not-01)
- The bell polls every 10 seconds in the foreground and also refreshes on focus. This uses the same REST endpoints for initial load and subsequent updates, avoiding a second always-open socket. Chat delivery uses the authenticated room for the specific chat and treats any joined tab as open. Links focus the existing request, invitation, or conversation. [Bell](../../../apps/frontend/src/components/layout/NotificationBell.vue) · [Socket rooms](../../../apps/backend/src/features/groups/chat/chat-socket.ts)
- All 735 backend tests passed on disposable PostgreSQL 17, and all 819 frontend tests passed. Local coverage includes recipient isolation, duplicate delivery, repeated mark-read, invite-only invitations, and chat room presence across tabs. Desktop and mobile Chromium checks with a fixture API verified keyboard controls, all three destinations and read state after reload. [Backend integration tests](../../../apps/backend/tests/integration/notifications-api.test.ts) · [Frontend notification tests](../../../apps/frontend/src/components/layout/__tests__/NotificationBell.spec.ts)

### 2026-12-15: Design patterns for moderating manually added books (#180, #181, F-BOOK-02)

- **Decision (proposed):** [ADR-0007](../../architecture/adr/0007-moderation-of-manually-added-books.md). **State** for the book's moderation lifecycle (`pending-review`, `flagged`, `ai-passed`, `approved`, `rejected`), each state saying its transitions and who sees the book, like `ReadingState`. **Observer**: `BookService` publishes "book added manually" after saving, and an AI pre-moderation listener runs the checks, so a failing AI leaves the book `pending-review` instead of blocking creation. **Chain of Responsibility** for the automatic checks (similar title, banned words, then AI; the first flag stops the chain). **Adapter + Null Object** for the AI (`ContentModerator` port, LLM adapter, `NoopContentModerator`). A `requirePlatformAdmin` middleware guards the queue.
- **Rejected:** CoR for the whole "AI → platform admin" escalation (the AI never decides and the admin acts later from a queue; #178 group approval is a different scope), a status string with `switch` in `BookService`, and running the AI check inside the add-book request.
- **Open:** F-BOOK-02 rule 5 and Q10 currently say there is no app-level approval; there is no platform-admin role yet. Documentation only, no code.
- Added the ADR under `docs/architecture/adr/` (the old `docs/ADRs/` folder, ADRs 0001–0006, was removed in `dd3c73a` and stays in git history) and updated the [docs index](../../README.md) and the root README.

### 2026-12-15: Spec for moderating manually added books without AI (#180, #181, F-BOOK-02)

- **Decision:** implement [ADR-0007](../../architecture/adr/0007-moderation-of-manually-added-books.md) **without an AI check**, since this is a university project with no paid AI service. The Chain of Responsibility stays, with two deterministic checks: a duplicate title (similar title and a shared author, pg_trgm) then the ISBN against Open Library (a new `BookCatalog.lookupIsbn`; flags an ISBN that belongs to a clearly different book, `unknown` when Open Library is down). `ai-passed` becomes `checks-passed`. Platform admins are a `users.is_platform_admin` column. Scope: backend, an `/admin/moderation` queue page and a creator badge on the book page.
- **Rejected:** an LLM adapter (no AI service), spam-regex and banned-word checks (not wanted), an env var admin allowlist (needs a redeploy), awaiting the checks inside the add-book request (waits up to the Open Library timeout).
- Spec: [2026-12-15-book-moderation-design.md](../../superpowers/specs/2026-12-15-book-moderation-design.md). Work happens on the `feat/book-moderation` branch.

### 2026-12-15: Moderation of manually added books implemented (#180, #181, F-BOOK-02)

- Implemented the [spec](../../superpowers/specs/2026-12-15-book-moderation-design.md) following the [plan](../../superpowers/plans/2026-12-15-book-moderation.md), on `feat/book-moderation` (PR #269).
- **Data:** migration `0028_book_moderation` adds `books.moderation_status`, `moderation_reason` and `created_by`, plus `users.is_platform_admin`. Existing reader-added books start as `pending-review`. The seed's main account (`ana.silva`) is a platform admin.
- **Domain:**
  - `ModerationState` (State) on `Book`, with `Book.isPublic`.
  - One SQL predicate, `publicBook()`, replaces every `is_community_added = false` filter (search, book page, Explore, reviews, reading activity, standings, subjects, group requests).
  - An approved book can be shelved by ISBN, used in a book club, and is kept when its creator unshelves it.
- **Checks:**
  - `BookService` announces each book added by hand without waiting.
  - `PreModerationListener` runs a list-based chain (`DuplicateTitleCheck`, then `IsbnCatalogCheck` with the new `BookCatalog.lookupIsbn`).
  - The result is stored with a compare-and-set update, so an admin decision taken meanwhile wins.
- **API:** `requirePlatformAdmin` (`403 PLATFORM_ADMIN_REQUIRED`), `GET /admin/books/moderation`, and `POST /admin/books/:id/approve` and `/reject`. `GET /me` returns `isPlatformAdmin`. See [api_routes.md](../../architecture/api_routes.md).
- **Frontend:**
  - `/admin/moderation` page with flagged, checks-passed and pending badges, approve, and reject with a reason. Route guard for admins only and a "Moderation" header link.
  - The creator sees "Pending review" or "Rejected: reason" on the book page.
- **Docs:** [ADR-0007](../../architecture/adr/0007-moderation-of-manually-added-books.md) accepted with an amendment (no AI). F-BOOK-02 rule 5, new rule 9, the scenarios, Q10 and `features_priority.md` updated.
- **Tests:** backend 815 passing (new unit tests for states, chain, checks, listener and middleware; integration tests for visibility, the queue API and the repository). Frontend 825 passing (queue page, route guard, header link, book page badge).
- **Admin account:** migration [`0029_grant_robert_platform_admin.sql`](../../../apps/backend/src/database/migrations/0029_grant_robert_platform_admin.sql) makes `@robert` a platform admin (username matched ignoring case; databases without that user change nothing), so the queue has a reviewer without a manual SQL step on each environment.

### 2026-12-15: Iteration 4 domain model and architecture

- **Domain model:** [design.md §2.2.5](../../design.md#225-iteration-4) and the [iteration 4 class diagram](../../oop_assets/class_diagram_iteration_4.png) ([Mermaid source](../../oop_assets/class_diagram_iteration_4.md)). New `ReadingStreak` aggregate, `MembershipList`, `GroupPrivacy` and `DatePeriod` value objects, three scoring strategies on `PerBookScore`, the `ProgressRecorded` and `GroupEvent` events, image uploads, and the feed and recommender read models. `GroupBookRequest` (#178) is drawn for the first time.
- **Decision:** the abstract `Group` superclass shown since iteration 1 is replaced by composition (`MembershipList`), because the code never had the superclass and 6.3 chose composition. The iteration 4 diagrams show only what is built: book moderation (PR #269) is in, the planned badges are left out.
- **Architecture:** [design.md §3.5](../../design.md#35-iteration-4) and the [iteration 4 component diagram](../../oop_assets/component_diagram_iteration_4.png) ([Mermaid source](../../oop_assets/component_diagram_iteration_4.md)). Components are grouped by bounded context like the backend folders, all links are dashed UML dependencies and domain events are labelled «event». The contexts are drawn inside the auth middleware instead of an arrow from it to each one, and the descriptions in brackets are left out. The component diagram is drawn top to bottom without the database arrows, so it stays readable at page width. Reading status and the streak are shown as their own services. The Search engine service is removed because no folder or service holds it.
- The PNGs are rendered with `@mermaid-js/mermaid-cli` (white background).
- Both diagrams were added to the OOP patterns presentation (a Claude artifact, not in the repository).
- **Design patterns:** [design.md §5](../../design.md#5-existing-design-pattern-instances) now lists eight: Builder (`ApiBuilder`, [5.2.3](../../design.md#523-assembling-the-api-one-context-at-a-time--builder)) and Chain of Responsibility (`ModerationChain`, [5.2.4](../../design.md#524-checking-books-added-by-hand--chain-of-responsibility)) are new sections; the Decorator (`CachedBookCatalog`) is part of 5.3 because it wraps the same port; `ModerationState` is a second State instance in 5.1 and `BookAddedManually` a new Observer event in 5.2. The six code smells of §6 are unchanged.

### 2026-12-15: Clearer iteration 4 domain model text

- [design.md §2.2.5](../../design.md#225-iteration-4) rewritten for readers outside the project: why the streak left `User` (profile and statistics change for different reasons), why groups share a `MembershipList` (the member rules were copied three times), the new challenge metrics and admin-approved manual books, genres and subjects for the For you formula, the Supabase Storage buckets, and why the friends' activity feed is a database query instead of a queue or event stream (our scale is small). The `DatePeriod` bullet was removed (it stays in [§6.2](../../design.md#612-duplicated-code-challenge-and-round-periods)).

### 2026-12-15: Patterns and code smells split by iteration

- [design.md §5](../../design.md#5-existing-design-pattern-instances) and [§6](../../design.md#6-existing-code-smells-and-possible-refactorings) now have an *Iteration 3* and an *Iteration 4* subsection, the only two iterations with patterns and smells. Iteration 3: State, Observer, Adapter, Strategy and the four smells found then. Iteration 4: Factory Method, Decorator, Builder, Chain of Responsibility, the moderation State, and the feature envy and primitive obsession smells.
- The cache Decorator ([5.2.2](../../design.md#522-caching-the-book-catalogue--decorator)) and the moderation State ([5.2.5](../../design.md#525-moderating-books-added-by-hand--state)) were paragraphs inside the iteration 3 Adapter and State sections; they are now their own iteration 4 sections. Links to the renumbered sections were updated in the iteration 3 and 4 logs and in [`iteration_3.md`](../../oop_assets/iteration_3.md).

### 2026-12-15: The frontend API split is a refactoring, not a Facade

- **Decision:** `services/api.ts` only re-exports the feature modules (18 lines, no calls), so it offers no simpler interface and is not a Facade. The split (`684c641`) moved from the patterns to the code smells as [design.md §6.2.3](../../design.md#623-large-module-the-frontend-api-client) (large module, divergent change; Extract Module and Move Function). Iteration 4 now has five patterns and three smells; the Builder, Chain of Responsibility and moderation State sections are renumbered 5.2.3 to 5.2.5.
- The "Facade" wording was removed from the `api.ts` comment, [README.md](../../../README.md), the [frontend README](../../../apps/frontend/README.md), [docs/README.md](../../README.md) and the `decoupling-patterns` skill.

### 2026-12-15: Facade for the home page

- **Facade** (`259a6e6`, [design.md §5.2.6](../../design.md#526-one-call-per-section-of-the-home-page--facade)): [`services/home.ts`](../../../apps/frontend/src/services/home.ts) gives `HomeView.vue` one call per section of the page (`bedside`, `groups`, `requests`, `streak`, `trending`, and the two answers). It hides the 12 API calls from six features and the page's rules: fetch the session's book only when it is not in the library, load each running challenge for its standings, ignore failed requests and invites. The view no longer imports any API function. The behaviour is unchanged: the existing [`HomeView.spec.ts`](../../../apps/frontend/src/views/__tests__/HomeView.spec.ts) passes without edits, and [`home.spec.ts`](../../../apps/frontend/src/services/__tests__/home.spec.ts) tests the rules without mounting the page. Frontend typecheck, lint and build pass; 834 tests pass.
- **Rejected:** a backend `GET /home` (fewer requests, but a new route and one class depending on six contexts; possible next step) and one facade for the whole frontend (it would rebuild the large module of [§6.2.3](../../design.md#623-large-module-the-frontend-api-client)).

### 2026-12-15: Simpler text for the iteration 4 patterns and smells

- [design.md §5.2](../../design.md#52-iteration-4) and [§6.2](../../design.md#62-iteration-4) were rewritten in plainer English (about B2 level): shorter sentences, the problems as lists, and a **Why it helps** paragraph in every pattern and smell, kept apart from what it costs and what we rejected. The headings, tables, links and facts did not change.

### 2026-12-15: Group cover arrow removed from the component diagram

- The `Group membership service → Image uploads` ("group cover") arrow was removed from the [iteration 4 component diagram](../../oop_assets/component_diagram_iteration_4.png) ([Mermaid source](../../oop_assets/component_diagram_iteration_4.md)). `GroupMembershipService` only handles joining and leaving; the cover goes through the separate `GroupCoverService`. The «event» MemberJoined arrow to the Chat service stays: the chat's `JoinAnnouncer` listens for it.
- A `Group membership service → Book club service` «event» MemberJoined arrow was added. [`api-builder.ts`](../../../apps/backend/src/api/api-builder.ts) passes the same join listeners (`JoinAnnouncer` and `BookClubService`) to both the invite and the membership services, so a reader who joins a public club also gets the round's book in their library. The book challenge service is not a listener: standings are worked out from the current members each time they are asked for.

### 2026-12-15: Chain of Responsibility in the GoF form

- The moderation checks now link to each other, as in the GoF book ([design.md §5.2.4](../../design.md#524-checking-books-added-by-hand--chain-of-responsibility), [ADR-0007 amendment](../../architecture/adr/0007-moderation-of-manually-added-books.md)). [`ModerationCheck`](../../../apps/backend/src/features/book/moderation/moderation-chain.ts) is an abstract class with a `next` link: `handle(book)` runs the check and calls `next.handle(book)` only when the book passes. `ModerationChain` was removed; [`ApiBuilder`](../../../apps/backend/src/api/api-builder.ts) links `DuplicateTitleCheck` to `IsbnCatalogCheck` with `setNext`. Behaviour is unchanged: the first check that does not pass ends the chain, and a check that throws still counts as `unknown`. The [class diagram source](../../oop_assets/class_diagram_iteration_4.md) was updated.
- **Why:** the presentation explains the textbook pattern, where each handler passes the request on. **Rejected:** keeping the list-based chain object (fine, but a variant that needed explaining).

### 2026-12-16: Merge main into the notification branch (#200, F-NOT-01)

- Integrated #200 with main's `ApiBuilder`, modular API client and Home facade. Kept transactional delivery for all three event types and Socket.IO room eviction on group leave. [API builder](../../../apps/backend/src/api/api-builder.ts) · [Notification client](../../../apps/frontend/src/services/api/notifications.ts)
- Preserved main's Drizzle history through `0029` and regenerated the notification-only migration at journal timestamp `1797379252908`. A disposable PostgreSQL 17 upgrade from `0029` preserved moderation data and enabled row-level security on the inbox. All 820 backend tests and 840 frontend tests passed. [Migration 0030](../../../apps/backend/src/database/migrations/0030_in_app_notifications.sql)
### 2026-12-16: Group invite and membership arrows point to challenges in the component diagram

- In the [iteration 4 component diagram](../../oop_assets/component_diagram_iteration_4.png) ([Mermaid source](../../oop_assets/component_diagram_iteration_4.md)), the group invite and group membership services now point to both the Book club and the Book challenge services, with the same label for each: "invite friends" from [`GroupInviteService`](../../../apps/backend/src/features/groups/invite/group-invite-service.ts) and "join and leave" from [`GroupMembershipService`](../../../apps/backend/src/features/groups/group/group-membership-service.ts). Both services work on any group through the shared group roster, and the challenge page uses both ([`ChallengeGroupView`](../../../apps/frontend/src/views/ChallengeGroupView.vue)). Before, they only pointed to the book club, which suggested invites and joins were for clubs only.
- The two «event» MemberJoined arrows to the Book club service were replaced by these labels. The book club still listens for MemberJoined (it adds the round's book to the new member's library); the diagram caption says so.
- **Why:** the same service should look the same for both kinds of group. **Trade-off:** neither service calls the club or challenge service; the arrows show what the services are used for. **Rejected:** keeping the MemberJoined label on the club arrows only, since different labels for the same service read as different behaviour.

### 2026-12-16: Monthly recap (#239, F-RET-01)

- Planned #239 and #245 together and split them into two PRs: this one builds the shared core and the monthly recap, and the yearly recap (#245) comes next on the same core. Commits `83e4b6e` (backend), `dc64be6` (frontend) and `3d5e4ca` (docs).
- **Backend:** a new `statistics/recap/` module.
  - `RecapPeriod` is a value object for one month.
  - `ReadingRecap` holds the rules: reading days, the longest run inside the month, the average rating and the favourite book.
  - `DrizzleRecapQuery` reads sessions, finished books and ratings. `RecapService` decides which months are ready in the reader's timezone.
  - `GET /me/recaps` and `GET /me/recaps/:period` are mounted by a new `withRecaps()` builder step. See [api_routes.md](../../architecture/api_routes.md).
- **Decisions:**
  - The recap is computed on each request and nothing is stored. A table filled by a job was rejected: there is no scheduler, and old recaps would go stale when a reader edits past data.
  - Reading days come from the sessions that ended that day in the reader's timezone, at 5+ counted minutes, the streak's rule. A `reading_days` table was rejected because it needs a migration and a change to the streak. The cost: progress saved outside sessions does not count.
  - Challenges won are computed with `StandingsQuery`. `isWinner` moved from the frontend into the challenge domain: the top score must be above 0, and ties count for everyone. A `challenge_winners` table was rejected. Groups implements the `ChallengeWins` port that Statistics owns, so the dependency points from Groups to Statistics.
  - Badges go through an `EarnedBadges` port. Its default is a Null Object that returns no badges until #219.
  - A month is ready once it is over in the reader's timezone. A month that is still open returns `404`.
- **Frontend:**
  - The profile card shows the newest recap and the whole card opens it (`.clickable-card`, as the other cards), with "All recaps" as its only separate link; the mock is gone from `mocks/profile.ts`.
  - `/profile/recaps` is a grid of months per year, each coloured by how much was read.
  - `/profile/recaps/:period` tells the month as full-screen plates in the palette, Spotify Wrapped style as asked: time, books, pages, a calendar with the longest run, favourite, wins and a summary that links to the months around it. A month without reading gets a single "fresh start" plate.
  - The direction is recorded in `apps/frontend/.impeccable/surfaces/`.
- **Tests:**
  - Backend: 846 passing, 97.75% line coverage. New unit tests for the period, the recap rules, the service and challenge wins, plus an API integration test in `America/New_York`.
  - Frontend: 862 passing (utils, card, grid, story, router, API client).

### 2026-12-16: Yearly recap (#245, F-RET-01)

- Built on the monthly recap's core, on `feat/245-yearly-recap` on top of PR #275. PR #280; commits `38e44fa` (backend), `507d8a5` (frontend) and `93c8b32` (docs).
- **Backend:**
  - `RecapPeriod` is now an abstract value object with two kinds, `MonthPeriod` (`2026-11`) and `YearPeriod` (`2026`). Each kind knows its key, its first and last days and its neighbours.
  - `ReadingRecap`, the query, the challenge results and badges only ask the period for its first and last days, so they serve both kinds.
  - The `ChallengeWins` port became `ChallengeResults`: `tally()` returns the finished challenges the reader took part in and those they won, so a recap now has `challengesJoined` next to `challengesWon`. `ChallengeWinsQuery` became `ChallengeResultsQuery`.
  - `periodTotals` replaces `monthlyTotals` and adds up by month or by year. `RecapService.list()` returns `{ monthly, yearly }`, and `get()` accepts `YYYY`. A year is ready on 1 January in the reader's timezone.
  - See [api_routes.md](../../architecture/api_routes.md).
- **Frontend:**
  - The story opens on the year itself at full plate size ("2026. Your year in books."), without the covers the month shows. It then shows a wall of up to 18 covers, every day of the year as a square (read days filled, the longest streak in the plate's mark colour), the busiest month, and "Your book of the year".
  - The challenges plate and the summary say how many challenges the reader took part in: "You won 2 challenges. Out of the 5 you took part in.", or "You took part in 2 challenges" when none was won. The summary shows "2 of 5".
  - The grid puts each finished year's recap above its months, and the current year says when its recap arrives.
  - The profile shows the newest yearly recap under the monthly one. The card is now `RecapCard`, because it shows both kinds.
- **Decision:** the year's days were first drawn as twelve monthly bars. After seeing them, the reader preferred all 365 days as squares, with only the days read filled. On a wide screen they are one strip of 53 weeks; on a phone that strip would make squares of about 5 px, so below 900 px the same days become twelve small month calendars. A separate yearly service was rejected: the period is the only thing that differs, so the period carries the difference.
- **Tests:** backend 855 passing, 97.74% line coverage. New tests cover the year period, totals per year, the challenges taken part in, the four scenarios of #245 in the service, and a yearly API test in `America/New_York`. Frontend 875 passing, including the year's grid (53 weeks, 365 or 366 days) and the challenge copy.

### 2026-12-16: Reading badge backend and backfill (#219, F-GAM-01)

- Seven badges use the saved reading status, streak, session and club data. Group Reader uses the recorded finish day within the round and on or after the member's join day. Marathon uses the longest completed session's counted minutes. The initial implementation used the migration timestamp because the records cannot establish every original unlock date. [Badge migration](../../../apps/backend/src/database/migrations/0031_reading_badges.sql)
- The badge check runs in the same PostgreSQL transaction as the qualifying save. The planned post-save observer could lose an award if its write failed after the activity committed. The reader-and-badge key preserves the original award and timestamp across retries and progress drops. [Migration](../../../apps/backend/src/database/migrations/0031_reading_badges.sql)
- `GET /me/badges` uses the same live streak as `/me/streak`. The profile's existing visibility rule guards earned awards. Champion depends on persisted challenge winners and is deferred. [API routes](../../architecture/api_routes.md) · [Integration tests](../../../apps/backend/tests/integration/badges-api.test.ts) · [Issue #219](https://github.com/MESW-LES-2627/les-project-group-6/issues/219)
- The backend suite passed on PostgreSQL 17 with 820 tests and 97.74% line coverage. The traceability report counted five badge tests and still flagged the existing `F-SOC-02` tag.
- Both branches initially used Drizzle index `0030` and `meta/0030_snapshot.json`. The notifications migration for issue #200 is in [PR #268](https://github.com/MESW-LES-2627/les-project-group-6/pull/268).

### 2026-12-16: Badges and achievements on reader profiles (#219, F-GAM-01)

- Added a shared section below the reading stats on both profiles. The owner's catalogue shows earned dates and live progress toward unearned badges. Another visible profile shows the earned awards from its profile response. The existing hidden profile branch keeps the section out of the page. A separate public badge request would duplicate the visibility decision already made by the profile endpoint. [Profile section](../../../apps/frontend/src/components/profile/BadgeAchievements.vue) · [API routes](../../architecture/api_routes.md#profile-badges-219-f-gam-01) · [Issue #219](https://github.com/MESW-LES-2627/les-project-group-6/issues/219)
- Added tests for earned dates, unlock conditions, progress and visible and hidden profile cases. [Own profile tests](../../../apps/frontend/src/views/__tests__/ProfileView.spec.ts) · [Reader profile tests](../../../apps/frontend/src/views/__tests__/UserView.spec.ts)
- All 837 frontend tests and eight friends-profile Playwright tests passed. Checked badge rendering and visibility in Chromium at desktop and mobile widths with synthetic profile data.

### 2026-12-16: Badge transaction review (PR #276, F-GAM-01)

- Moved eligibility and thresholds to TypeScript. Drizzle reads the saved metrics, and the reading status, completed session and streak repositories write awards in the transaction that saves the qualifying row. A per-reader lock serializes checks across activity types, and the reader-and-badge key preserves earned dates. A post-commit listener could leave a qualifying row committed after an award failure. [Badge rules](../../../apps/backend/src/features/statistics/badge-rules.ts) · [Award writes](../../../apps/backend/src/features/statistics/badge-award-repository.ts) · [Robert's review](https://github.com/MESW-LES-2627/les-project-group-6/pull/276#discussion_r4953289821)
- GitHub shows PR #276 as unmerged and records no deployment of its badge commit. Staging deploys do not run migrations, and the shared databases' migration journals were unavailable for inspection. The review pass initially kept the original badge migration intact and added a cleanup migration while application on shared databases was uncertain. Main already contained `0030_in_app_notifications` from PR #268. · [Notifications PR](https://github.com/MESW-LES-2627/les-project-group-6/pull/268)
- Added a release backfill using the same TypeScript rules and tests for retries, rollback, concurrent awards and historical progress. [Release command](../../../README.md#production-deploy-and-versions) · [Integration tests](../../../apps/backend/tests/integration/badges-api.test.ts)
- `make check` passed on a disposable PostgreSQL 17 database. The release backfill CLI added the historical award on its first run and added zero on its second. The award table still has RLS, and the legacy eligibility view and function were removed.

### 2026-12-16: Reconcile the badge migration with main (#219, PR #276)

- The branch owner confirmed that the original badge migration had not been applied to any relevant shared database. Folded the badge migration and its cleanup into table-only migration `0031`. Its Drizzle snapshot is based on main's notification snapshot at `cf67c7c`. [Badge migration](../../../apps/backend/src/database/migrations/0031_reading_badges.sql) · [Notifications migration](../../../apps/backend/src/database/migrations/0030_in_app_notifications.sql)
- Kept the TypeScript eligibility and backfill from review. A follow-up cleanup migration would have installed the old SQL rules before removing them on every fresh database. [Release command](../../../README.md#production-deploy-and-versions)
- A fresh PostgreSQL 17 database applied the full migration chain with RLS on notifications and badge awards. The backfill added one historical award on the first run and zero on the second, preserving the earned date. `make check` passed against that database.

### 2026-12-16: Secret reading badges (#244, F-GAM-01)

- Added Night Reader and Early Bird using the session end in the saved reader timezone. Comeback measures 720 elapsed hours from the latest earlier completion and excludes the session being saved. [Original migration (superseded)](https://github.com/MESW-LES-2627/les-project-group-6/blob/3fccf383b5a432c3c89a81e9ca55644bc9bc4d35/apps/backend/src/database/migrations/0031_secret_reading_badges.sql)
- The session trigger keeps awards in the same transaction as the finish and stores the release cutoff at migration time. A historical backfill would reveal secrets from earlier activity. Earlier completions are still available to measure Comeback. The existing award key keeps the first earned date. [Original migration (superseded)](https://github.com/MESW-LES-2627/les-project-group-6/blob/3fccf383b5a432c3c89a81e9ca55644bc9bc4d35/apps/backend/src/database/migrations/0031_secret_reading_badges.sql)
- Locked entries expose only `???` and an opaque key. Earned entries reveal the badge metadata, and the existing profile visibility rule governs who sees those awards. [API routes](../../architecture/api_routes.md#profile-badges-219-f-gam-01) · [Integration tests](../../../apps/backend/tests/integration/badges-api.test.ts) · [Issue #244](https://github.com/MESW-LES-2627/les-project-group-6/issues/244)
- All 14 badge integration tests passed with embedded PostgreSQL. Backend type checking, lint, formatting and Drizzle validation passed.

### 2026-12-16: Secret badge cards on profiles (#244, F-GAM-01)

- The existing badge section displays the API's opaque slots with a generic lock. Earned secret cards show the award name, condition, date and icon. The artwork comes from the earned API response because a frontend icon map would expose the assets before unlock. Another reader's visible profile uses the same earned cards. [Badge section](../../../apps/frontend/src/components/profile/BadgeAchievements.vue) · [API routes](../../architecture/api_routes.md#profile-badges-219-f-gam-01) · [Issue #244](https://github.com/MESW-LES-2627/les-project-group-6/issues/244)
- Added tests for locked and earned owner cards and for excluding locked slots on another reader's profile. [Owner profile tests](../../../apps/frontend/src/views/__tests__/ProfileView.spec.ts) · [Reader profile tests](../../../apps/frontend/src/views/__tests__/UserView.spec.ts)
- All 840 frontend tests and 14 badge integration tests passed. Checked image rendering and badge visibility at desktop and mobile widths in Chromium. Checked the production bundle for secret IDs, names, conditions and artwork.

### 2026-12-16: First-visit welcome story (#220, F-ONB-01 welcome step)

- A visitor who opens the site at `/` for the first time in a browser now sees a short story of what Bookmarked is before login: four full-screen plates (what it is, timed sessions and streaks, challenges and book clubs, badges and recaps), the same form and motion as the recap story. The last plate links to "Create an account" (`/login?mode=signup`, which opens the sign-up tab) and "I already have an account"; Skip and Escape go straight to login.
- **Decisions:**
  - Only the root `/` is intercepted, and only when signed out. Links to `/login`, private pages and email links are never held up, so readers coming back from a confirmation or recovery email are not shown it, and the existing Playwright specs need no change.
  - "Seen" is a `bookmarked.welcome-seen` flag in `localStorage`, set when the story opens, so a refresh or a closed tab never shows it again. If storage is blocked it counts as seen, so nobody is stuck on it. Rejected: a flag on the profile, because the visitor has no account yet.
  - This is the welcome step of F-ONB-01 moved before login; the requirement now says so ([requirements.md](../../requirements/requirements.md), [features_priority.md](../../requirements/features_priority.md)). English, like the rest of the UI.
- **Code:** [`WelcomeView.vue`](../../../apps/frontend/src/views/WelcomeView.vue), [`services/onboarding.ts`](../../../apps/frontend/src/services/onboarding.ts), the `/welcome` route and the guard in [`router/index.ts`](../../../apps/frontend/src/router/index.ts), and `?mode=signup` in [`LoginView.vue`](../../../apps/frontend/src/views/LoginView.vue).
- **Tests:** frontend 857 passing, 97.2% line coverage. New specs for the flag, the story and the guard, plus [`e2e/welcome.spec.ts`](../../../apps/frontend/e2e/welcome.spec.ts) (first visit to sign-up, shown once, Skip).

### 2026-12-17: Verify the notifications-only upgrade (#219, PR #276)

- The branch owner verified that staging has the notifications table, with no badge award table or journal entry for the original badge migration. This confirms that the consolidated migration `0031` is the release path after notifications.
- Regenerated the badge snapshot directly from main's `0030` notification snapshot and the final TypeScript schema. Removed the stale metadata for the former eligibility view. A fresh PostgreSQL 17 database and an upgrade from the notification migration now reach the same journal, with RLS and the badge key and foreign key present. Existing notification and reading records survived the upgrade.
- The TypeScript backfill granted four historical awards in each test database. Running it again preserved every earned timestamp and added no rows. `make check` passed against the fresh database. [Badge migration](../../../apps/backend/src/database/migrations/0031_reading_badges.sql) · [Release command](../../../README.md#production-deploy-and-versions)

### 2026-12-17: Secret badges in the reviewed TypeScript architecture (#244)

- Integrated secret awards with #219's reader-locked transaction for completed timers. Drizzle reads the persisted session end, saved timezone and latest previous completion. The award key preserves the original earned date. The release backfill grants visible badges only. [Rules](../../../apps/backend/src/features/statistics/badge-rules.ts) · [Activity query](../../../apps/backend/src/features/statistics/badge-activity-query.ts) · [Award repository](../../../apps/backend/src/features/statistics/badge-award-repository.ts)
- Removed the unshipped secret trigger migration and generated the session history index at 0032 after notifications and the badge table (renumbered to 0033 on 2026-12-18, below). This keeps all award decisions in TypeScript and avoids reintroducing SQL business rules. [Migration](../../../apps/backend/src/database/migrations/0033_secret_badge_session_index.sql)
- Combined the #219 and #244 integration tests, including secret boundaries, historical backfill, rollback, concurrent retries and profile visibility. Extended the owner and reader profile tests for multiple hidden slots. [Integration tests](../../../apps/backend/tests/integration/badges-api.test.ts) · [API routes](../../architecture/api_routes.md#profile-badges-219-f-gam-01) · [Owner profile tests](../../../apps/frontend/src/views/__tests__/ProfileView.spec.ts) · [Reader profile tests](../../../apps/frontend/src/views/__tests__/UserView.spec.ts)
- All 33 migrations applied on fresh PostgreSQL 17 with RLS on the notification and badge tables. The Drizzle journal and snapshots through 0031 match #219, and regeneration reports no schema changes. `make check` passed (838 backend tests, including 18 badge tests, and 846 frontend tests). The production frontend bundle contains no secret badge IDs, names, conditions or artwork.

### 2026-12-17: Personal reading speed backend (#242, F-READ-02)

- Extended the authenticated reading statistics endpoint with a weighted personal pace. The TypeScript rule uses positive pages and counted minutes from saved completed sessions, requires five eligible sessions, and supplies the full-precision ratio and a value rounded for display. Reading both totals from the same session history keeps them consistent after a finish. A stored pace or migration would duplicate existing session data. [Reading speed rule](../../../apps/backend/src/features/statistics/reading-speed.ts) · [API routes](../../architecture/api_routes.md#personal-reading-speed-242-f-read-02) · [Issue #242](https://github.com/MESW-LES-2627/les-project-group-6/issues/242)
- Added tests for all four issue scenarios, the fifth-session threshold, zero counted minutes, the weighted calculation, cancellation and reader isolation. [Integration tests](../../../apps/backend/tests/integration/reading-session-api.test.ts)
- `make check` passed against a freshly migrated disposable PostgreSQL 17 database, with 828 backend tests and 840 frontend tests.

### 2026-12-17: Personal reading speed on the reader's profile (#242, F-READ-02)

- Extended the existing reading time section with the personal pace or remaining eligible-session count from the authenticated statistics endpoint. Reused the profile skeleton and error handling and the existing design tokens. Only the owner's profile supplies the speed. The route reloads statistics on each visit, so there is no client-side pace calculation or separate stored value. [Reading time](../../../apps/frontend/src/components/profile/ReadingTime.vue) · [API routes](../../architecture/api_routes.md#personal-reading-speed-242-f-read-02) · [Issue #242](https://github.com/MESW-LES-2627/les-project-group-6/issues/242)
- Added tests for available and unavailable speed, singular and plural hints, loading, errors, profile navigation after a session, and visibility. [Owner profile tests](../../../apps/frontend/src/views/__tests__/ProfileView.spec.ts) · [Reader profile tests](../../../apps/frontend/src/views/__tests__/UserView.spec.ts)
- `make check APP=frontend` passed with 846 frontend tests. The 16 deterministic desktop and mobile Chromium session tests also passed, including finishing a session and returning through the Done button to the updated speed. [Browser tests](../../../apps/frontend/e2e/continue-session.spec.ts)

### 2026-12-17: Profile links open books, folders and challenges (#283)

- **Issue:** [#283](https://github.com/MESW-LES-2627/les-project-group-6/issues/283) created and assigned to Vasco (estimate 1). The profile's shelf books, folder cards and "See challenges" used `href="#"` and did nothing.
- **Fix:** they are now `RouterLink`s to pages that already existed: a shelf book opens its book page (`/library/:bookId`, [`BookShelf.vue`](../../../apps/frontend/src/components/profile/BookShelf.vue)), a folder card opens the library on that folder (`/library?folder=<id>`, [`FolderList.vue`](../../../apps/frontend/src/components/profile/FolderList.vue)) "See challenges" opens `/groups` ([`ChallengesSummary.vue`](../../../apps/frontend/src/components/profile/ChallengesSummary.vue)), and the "New folder" tile, which emitted an event nobody handled, opens the library with its New folder form open and focused (`/library?newFolder=1`, [`LibrarySidebar.vue`](../../../apps/frontend/src/components/library/LibrarySidebar.vue)), so folders are still created in one place. No backend change.
- **Decision:** the library page reads `?folder=` to select that folder and `?newFolder=1` to open the create form ([`LibraryView.vue`](../../../apps/frontend/src/views/LibraryView.vue)), so a folder can be linked from anywhere; an id that is not one of the reader's folders shows the whole library. Rejected: opening the folder through shared state between the two pages, which is lost on reload and cannot be bookmarked.
- **Tests:** one per link (where it points), a new [`ChallengesSummary.spec.ts`](../../../apps/frontend/src/components/profile/__tests__/ChallengesSummary.spec.ts), and library tests (open on a folder, unknown folder, New folder form open and focused); the library spec now signs in with the fake session so the login guard lets a direct link through. Frontend 848 pass, tagged `F-PROF-01`.

### 2026-12-18: Merge main into the secret badges branch (#244, PR #281)

- After #276 merged, main's `0032_reading_badges` took index `0032`, and #281's `0032_secret_badge_session_index` had an older journal time (`1797497180478` against `1797548340981`), so production's migrate would have skipped it silently. Took main's journal and snapshots, removed the old file and ran `pnpm db:generate --name secret_badge_session_index`, which gave [`0033_secret_badge_session_index`](../../../apps/backend/src/database/migrations/0033_secret_badge_session_index.sql) with a newer time. It uses `CREATE INDEX IF NOT EXISTS`, so a database that already ran the old `0032` is not broken.
- Checked on throwaway databases: a fresh one, one at main's state, and one that already had the index. Kept both branches' changes; the README now names `0032_reading_badges` and `0033_secret_badge_session_index`.

### 2026-12-18: Merge main into the reading speed branch (#242)

- Merged main (badges, secret badges, monthly and yearly recaps, welcome story) into `feat/242-reading-speed`. The profile keeps main's loaders with this branch's `loadReadingStats()` name, so badges, recaps and reading speed all load.
- `readingSpeed` is now required in `ApiReadingStats`, so the three recap tests in [`ProfileView.spec.ts`](../../../apps/frontend/src/views/__tests__/ProfileView.spec.ts) that mocked the stats without it got the field; without it the frontend type check and build failed.

### 2026-12-18: Merge main into the profile links branch (#283, PR #284)

- Merged main (badges, secret badges, monthly and yearly recaps, welcome story, reading speed) into `feat/profile-links`. Only the two logs conflicted; both sides' code was kept.
- #242's test "fetches updated statistics when returning to the profile after a reading session" builds its own router without the `book-detail` and `groups` routes, which the profile now links to, so the profile did not render in it. Added both routes to that test's router in [`ProfileView.spec.ts`](../../../apps/frontend/src/views/__tests__/ProfileView.spec.ts).
