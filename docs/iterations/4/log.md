# Iteration 4 log

A running record of project work and decisions for iteration 4, with the newest entries at the bottom. See the [iteration 3 log](../3/log.md) for earlier work.

## Status

| Area | State |
|---|---|
| Book genres (#218, F-EXP-06) | Subjects and genres storage (migration `0024`), genre chips on the book page and the Library genre filter. Run `db:backfill-subjects` on each environment after the migration. The For you recommender comes in a follow-up PR |
| Image uploads (#217, F-GRP-01, F-BOOK-02, F-GRP-02) | Buckets (migration `0022`), signed-upload endpoints, the `ImageStorage` port, migration `0023` (`groups.cover_url`, `group_messages.image_path`) and the UI (chat pictures, group covers, manual book cover) are built. Not yet tried against a real Supabase project |
| Friends list (#185, F-SOC-01) | `/friends` lists the reader's accepted friends with name and username, opens each profile and removes a friend; an empty state points to Explore. Deterministic Playwright checks cover all four scenarios |

## Next steps

- #218: after migration `0024` reaches staging and production, run `pnpm --filter @bookmarked/backend db:backfill-subjects` there so existing books get genres.
- #217: try the uploads end to end on staging, add before/after screenshots to the PR, and update the "Asset bucket" in the component diagram.
- #217: files uploaded but never saved stay in the buckets; add a cleanup job if they pile up.
- #217: add `SUPABASE_SERVICE_ROLE_KEY` to the backend's Render environment on staging and production (the backend needs it to upload).
- Apply migration `0022` to staging: [`backend-cd-stg.yml`](../../../.github/workflows/backend-cd-stg.yml) does not run migrations, only production CD does.

## Log

### 2026-12-06: Storage buckets for uploaded images (#217)

- **Decision:** uploaded images go to Supabase Storage and the database keeps only their path or URL, as planned in [infra.md](../../architecture/infra.md#not-needed-in-core). A folder inside the backend container was rejected because Render wipes its disk on every deploy and restart. Cloudflare R2 and S3 were rejected for now because they add a provider and keys, while Supabase already hosts Auth and Postgres.
- Migration [`0022_storage_buckets.sql`](../../../apps/backend/src/database/migrations/0022_storage_buckets.sql) creates `group-covers` and `book-covers` (public) and `chat-media` (private, served with signed URLs). Each one accepts JPG, PNG and WebP images up to 5 MB. Uploads go through the backend with the service role key, so the browser cannot write. The migration skips databases without a `storage` schema (local Docker and CI) and can run more than once. It was checked on a disposable PostgreSQL 16: skipped without `storage`, then created the three buckets and ran a second time without error. [Issue #217](https://github.com/MESW-LES-2627/les-project-group-6/issues/217)

### 2026-12-06: Image uploads for chat, group covers and manual books (#217)

- **Decision:** the browser uploads each image straight to Supabase Storage with a signed upload ticket; the backend only issues tickets and checks the returned path. Rejected: `multipart/form-data` through the backend, because every file would pass through the low-resource Render instance. The backend still builds every path (`groups/<id>/…`, `users/<id>/…`), checks it is in the reader's folder and that the file exists before saving it.
- Backend: `features/image-upload` (`ImageFile`, `ImageFolder`, `ImageUploads`, the `ImageStorage` port and its Supabase adapter); `POST /groups/:groupId/chat/uploads`, `POST /groups/:id/cover/uploads`, `PUT`/`DELETE /groups/:id/cover` (admin only) and `POST /book/cover-uploads`. Chat messages can carry `imagePath` with an empty caption and are served with a 1-hour signed `imageUrl`; challenge and book club responses carry `coverUrl`. Migration [`0023`](../../../apps/backend/src/database/migrations/0023_group_cover_and_chat_images.sql) adds `groups.cover_url` and `group_messages.image_path`. Needs `SUPABASE_SERVICE_ROLE_KEY`; without it the upload routes answer `400`. Routes in [api_routes.md](../../architecture/api_routes.md).
- Frontend: `services/image-upload.ts`, the `ImagePicker` (paperclip) and `GroupCover` (default cover with initials) components, wired into the group chat, the group pages and cards, and the add-book form.
- Tests: backend 624 pass (97% lines), frontend 760 pass.

### 2026-12-09: Book genres from Open Library subjects (#218)

- First half of #218, split from the recommender so it can be reviewed and migrated alone. Follows the [spec](../../superpowers/specs/2026-12-06-for-you-recommendations-design.md) (merged with the recommender PR).
- **Data:** migration [`0024_book_subjects.sql`](../../../apps/backend/src/database/migrations/0024_book_subjects.sql) adds `subjects` and `book_subjects` (RLS on, like `0005`). [`genre-map.ts`](../../../apps/backend/src/features/book/genre-map.ts) maps subjects to 15 genres; a story's genre wins over its audience ("juvenile fantasy" is Fantasy). Imported catalogue books store their first 30 non-noise subjects; `db:backfill-subjects` fills older books and recomputes the idf, which the backend also recomputes at startup.
- **API and UI:** every `BookDto` has `genres`; the book page shows up to 3 genre chips and the Library genre filter now shows.

### 2026-12-09: E2E workflow migrates its database

- The E2E run on main (`70375d3`) failed in the groups, group page and chat specs: the shared database it uses never received migration `0023`, so every query on `groups.cover_url` failed and the app showed "could not load your groups". [`e2e.yml`](../../../.github/workflows/e2e.yml) now runs `db:migrate` before starting the backend.

### 2026-12-10: Friends list (#185, F-SOC-01)

- The backend already served the two routes this story needs (`GET /me/friends`, `DELETE /friends/:userId`), so no backend change was made. The new page is [`FriendsView.vue`](../../../apps/frontend/src/views/FriendsView.vue) at `/friends`, also in the main navigation: it lists each accepted friend with their name and `@username`, the name opens the existing `/users/:username` profile, and **Remove** deletes the friendship and takes the row out at once. With no friends, the page says **No friends yet** and links to Explore. The API client gained `getFriendList()` (the raw `ApiFriend[]`), while `getFriends()` keeps returning group members for the invite lists.
- **Decision: test the page deterministically.** A live-stack spec would need a second reader with an accepted friendship in the shared database, and removing it would edit another reader's row. [`friends.spec.ts`](../../../apps/frontend/e2e/friends.spec.ts) instead restores a synthetic Supabase session and mocks the friends and delete routes, covering the four acceptance scenarios on desktop and mobile. It runs with [`playwright.friends.config.ts`](../../../apps/frontend/playwright.friends.config.ts); the ordinary e2e config excludes it.
- **Tests.** Six view tests in [`FriendsView.spec.ts`](../../../apps/frontend/src/views/__tests__/FriendsView.spec.ts), plus router, header and API-client cases. Frontend unit/component, typecheck and lint pass; the deterministic suite passes on desktop and mobile.

