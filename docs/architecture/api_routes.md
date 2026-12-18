# API routes and endpoints

Every route the app has today: the backend REST API, the chat WebSocket, and the frontend pages. Written from the code on branch `7-feature-f-auth-01-sign-up-log-in-log-out-supabase-auth-our-users-table` (Supabase auth included). Update this file when a route is added, renamed or removed.

## Authentication

- Every backend route needs `Authorization: Bearer <Supabase access token>`, except the two marked **Public**.
- The acting reader always comes from the token. No route takes a `userId` in the body, query or path; "my" data lives under `/me/...`.
- Without a valid token the API answers `401 UNAUTHENTICATED`. With a token but no `users` row yet (profile not created) it answers `403 PROFILE_REQUIRED`. `POST /me` is the only protected route that works before the profile exists.
- CORS and Socket.IO accept only the origins in the backend's `CORS_ORIGINS` (any origin when it is empty, for local development).

Wiring: [`apps/backend/src/api/api-builder.ts`](../../apps/backend/src/api/api-builder.ts), one step per bounded context, called in order by [`router.ts`](../../apps/backend/src/api/router.ts). Each feature's routes are in `apps/backend/src/features/<feature>/*-routes.ts`.

## Backend REST API

### Health

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | Public | Returns `200 {status, db}` if the database answers, `503` if it is down. |

### User and profile (`features/user/me-routes.ts`)

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/usernames/:username/availability` | Public | Tells the sign-up form whether a username is free (`{ available }`, case-insensitive). Limited to 20 checks a minute per IP, then `429 TOO_MANY_REQUESTS`. |
| POST | `/me` | Token only | Creates the signed-in reader's `users` row (`username`, `displayName`, `timezone`); `409 USERNAME_TAKEN` if taken. |
| GET | `/me` | Token + profile | Returns the signed-in reader's profile with the live streak (`streakType`, `currentStreak`, `longestStreak`, `readToday`) `isPlatformAdmin` (#180) and `visibility`, who can see each part of the profile (#287). `currentStreak` is 0 once a whole day was missed (F-READ-04). |
| GET | `/me/streak` | Token + profile | Returns the signed-in reader's live streak and the last 28 days (`current`, `longest`, `readToday`, `lastReadDate`, `streakType`, `freezesLeft`, `days`). A day is `read` when its sessions add up to 5+ counted minutes or it belongs to the current run of the streak. Every screen (Home, my profile, another reader's profile) gets this same shape. |
| GET | `/me/badges` | Token + profile | Lists seven visible badges and three secret badge slots for the signed-in reader. Visible and unlocked entries have `id`, `name`, `description`, `progress`, `target`, `unit` and `earnedAt` (an ISO timestamp or `null`). Unlocked secrets also have `icon` and `iconUrl` (an SVG image data URL). A locked secret has only an opaque `id`, `name: "???"` and `earnedAt: null`. |
| PATCH | `/me` | Token + profile | Updates the reader's `displayName`, `timezone`, `bio` (F-PROF-01: at most 160 characters, trimmed; empty or `null` clears it; longer is `400`) `profileVisibility` (`public` or `private`, anything else is `400`; F-PROF-02) and/or `visibility` (#287), returning the updated profile with streak data. |
| GET | `/users?q=` | Token + profile | Searches readers by username or display name (F-SOC-02, F-EXP-01). Strips `@`, matches case-insensitively, returns at most 20 matching reader cards (`id`, `username`, `displayName`, `photoUrl`, `bio`, `profileVisibility`). |
| GET | `/users/:username` | Token + profile | Returns another reader's profile by username (case-insensitive, `@` stripped). Enforces privacy (F-PROF-02), includes reading stats when visible (`streak`, the same object as `GET /me/streak` with the reader's 28-day calendar, or `null` when hidden; `books`, their library entries in progress and finished with `folderIds` and `tagIds` emptied, or `null` when hidden; `totalMinutes`, `sessionsCount`), and returns friendship status with the caller (`none`, `pending_sent`, `pending_received`, `friends`, `self`). Each part follows the reader's `visibility` (#287): `books` gives `books`, `stats` gives `streak`, `totalMinutes` and `sessionsCount`, `friendsList` gives `friends` (their friends as `userId`, `displayName`, `username`, `photoUrl`, F-SOC-01); a part hidden from the caller is `null` (stats `0`) and is listed in `hiddenParts` (`books`, `stats`, `reviews`, `friendsList`). `isVisible` is `false` only when every one of those parts is hidden: then only the name, username and picture are shown and `bio` is `null` too. Earned `badges` (`id`, `name`, `description`, `earnedAt`) belong to the `stats` part: `null` when stats are hidden. |

**Who can see each part of a profile (#287, F-PROF-02).** `visibility` is an object with one audience per part: `books`, `stats`, `reviews`, `activity`, `readingNow` and `friendsList`, each `only_me`, `friends` (the default) or `everyone`. `activity` and `readingNow` stop at `friends`: there is no public feed or "reading now", so `everyone` is `400` for them. `PATCH /me` takes only the parts to change, e.g. `{ "visibility": { "reviews": "only_me" } }`, and keeps the others; an unknown part or audience is `400` and nothing is saved. `profileVisibility` is now a shortcut: sending `public` sets every part to `everyone` (activity and reading now to `friends`), `private` sets every part to `friends`, and a `visibility` sent with it is applied after it. In responses, `profileVisibility` is `public` only when every part is as open as it can be, otherwise `private`. Where it applies: `GET /users/:username` (books, stats, friends list), `GET /users/:userId/reviews` (`403` when `reviews` is hidden from the caller), the book page's reviews and public average (only `everyone` reviews count publicly; a friend's `only_me` review is hidden from friends too), and the friends' activity feed and "reading now", which leave out a friend whose `activity` or `readingNow` is `only_me`.

### Profile badges (#219, F-GAM-01)

`/profile` reads `GET /me/badges`. Earned badges show the UTC calendar date from `earnedAt`. Unearned visible badges show `description` and progress such as `4/7 days` from `progress`, `target` and `unit`. Locked secret badges use the API's opaque key and `???` label with a generic lock icon. Earned secret cards display the API's image from `iconUrl` and the unlock condition from `description`.

Secret badges (#244) unlock when a saved active timer is completed by the backend after release, using the persisted session end and reader timezone. Each unlocked secret reports one qualifying session (`progress: 1`, `target: 1`, `unit: "sessions"`). It uses the real badge ID and the saved session end time as `earnedAt`. Later sessions preserve that timestamp. Comeback uses the latest earlier completed session, including history saved before release.

`/users/:username` reads `badges` from the existing profile response. Visible profiles receive earned awards only. The view uses the same earned cards as the owner, including `iconUrl` and `description` for earned secret badges. The section has an empty state for `[]`. Profiles with `isVisible: false`, or whose `stats` part is hidden from the viewer (#287), omit the section.

Badge eligibility and thresholds are defined in the backend. A qualifying reading status, session or streak save commits its new awards in the same transaction. The release backfill uses the seven visible badge rules and leaves secret slots locked until a qualifying timer is completed. See the [release command](../../README.md#production-deploy-and-versions).

### Books (`features/book/book-routes.ts`)

| Method | Path | Description |
|---|---|---|
| POST | `/book` | Registers a book in the catalog (title, description, ISBN-13, page count, cover, optional `publishedYear`). `publishedYear` must be a JSON number holding a whole year from 1000 to the current (UTC) year, or `null`/omitted; anything else, including a string such as `"1965"`, is `400`. The server marks it community-added (private to the reader, #178), records the reader as its creator, sets it to `pending-review` and puts it on the reader's shelf as "Not started" (`201`). The automatic checks then run without delaying the answer (#181, see "Book moderation" below). An ISBN of a public book (catalogue or approved) shelves that book instead; the ISBN of another reader's private book answers `409 ISBN_TAKEN` and shows nothing of it. |
| POST | `/book/cover-uploads` | #217: a signed upload ticket for the cover of a book the reader is adding (`contentType` JPG/PNG/WebP, `size` ≤ 5 MB). `201 { bucket: 'book-covers', path, token }`. Send the `path` as `coverPath` in `POST /book`, which stores its public URL; a `coverPath` outside the reader's folder is `400`, one never uploaded `404`. |
| GET | `/book?q=` | Searches the catalog by title, author or ISBN (F-EXP-01). Tolerates small typos and missing accents (`pg_trgm` + `unaccent`); 6 to 13 digits (hyphens and spaces ignored) also match an ISBN-13 prefix. Best match first, at most 20. Reader-added books are left out until a platform admin approves them (#178, #180). An empty `q` returns `[]`. When fewer than 5 books match, Open Library is searched too; its books (with an ISBN-13) are added to the catalog and returned after the local ones. |
| GET | `/book/:id` | Returns one book by id. A reader-added book that is not approved answers `404` to everyone who does not have it in their library (#178, #180); the same applies wherever a book is reached by id (library, reading status, sessions, reviews, book clubs). |

Every book in a response (`BookDto`, also the `book` of library items and of the Explore lists) carries `publishedYear`: the year of first publication, or `null` when unknown. It comes from Open Library's `first_publish_year` on import, from `POST /book`, or from the one-off `db:backfill-years` script (#197).

Every `BookDto` also carries `genres` (F-EXP-06): the genres of the book's Open Library subjects, the genre most subjects map to first, `[]` when unknown, and `subjects`: the book's themes (subjects with no genre, such as `dragons`), rarest first, at most 10. Subjects are stored when a catalogue book is imported, or by the one-off `db:backfill-subjects` script.

Every `BookDto` also carries `moderationStatus` and `moderationReason` (#180). Both are `null` for a public book (catalogue or approved). For a private reader-added book, which only its creator can open, `moderationStatus` is `pending-review`, `flagged`, `checks-passed` or `rejected`, and `moderationReason` is the admin's reason when `rejected` (the checks' reasons are only shown to admins). Library items carry the same fields plus `isPublic`.

There is no `DELETE /book/:id`: other readers' statuses, reviews and sessions depend on a book, and no reader owns the shared catalog. A reader-added book that is not approved is deleted when its last reader removes it from their library (#178); an approved one stays in the catalogue (#180).

### Book moderation (`features/book/moderation/moderation-routes.ts`, #180, #181)

Platform admins only (`users.is_platform_admin`, granted with SQL). Anyone else gets `403 PLATFORM_ADMIN_REQUIRED`. See [ADR-0007](adr/0007-moderation-of-manually-added-books.md).

| Method | Path | Description |
|---|---|---|
| GET | `/admin/books/moderation` | The reader-added books waiting for a decision: `flagged` first, then `checks-passed`, then `pending-review`, oldest first in each. Each item has `id`, `title`, `authors`, `description`, `isbn13`, `pageCount`, `publishedYear`, `coverUrl`, `status`, `reason` (why a check flagged it), `createdAt` and `addedBy` (`{ id, username, displayName }`, or `null` for a deleted account). |
| POST | `/admin/books/:id/approve` | Makes the book public for every reader (`200 { id, status: 'approved', reason: null }`). |
| POST | `/admin/books/:id/reject` | Body `{ reason }` (1 to 500 characters after trimming, else `400`). Keeps the book private to its creator, who sees the reason (`200 { id, status: 'rejected', reason }`). |

Both decisions answer `404` for an unknown id or a catalogue book, and `409 INVALID_MODERATION_TRANSITION` for a book already approved or rejected (or changed by someone else meanwhile).

### Reading status (`features/reading/status/reading-status-routes.ts`)

| Method | Path | Description |
|---|---|---|
| PUT | `/reading-status` | Sets (creates or replaces) the reader's status and current page for a book. |
| PATCH | `/reading-status/:id` | Updates one of the reader's own reading status entries (status, current page); another reader's entry answers `404`. |
| PUT | `/reading-status/:id` | Same as the PATCH above (alias). |
| PATCH | `/reading-status` | Same update, with the entry `id` in the body instead of the path. |
| DELETE | `/reading-status/:id` | Deletes one of the reader's own entries (`204`; `404` for another reader's). |
| DELETE | `/reading-status?bookId=` | Deletes the reader's entry for that book. |
| PUT | `/library/:bookId` | Adds or updates the book in the reader's library (status, page, `startedOn`, `finishedOn`). |
| DELETE | `/library/:bookId` | Removes the book from the reader's library (also `DELETE /me/library/:bookId`). A reader-added book that no reader has any more is deleted, with its sessions, reviews and tags (#178). |

A current page equal to the book's page count (100%) moves the entry to `finished`, with today as `finishedOn`; the response carries the saved status. Books without a page count never finish on their own. A timed session ending on the last page does the same (#249).

### Library (`features/library/library-routes.ts`)

| Method | Path | Description |
|---|---|---|
| GET | `/me/library?status=&q=` | Lists the reader's books with their reading status, `folderIds` and `tagIds`, optionally filtered by status. `q` (title, author or ISBN, trimmed and cut to 100 characters) keeps only the books that match with the same rules as `GET /book?q=` (typos, accents, ISBN prefix), best match first; blank returns the whole library (#201). |

### Library folders (`features/library/folders/library-folder-routes.ts`, F-LIB-03)

Every route is scoped to the signed-in reader: a folder that belongs to someone else answers `404`.

| Method | Path | Description |
|---|---|---|
| GET | `/me/library/folders` | Lists the reader's private folders with their book `count`, sorted by name. |
| POST | `/me/library/folders` | Creates a folder (`name`, 1 to 100 characters) and returns it (`201`). Duplicate names ignoring case answer `409 FOLDER_NAME_TAKEN`. |
| PATCH | `/me/library/folders/:folderId` | Renames one of the reader's folders (`200`; `409 FOLDER_NAME_TAKEN`). |
| DELETE | `/me/library/folders/:folderId` | Deletes the folder (`204`); its books stay in the reader's library and in their other folders. |
| PUT | `/me/library/folders/:folderId/books/:bookId` | Puts a book that is already in the reader's library into the folder (`204`). A book can be in several folders; adding it twice is a no-op. |
| DELETE | `/me/library/folders/:folderId/books/:bookId` | Removes the book from that folder only (`204`); its reading status is untouched. |

### Library tags (`features/library/tags/library-tag-routes.ts`, F-LIB-04)

Tags are private to the reader. They are created on first use, stored in lower case (`Audiobook` and `audiobook` are the same tag) and deleted once no book carries them. Another reader's tag answers `404`.

| Method | Path | Description |
|---|---|---|
| GET | `/me/library/tags` | Lists the reader's tags with their book `count`, sorted by name. |
| POST | `/me/library/books/:bookId/tags` | Adds the tag `name` (1 to 40 characters) to a book already in the reader's library, creating the tag if needed, and returns it (`200`). Tagging twice is a no-op. |
| DELETE | `/me/library/books/:bookId/tags/:tagId` | Removes the tag from that book (`204`); the tag is deleted when no book has it any more. |

### Explore (`features/explore/explore-routes.ts`)

| Method | Path | Description |
|---|---|---|
| GET | `/explore` | The Explore lists (F-EXP-04): `mostReadThisWeek` (top 12 books by counted minutes of sessions that ended in the last 7 days, `{ book, minutes }`) and `trending` (top 12 books by readers who added them to their library in the last 30 days, `{ book, readers }`; equal counts go to the newest `publishedYear`, books with no year after, then title). Empty lists when there is no activity. `suggestions` holds up to 12 random catalogue books (`BookDto`) while `trending` is empty, so the Trending tab has something to show; it is `[]` once a book trends. |
| GET | `/explore/for-you` | The reader's For you row (F-EXP-06): `{ source, items }`. With `source: "personal"`, up to 12 catalogue books not in the reader's library, ranked by TF-IDF cosine similarity between the book's genres, themes and authors and those of the books the reader liked (`{ book, score, reasons }`, `score` in (0, 1], up to 2 `reasons` `{ kind: "genre" \| "theme" \| "author", label }`). With fewer than 3 liked books, or no match, `source: "fallback"` and the trending books the reader does not have (random books while nothing trends), with `score: 0` and no reasons. |

### Reading sessions (`features/reading/session/reading-session-routes.ts`, ADR-0005)

| Method | Path | Description |
|---|---|---|
| POST | `/reading-sessions` | Starts a server-timed reading session for a book (`bookId`). The session stores `startPage`, the reader's current page in the library (0 when the book is new). |
| PATCH | `/reading-sessions/:id/finish` | Finishes the session and stores its duration from the server clock. Optional body `{ endPage }`, the page the reader stopped on: `pagesRead = endPage − startPage` and the library page moves to it. Missing or equal to the start page saves 0 pages; below the start page, above the book's page count or not an integer returns `400`. |
| DELETE | `/reading-sessions/:id` | Cancels a running session without counting it. |
| GET | `/me/reading-sessions/active` | Returns the reader's running session with elapsed seconds, or `204` if none (resume on reload). |
| GET | `/me/reading-stats` | Returns the authenticated reader's `totalMinutes`, `sessionsCount` and `readingSpeed` (see below). |

#### Personal reading speed (#242, F-READ-02)

`GET /me/reading-stats` computes the signed-in reader's personal speed from persisted completed sessions. A session is eligible when both `pagesRead` and `countedMinutes` are positive. Speed is total eligible pages divided by total eligible counted minutes. Active, cancelled and page-less sessions and sessions with zero counted minutes are excluded from the speed, while the existing totals continue to count all completed sessions.

The `readingSpeed` object includes four fields.

- `pagesPerMinute` holds the full-precision weighted ratio, or `null` until there are five eligible sessions.
- `displayPagesPerMinute` holds the ratio rounded to two decimal places, or `null` while the speed is unavailable.
- `eligibleSessions` counts eligible completed sessions.
- `additionalSessionsRequired` reports how many more eligible sessions are required, from 5 down to 0.

For five sessions with 120 eligible pages in 150 counted minutes, both speed values are `0.8`, `eligibleSessions` is 5, and `additionalSessionsRequired` is 0. The calculation reads the current history on each request, so a newly saved session is included immediately. Personal speed is available through the authenticated reader's endpoint only.

The owner's `/profile` displays Reading speed beneath Reading time using `displayPagesPerMinute`, such as `0.8 pages/minute`. While the ratio is unavailable, the profile uses `additionalSessionsRequired` in the hint, for example “Log 2 more reading sessions with pages to unlock your reading speed.” One remaining session uses singular wording. The existing profile skeleton covers loading, and a failed request shows an unavailable speed message. Each visit to the profile makes a fresh statistics request, including the return from a completed reading session. Other reader profiles display their permitted reading time without personal speed.

### Reading recaps (`features/statistics/recap/recap-routes.ts`, #239, #245, F-RET-01)

A recap is computed on each request from the reader's sessions, finished books and reviews; nothing is stored. A month (or year) is ready once it is over in the reader's `timezone`. A day counts as a reading day when the sessions that ended on it add up to 5+ counted minutes, the streak's rule. Badges come from the `EarnedBadges` port, empty until #219.

| Method | Path | Description |
|---|---|---|
| GET | `/me/recaps` | The months and years that are ready, newest first: `200 { monthly: [{ period, kind, booksFinished, countedMinutes, freshStart }], yearly: [...] }`. Each list starts at the sign-up month or year (or an earlier one with activity) and ends at the last one that is over. |
| GET | `/me/recaps/:period` | One month (`YYYY-MM`) or year (`YYYY`), with `kind` `month` or `year`: `period`, `kind`, `firstDay`, `lastDay`, `freshStart`, `booksFinished` (`[{ id, title, authors, coverUrl, finishedOn, rating }]`, oldest first), `pagesRead`, `countedMinutes`, `readingDays`, `readingDates`, `longestStreak`, `longestSessionMinutes`, `averageRating` (one decimal or `null`), `topRatedBook`, `challengesJoined` (finished challenges the reader took part in that ended in the period), `challengesWon` (those of them with the reader on top, ties included, top score above 0) and `badges`. A month or year that is not over is `404`; a malformed period is `400`. |

### Reading goals (`features/reading/goal/reading-goal-routes.ts`, #263, F-READ-05)

The signed-in reader's private yearly goals: at most one in `books` and one in `minutes` per year, so at most two a year. A goal is `{ id, year, metric, target, progress, createdAt, updatedAt }`. It stores only the `target` (a whole number from 1 to 1,000,000); `progress` is worked out on every read, so no other module has to update it: for `books`, the books marked finished with a `finished_on` day in that year; for `minutes`, the counted minutes of the sessions that ended in that year (UTC years). A goal of another reader answers `404`, and a malformed id `400`.

| Method | Path | Description |
|---|---|---|
| GET | `/profile/goals?year=` | Lists the reader's goals, newest year first and `books` before `minutes`; `year` keeps only that year (a non-year is `400`). |
| POST | `/profile/goals` | Creates a goal (`metric` `books` or `minutes`, `target`) and returns it (`201`). The year defaults to the current UTC year. A second goal with the same year and metric answers `409 GOAL_EXISTS`. |
| GET | `/profile/goals/:goalId` | Returns one of the reader's goals. |
| PUT | `/profile/goals/:goalId` | Changes the goal's `target` (and/or `metric`, `year`) at any time, also once it is reached; at least one field, else `400`. Moving it onto a year and metric that already has a goal answers `409 GOAL_EXISTS`. |
| DELETE | `/profile/goals/:goalId` | Deletes the goal (`204`). |

### Profile picture (`features/user/profile-photo-routes.ts`, #251, F-PROF-01)

The reader's own picture, in the public `avatars` bucket (migration `0025`), following the [image upload](#image-uploads-217) flow. `GET /me`, `GET /users/:username`, `GET /users`, `GET /me/friends` and the challenge and book club standings carry `photoUrl`, `null` to show the initials.

| Method | Path | Description |
|---|---|---|
| POST | `/me/photo/uploads` | A signed upload ticket (`contentType`, `size`): `201 { bucket: 'avatars', path, token }`. Anything but a JPG, PNG or WebP up to 5 MB is `400`. |
| PUT | `/me/photo` | Sets the uploaded image (`path`, must be in `users/<own id>/`) as the picture: `200 { photoUrl }`. |
| DELETE | `/me/photo` | Removes the picture, back to the initials (`204`). |

### Friends (`features/social/friend/friend-routes.ts`)

| Method | Path | Description |
|---|---|---|
| GET | `/me/friends` | Lists the reader's friends (`userId`, `displayName`, `username`, `photoUrl`). |
| GET | `/me/friends/reading-now` | Lists the reader's friends with a reading session running now (not stopped), most recent start first: `userId`, `displayName`, `username`, `photoUrl`, `book` (`id`, `title`, `coverUrl`), `startedAt`. Only accepted friends are included; an empty list when nobody is reading (#253, F-SOC-04). |
| POST | `/friend-requests` | Sends a friend request from the reader to `targetUserId` (`201`, or `200` if one already exists). |
| GET | `/me/friend-requests` | Lists the reader's incoming pending friend requests. |
| POST | `/friend-requests/:id/accept` | The addressee accepts a pending request. |
| POST | `/friend-requests/:id/decline` | The addressee declines a pending request (`204`). |
| DELETE | `/friends/:userId` | Removes the friendship between the reader and that user (`204`). |

### Friends' activity (`features/social/activity/activity-routes.ts`, #254, F-SOC-03)

The home page's "From your circle" feed includes events from accepted friends. A friend passes `CanViewProfile` even with a private profile. The feed covers public books and supports `review-added` (when the review was written, with `rating`) and `book-finished` (when the finished status was last saved).

| Method | Path | Description |
|---|---|---|
| GET | `/me/activity` | Friends' events, newest first: `200 { events: [{ id, kind, occurredAt, actor: { id, username, displayName, photoUrl }, book: { id, title, coverUrl }, rating }], nextCursor }`. Optional `limit` (1 to 50, default 10) and `cursor` (the previous page's `nextCursor`, keyset pagination); `nextCursor` is `null` on the last page. A malformed cursor or limit is `400`. |

### In-app notifications (#200, F-NOT-01)

The inbox belongs to the signed-in reader. New friend requests, group invitations, and newly saved user messages can create entries. Each recipient gets at most one entry per event. The inbox carries the sender and group labels but omits chat text and attachments.

| Method | Path | Description |
|---|---|---|
| GET | `/me/notifications` | Returns `{ items, nextCursor }` with up to 30 entries, newest first. Each entry has `id`, `kind` (`friend-request`, `group-invite`, or `chat-message`), `sourceId`, nullable `actorName`, `groupId`, `groupName`, ISO `createdAt`, and nullable ISO `readAt`. Pass `?before=<nextCursor>` for older entries. An unknown or another reader's cursor returns `404`. |
| GET | `/me/notifications/unread-count` | Returns `{ count }` for the reader's entries where `readAt` is null. |
| PATCH | `/me/notifications/:id/read` | Marks an entry read and returns `{ readAt }`. Repeated calls return the original read timestamp. An unknown or another reader's notification returns `404`. |

The bell refreshes every 10 seconds in the foreground and on window focus. Opening an entry marks it read before navigating. Friend requests open `/home?friendRequest=<sourceId>`. Invitations open `/groups?invite=<sourceId>`, including for invite-only groups, and reuse the pending invite actions. Chat entries open `/groups/<groupId>#conversation-title`.

### Challenge groups (`features/groups/challenge/challenge-group-routes.ts`)

| Method | Path | Description |
|---|---|---|
| POST | `/groups/challenges` | Creates a reading challenge (name, description, start date, duration, win metric, goal, `privacy`) with the reader as admin. `privacy` is `public` or `invite-only` and defaults to `invite-only`. |
| GET | `/groups/challenges/:id` | Returns a challenge with its status, `privacy` and current standings. Members and, for a public group, any signed-in reader; everyone else gets `404`. Each visible book includes `bookId`, `title`, `minutes` in the challenge metric, and nullable `coverUrl`. Catalogue books return their stored cover. An approved reader-added book returns `null` for its cover and counts only for the requesting member's reading after approval. Pending and rejected books are omitted from the standings. |
| GET | `/me/groups` | Lists the challenges the reader is a member of. |

### Book requests in challenges (`features/groups/book-requests/group-book-routes.ts`, #178)

A member asks the admin to let one of their reader-added books count for them in a challenge. Book clubs only use catalogue books: picking the reader's own added book answers `409`, another reader's `404`.

| Method | Path | Description |
|---|---|---|
| GET | `/groups/:id/book-requests/options` | The member's reader-added books they may still ask for: on their shelf, not finished, never asked for in this group (`bookId`, `title`, `authors`, `description`). Members only (`403`). |
| GET | `/groups/:id/book-requests/mine` | The member's own requests in the group, newest first, with their `status` (`requested`, `approved`, `rejected`). Members only (`403`). |
| POST | `/groups/:id/book-requests` | Asks for a book (`bookId`) to count (`201`, `{ bookId, status }`). The admin's own request is approved at once. A book that is not in the options answers `409`; a book club answers `409`. |
| GET | `/groups/:id/book-requests` | The requests waiting for an answer, oldest first, with only `title`, `authors` and `description`. Admin only (`403`). |
| POST | `/groups/:id/book-requests/:bookId/approve` | Approves a request (`200`); reading in the book counts from now on. Admin only (`403`); answered once (`409`); unknown request `404`. |
| POST | `/groups/:id/book-requests/:bookId/reject` | Rejects a request (`200`); the book cannot be asked for again in that group. Same rules as approve. |

A member's requests are deleted when they leave the group, so they can ask again after being invited back.

### Book clubs and polls (`features/groups/book-club/book-club-routes.ts`)

| Method | Path | Description |
|---|---|---|
| POST | `/groups/book-clubs` | Creates a book club with its first round book, deadline and `privacy` (`public` or `invite-only`, default `invite-only`). |
| GET | `/groups/book-clubs/:id` | Returns the club with its `privacy`, rounds, books, member progress standings and the open poll. Members and, for a public group, any signed-in reader; everyone else gets `404`. |
| GET | `/me/book-clubs` | Lists the book clubs the reader is a member of. |
| POST | `/groups/book-clubs/:id/rounds` | Starts the next round with a new book and deadline (admin). |
| POST | `/groups/book-clubs/:id/poll` | Opens a poll to choose the next book (`closesAt`, `anonymous`). |
| POST | `/groups/book-clubs/:id/poll/proposals` | Proposes a book (`bookId`) in the open poll. |
| PUT | `/groups/book-clubs/:id/poll/vote` | Casts or changes the reader's vote for a proposal (`proposalId`). |

### Group invites (`features/groups/invite/group-invite-routes.ts`)

| Method | Path | Description |
|---|---|---|
| POST | `/groups/:id/invites` | Invites a friend (`inviteeId`) to a group (challenge or book club). |
| GET | `/groups/:id/invites` | Lists a group's pending invites, so the admin's invite list can mark them. Admin only. |
| GET | `/me/group-invites` | Lists the reader's pending group invites. |
| POST | `/group-invites/:id/accept` | Accepts an invite: joins the group, posts "X joined the group" in the chat, and a book club adds its round book to the library. |
| POST | `/group-invites/:id/decline` | Declines an invite. |

### Group membership (`features/groups/group/group-membership-routes.ts`)

| Method | Path | Description |
|---|---|---|
| POST | `/groups/:id/join` | The reader joins a public group (`204`); joining twice is a no-op. An invite-only group answers `403`, an unknown group `404`. |
| DELETE | `/groups/:id/members/me` | Leaves the group (`204`). Non-members get `404`. The admin gets `409` while other members remain and can leave once they are the last one. The reader can be invited again later. |

### Group discovery (`features/groups/group/group-discovery-routes.ts`, #241)

| Method | Path | Description |
|---|---|---|
| GET | `/groups/discover` | Lists public groups the reader is not a member of, newest first. Optional `q` (or `search`) filters by name, case-insensitive. Each item has `id`, `name`, `description`, `kind`, `coverUrl`, `memberCount`, `createdAt`, and either `challenge` (`startDate`, `endDate`, `winMetric`, `metricGoal`, `status`) or `round` (`number`, `startDate`, `deadline`); the other category is `null`. Invite-only groups and completed public challenges are left out. Join one with `POST /groups/:id/join`. |

### Group cover (`features/groups/group/group-cover-routes.ts`, #217)

Only the group admin may use these (`403` for other members, `404` for non-members). The challenge and book club responses carry `coverUrl`, `null` for the default cover.

| Method | Path | Description |
|---|---|---|
| POST | `/groups/:id/cover/uploads` | A signed upload ticket (`contentType`, `size`): `201 { bucket: 'group-covers', path, token }`. |
| PUT | `/groups/:id/cover` | Sets the uploaded image (`path`) as the cover: `200 { coverUrl }`. |
| DELETE | `/groups/:id/cover` | Back to the default cover (`204`). |

### Image uploads (#217)

The browser uploads each image straight to Supabase Storage, so the file never passes through the backend: (1) ask the feature's `…/uploads` route for a ticket, (2) `supabase.storage.from(bucket).uploadToSignedUrl(path, token, file)`, (3) send the `path` to the feature's save route. The backend builds every path, checks it is in the reader's folder and that the file exists before saving it. Images are JPG, PNG or WebP up to 5 MB (checked again by the bucket). Without `SUPABASE_SERVICE_ROLE_KEY` the upload routes answer `400`.

### Group chat, REST part (`features/groups/chat/chat-routes.ts`, ADR-0006)

REST is the source of truth for the chat: messages are sent, read, edited and deleted here. Only group members may use these routes (`403` otherwise).

| Method | Path | Description |
|---|---|---|
| POST | `/groups/:groupId/messages` | Sends a text message (`clientId`, `body`); `201` when new, `200` when a retry with the same `clientId` returns the stored one. With `imagePath` (#217) the message carries a picture and `body` may be empty. |
| POST | `/groups/:groupId/chat/uploads` | #217: a signed upload ticket for a chat picture (`contentType`, `size`): `201 { bucket: 'chat-media', path, token }`. |
| GET | `/groups/:groupId/messages?after=&before=&limit=` | Returns a page of history ordered by `seq`; `after` or `before` (not both), `limit` 1–100, default 50. |
| PATCH | `/groups/:groupId/messages/:messageId` | Replaces the text (`body`) of the author's own message; only the author may edit, never another member or an admin. `200` with the updated message. |
| DELETE | `/groups/:groupId/messages/:messageId` | Deletes a message (author or group admin); the body is no longer served. |

Message shape (REST responses and socket events):

```ts
{ id, seq, groupId, kind, authorId, clientId, body /* null once deleted */, imageUrl /* signed link valid 1 h; null without a picture or once deleted */, createdAt, editedAt /* null when never edited */, deletedAt }
```

## Group chat WebSocket (Socket.IO)

The chat uses **Socket.IO** on the same host and port as the HTTP API. The socket is **listen-only**: clients never send messages through it. They send with `POST /groups/:groupId/messages`, and the server pushes the stored result to everyone listening in that group. Server: [`chat-socket.ts`](../../apps/backend/src/features/groups/chat/chat-socket.ts). Client: [`apps/frontend/src/services/chat-socket.ts`](../../apps/frontend/src/services/chat-socket.ts).

### Connection

- URL: the API origin, with Socket.IO path `<api path>/socket.io` (default `/socket.io`).
- Handshake: the client sends `auth: { token: <Supabase access token> }`. The server verifies it and takes the user from it. A missing or invalid token fails the connection with `unauthorized`. The client passes `auth` as a callback, so each reconnect uses a fresh token.
- Expiry: the token is only checked in the handshake, so the server disconnects the socket when the token expires. The client reconnects after a second with the refreshed token.
- On connect the server puts the socket in a private room `user:<userId>`. The server uses it to remove the reader from a group's room when they leave that group.

### Client → server events

| Event | Payload | Ack | Description |
|---|---|---|---|
| `group:join` | `groupId` (string) | `{ ok: true }` or `{ ok: false, error: 'forbidden' \| 'internal' }` | Subscribes the socket to the group's room `group:<groupId>`; only members are accepted. |
| `group:leave` | `groupId` (string) | none | Unsubscribes the socket from the group's room. |

### Server → client events

| Event | Payload | Description |
|---|---|---|
| `message:new` | message (shape above) | A message was stored in the group: a member's text or a system message such as "X joined the group". |
| `message:edited` | message (shape above) | The author replaced a message's text; `editedAt` is set and every member sees the new text marked "edited". |
| `message:deleted` | `{ id, groupId, seq }` | A message in the group was deleted; the client hides its text. |

### Flow

1. The page loads the history with `GET /groups/:groupId/messages`.
2. It opens the socket and emits `group:join`. Rooms are lost when the connection drops, so the client joins again on every `connect`.
3. After each successful join, the client fetches what it missed with `GET ...?after=<last seq>`.
4. New messages, edits and deletions arrive as `message:new` / `message:edited` / `message:deleted`. The client dedupes by `id` and `clientId` (its own sends) and orders by `seq`; an edit replaces the stored item with the same `id`.

For in-app notifications, a chat is open while any authenticated tab has joined that group's room. The chat component joins when it mounts and disconnects on unmount. Leaving a group removes all of the reader's tabs from that room. An open chat in another group has no effect. The server checks room membership when saving a new user message and skips the sender and readers already in that room. System messages, edits and send retries do not create inbox entries.

## Frontend routes (Vue Router)

Defined in [`apps/frontend/src/router/index.ts`](../../apps/frontend/src/router/index.ts). A guard sends signed-out visitors to `/login` (keeping `?redirect=`), keeps a session without a profile on `/complete-profile`, and sends a signed-in reader away from both to `/home`.

| Path | Name | Access | Description |
|---|---|---|---|
| `/` | — | — | Redirects to `/home`. |
| `/login` | `login` | Public | Log in / create account with Supabase. |
| `/complete-profile` | `complete-profile` | Session without profile | Finishes sign-up by creating the `users` row (username, display name). |
| `/home` | `home` | Signed in | Home: current book, start session, week, streak, goals, groups and friends' activity. |
| `/library` | `library` | Signed in | The reader's library with status tabs, search, filters, folders and tags. |
| `/library/:bookId` | `book-detail` | Signed in | One book's details, status and current page. |
| `/session/:bookId` | `active-session` | Signed in | Reading session timer for a book. |
| `/groups` | `groups` | Signed in | Lists the reader's challenges and book clubs, plus pending invites. |
| `/groups/new` | `group-create` | Signed in | Creates a challenge or a book club. |
| `/groups/:groupId` | `group-detail` | Signed in | A challenge or book club page, with standings, chat, voting and admin. |
| `/profile` | `profile` | Signed in | The reader's bookplate, books, folders, reading stats including personal reading speed, badge catalogue and progress, reviews, and friends. The friends section links to each friend's profile, includes a remove action and points to Explore when empty. |
| `/profile/recaps` | `recaps` | Signed in | F-RET-01: a grid of months per year; each month with a recap opens its story, coloured by how much was read. A year that is over has its own recap above its months; the current one says when it arrives. |
| `/profile/recaps/:period` | `recap` | Signed in | F-RET-01: one month's (`2026-11`) or year's (`2026`) recap told as full-screen plates (time, books, pages, reading days, favourite, wins, summary), or a single "fresh start" plate. A year shows a wall of covers, its reading days per month and the book of the year. No app header; arrows, keys and taps move through it. |
| `/users/:username` | `user-profile` | Signed in | Another reader's profile, reading activity, and friendship actions. Earned badges appear when the viewer can see the profile. |
| `/admin/moderation` | `moderation` | Platform admin | #180, #181: the moderation queue of reader-added books, with approve and reject. Other readers are sent to `/home`; a "Moderation" link shows in the header for admins only. |
| `/:pathMatch(.*)*` | `not-found` | Signed in | Not-found page for unknown paths. |
