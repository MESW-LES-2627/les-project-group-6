# Count only reading done after joining a group: design

- **Story:** [#191 Count only reading done after joining a group](https://github.com/MESW-LES-2627/les-project-group-6/issues/191)
- **Requirements:** F-GRP-04 (challenge period and rules), F-GRP-03 (leaderboard), F-GRP-07 (book club progress)
- **Date:** 2026-12-01

## Goal

A challenge leaderboard and a book club round count only the reading a member did **after joining**, and only inside the period. A newcomer starts at 0 and does not bring their history. Challenges can rank by **minutes**, **pages** or **books**, and all three show a score. The `streak` metric is removed.

## Scope

In scope:

- One counting rule for every group: a per-member window that starts at the later of the join time and the period start.
- Scoring for the `pages` and `books` metrics (only `minutes` is scored today).
- Recording the pages read in a reading session when it stops.
- Removing the `streak` win metric.
- The same join rule for book club round minutes.

Out of scope:

- A per-day reading history or a challenge streak.
- Pages logged outside a session (on the book page). Only sessions count pages.
- Splitting a session's minutes at the join time.
- Backend winner logic: the winner and "challenges won" keep reading the standings.

## Decisions

| Decision | Chosen | Rejected and why |
| --- | --- | --- |
| Where the rule lives | In the shared read contracts (`ReadingActivityQuery`, `ReadingProgressQuery`), with one window per member, so challenges **and** book clubs follow it | Only in the challenge scoring: book club newcomers would still bring their history. |
| A session that started before joining and ended after | Counts **in full**, by its `ended_at` | Counting only the part after joining: needs splitting minutes in SQL and disagrees with the period start rule, where a session that ends inside the period counts in full. |
| How pages are recorded | When the session stops, from the current page on the session screen: `pages_read = endPage − start_page` | Counting every page change on the book page: needs a new history table, because only the latest page is stored. |
| End page validation | Must be greater than `start_page` and at most the book's page count. Unchanged page asks for confirmation and saves 0 pages; a lower page is an error | Accepting any page: a lower page would give negative pages. |
| Time used for books | The reader's `finished_on` date (good faith) | A new server `finished_at` timestamp: safer against backdating, but the team chose to trust the reader and avoid a migration. |
| Streak metric | Removed. Existing `streak` challenges become `minutes` | A challenge streak needs a per-day reading history that does not exist; without it a finished challenge could not freeze its value. |

## The counting rule

For a member `m` of a group with period `[startsAt, endsAt)`:

```
from(m) = max(m.joinedAt, startsAt)
to      = endsAt
```

| Metric | What counts | Table |
| --- | --- | --- |
| `minutes` | `counted_minutes` of sessions with `ended_at` in `[from(m), to)` | `reading_sessions` |
| `pages` | `pages_read` of the same sessions | `reading_sessions` |
| `books` | books with `status = 'finished'` and `finished_on` between `max(day(m.joinedAt), startDate)` and `endDate`, inclusive, as UTC calendar days | `reading_status` |

A book finished on the day the member joined counts. Leaving deletes the membership row; re-joining writes a new `joined_at`, so reading between leaving and re-joining does not count.

## Backend

### `memberWindow` helper

`features/group/member-window.ts`:

```ts
export interface MemberWindow { userId: string; from: Date }
export function memberWindows(members: Membership[], startsAt: Date): MemberWindow[]
```

It returns `from = max(joinedAt, startsAt)` for each member. Challenges and book clubs both call it, so the rule is written once.

### `ReadingActivityQuery` (`features/reading-session/reading-activity-query.ts`)

- `countedMinutes` changes from `{ userIds, from, to, bookId? }` to `{ windows: MemberWindow[], to: Date, bookId?: string }`.
- New `pagesRead({ windows, to, bookId? })` with the same shape, summing `pages_read`.
- SQL: join the sessions to a `VALUES (user_id, from)` list (or `unnest` of two arrays) and filter `ended_at >= w.from AND ended_at < to AND ended_at IS NOT NULL`, grouped by `(user_id, book_id)`.
- The in-memory fake in `tests/helpers/in-memory-repositories.ts` follows the same rule.

### `ReadingProgressQuery` (`features/reading-status/reading-progress-query.ts`)

- New `booksFinished({ windows, endDate })` returns `{ userId, bookId }[]` for finished books whose `finished_on` is between the member's start day and `endDate`.

### Challenge scoring (`features/challenge-group/standings-query.ts`)

- Next to `CountedMinutesScore`, add `PagesReadScore` and `BooksFinishedScore`. Each takes the member windows and returns the per-book breakdown the standings already use (for books: one entry per finished book, score 1).
- `strategies` maps `minutes`, `pages` and `books`. Every challenge now has a score.

### Book clubs (`features/book-club/club-progress-query.ts`)

- `standings` builds windows with `memberWindows(members, round.period.startsAt)` and passes them to `countedMinutes`. Finish percentages are unchanged.

### Pages on sessions

- **Migration** (next free number, currently `0016`): `ALTER TABLE reading_sessions ADD COLUMN start_page integer`. Existing rows stay `NULL` and count 0 pages. Update `schema.ts` and `schema.sql`.
- **Start:** `ReadingSessionService.start` stores `start_page` from the reader's current page in the library (0 when the book is new to the library).
- **Finish:** `PATCH /reading-sessions/:id/finish` accepts an optional `{ endPage }`.
  - Missing, or equal to `start_page`: `pages_read = 0`.
  - Below `start_page`, above the book's page count, or not an integer: `400 ValidationError`.
  - Otherwise `pages_read = endPage − start_page`, and the reader's library entry moves to `currentPage = endPage`.
- `ReadingSession.finish(by, now, endPage?)` holds the validation, so the rule lives in the entity.

### Remove `streak`

- `WIN_METRICS` becomes `['minutes', 'pages', 'books']`.
- The same migration runs `UPDATE challenges SET win_metric = 'minutes' WHERE win_metric = 'streak'`.
- Creating a challenge with `streak` returns `400`.

## Frontend

- **Session screen** (`views/ActiveSessionView.vue`): **Stop** sends `endPage` (the current page field) to `finishReadingSession(id, endPage)`.
  - Page unchanged: `window.confirm('Finish without updating your page? This session will count 0 pages.')`. Cancel keeps the session running.
  - Page lower than the start page: an inline error under the page field and no request.
- **Create challenge** (`views/CreateGroupView.vue`): the metric options are Minutes, Pages and Books; Streak is removed.
- **Leaderboard:** no change. Pages and books scores show through the existing standings mapping with their unit ("pages", "books").

## Tests

- **Integration** (`tests/integration/reading-activity-query.test.ts`, real Postgres):
  - Acceptance scenarios: 300 minutes before joining count 0; a 20-minute session after joining counts 20; a 30-minute session after joining but before the start does not count while a 20-minute one during the challenge does.
  - A session that started before joining and ended after counts in full.
  - `pagesRead` with the same windows.
- **Integration** (`reading-progress-query.test.ts`): `booksFinished` counts a book finished on the join day and ignores one finished the day before.
- **Integration** (book club): a newcomer's minutes from before joining are excluded from the round standings.
- **Integration** (reading session API): finish with `endPage` saves `pages_read` and moves the current page; lower page, page above the book's count and non-integer return `400`; missing `endPage` saves 0.
- **Unit:** `memberWindows`, `ReadingSession.finish` validation, `PagesReadScore`, `BooksFinishedScore`, `WIN_METRICS` without streak.
- **Frontend:** `ActiveSessionView` confirmation on unchanged page, error on lower page, `endPage` sent; `CreateGroupView` without Streak; the API client sends `endPage`.
- Test files start with `// @req F-GRP-04` (plus F-GRP-03 / F-GRP-07 where they apply).

## Docs

- `docs/requirements/requirements.md`, F-GRP-04: add "Only reading done after the member joined counts" and list the metrics minutes, pages and books.
- `docs/architecture/api_routes.md`: `endPage` on the finish route.
