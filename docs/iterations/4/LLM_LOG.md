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

Added `/friends` and a **Friends** navigation item. The new `FriendsView` loads `GET /me/friends` through a new `getFriendList()` client helper, shows each friend's name and `@username`, links the name to `/users/:username`, and removes a friend through `DELETE /friends/:userId` with an inline status message; the empty state links to Explore. The backend already had both routes, so it was left unchanged. Added view, router, header and API-client tests. The e2e suite is deterministic (`playwright.friends.config.ts`): a synthetic Supabase session and mocked API cover all four acceptance scenarios on desktop and mobile without touching the shared database or another reader's friendship. Updated the API route table, the frontend and e2e guides, and the iteration 4 log.

