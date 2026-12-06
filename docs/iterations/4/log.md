# Iteration 4 log

A running record of project work and decisions for iteration 4, with the newest entries at the bottom. See the [iteration 3 log](../3/log.md) for earlier work.

## Status

| Area | State |
|---|---|
| Image uploads (#217, F-GRP-01, F-BOOK-02, F-GRP-02) | Migration `0022` creates the Supabase Storage buckets `group-covers`, `book-covers` (public) and `chat-media` (private). Upload endpoints, the `ImageStorage` port and the UI are not built yet |

## Next steps

- #217: write the ADR for Supabase Storage, add the `ImageStorage` port with a Supabase adapter, the upload endpoints (group cover, book cover, chat image) and the `cover_url` and attachment columns, then the UI. Update the "Asset bucket" in the component diagram.
- #217: add `SUPABASE_SERVICE_ROLE_KEY` to the backend's Render environment on staging and production (the backend needs it to upload).
- Apply migration `0022` to staging: [`backend-cd-stg.yml`](../../../.github/workflows/backend-cd-stg.yml) does not run migrations, only production CD does.

## Log

### 2026-12-06: Storage buckets for uploaded images (#217)

- **Decision:** uploaded images go to Supabase Storage and the database keeps only their path or URL, as planned in [infra.md](../../architecture/infra.md#not-needed-in-core). A folder inside the backend container was rejected because Render wipes its disk on every deploy and restart. Cloudflare R2 and S3 were rejected for now because they add a provider and keys, while Supabase already hosts Auth and Postgres.
- Migration [`0022_storage_buckets.sql`](../../../apps/backend/src/database/migrations/0022_storage_buckets.sql) creates `group-covers` and `book-covers` (public) and `chat-media` (private, served with signed URLs). Each one accepts JPG, PNG and WebP images up to 5 MB. Uploads go through the backend with the service role key, so the browser cannot write. The migration skips databases without a `storage` schema (local Docker and CI) and can run more than once. It was checked on a disposable PostgreSQL 16: skipped without `storage`, then created the three buckets and ran a second time without error. [Issue #217](https://github.com/MESW-LES-2627/les-project-group-6/issues/217)
