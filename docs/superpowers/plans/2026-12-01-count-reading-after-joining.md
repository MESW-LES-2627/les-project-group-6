# Count Only Reading Done After Joining Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A challenge leaderboard and a book club round count only the reading a member did after joining and inside the period; challenges score minutes, pages and books; the `streak` metric is removed (spec: [2026-12-01-count-reading-after-joining-design.md](../specs/2026-12-01-count-reading-after-joining-design.md), issue #191).

**Architecture:** A `memberWindows` helper in the group shared kernel turns members into `{ userId, from = max(joinedAt, startsAt) }`. The published read contracts (`ReadingActivityQuery`, `ReadingProgressQuery`) take one window per reader, so challenge scoring and book club progress both follow the rule without repeating it. `standings-query.ts` gets one strategy class per win metric, sharing the title lookup and grouping through a Template Method base class. Pages come from the reading session: it stores `start_page` at start and `pages_read = endPage − start_page` at stop, with the rule held by the `ReadingSession` entity.

**Tech Stack:** Express 5, Drizzle ORM + drizzle-kit migrations, PostgreSQL, `node:test` with `tsx`; Vue 3, Vitest, Vue Test Utils.

---

## Notes for the engineer

- Use Node 24 (`export PATH=$HOME/.nvm/versions/node/v24.22.0/bin:$PATH`).
- `apps/backend/.env` points at a **remote** database. Every backend test or db command sets both variables to the local test database:

  ```bash
  export LOCAL_DB=postgresql://postgres:password123@localhost:5432/bookmarked_test_191
  DATABASE_URL=$LOCAL_DB DATABASE_URL_TEST=$LOCAL_DB pnpm -s test
  ```

  To run one file: `DATABASE_URL=$LOCAL_DB DATABASE_URL_TEST=$LOCAL_DB pnpm -s exec tsx --test tests/unit/reading-session.test.ts`.
- Run backend commands from `apps/backend`, frontend commands from `apps/frontend`.
- Every test file starts with `// @req <IDs>` (F-GRP-04, plus F-GRP-03 / F-GRP-07 / F-READ-01 where they apply).
- Commits: conventional, lowercase, imperative, at most 72 characters, no AI trailer.

## File map

| File | Responsibility |
| --- | --- |
| `apps/backend/src/features/group/member-window.ts` | `memberWindows(members, startsAt)`: when each member's reading starts to count |
| `apps/backend/src/features/reading-session/reading-activity-query.ts` | `countedMinutes` and new `pagesRead`, per reader window |
| `apps/backend/src/features/reading-status/reading-progress-query.ts` | New `booksFinished`, per reader window |
| `apps/backend/src/features/reading-session/reading-session.ts` | `startPage`, `pagesRead`, end page rule in `finish` |
| `apps/backend/src/features/reading-session/reading-session-repository.ts` | Maps `start_page` and `pages_read` |
| `apps/backend/src/features/reading-session/reading-session-service.ts` | Start page from the library; end page parsed against the book; library page moves |
| `apps/backend/src/features/reading-status/reading-status-service.ts` | `currentPageOf`, `recordPageReached` |
| `apps/backend/src/features/reading-session/reading-session-routes.ts`, `-dto.ts` | `endPage` in, `startPage`/`pagesRead` out |
| `apps/backend/src/features/challenge-group/challenge-group.ts` | `WIN_METRICS` without `streak` |
| `apps/backend/src/features/challenge-group/standings-query.ts` | `PerBookScore` base, `CountedMinutesScore`, `PagesReadScore`, `BooksFinishedScore` |
| `apps/backend/src/features/book-club/club-progress-query.ts` | Round minutes per member window |
| `apps/backend/src/database/schema.ts`, `schema.sql`, `migrations/0016_*.sql` | `start_page` column; streak challenges become minutes |
| `apps/frontend/src/services/api.ts` | `finishReadingSession(id, endPage)`, metric units, no streak |
| `apps/frontend/src/views/ActiveSessionView.vue` | Sends `endPage`; confirmation when unchanged; error when lower |
| `apps/frontend/src/views/CreateGroupView.vue`, `types/groups.ts` | Metrics minutes, pages, books |

---

### Task 1: `memberWindows` helper

**Files:**
- Create: `apps/backend/src/features/group/member-window.ts`
- Create: `apps/backend/tests/unit/member-window.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// @req F-GRP-04
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { memberWindows } from '../../src/features/group/member-window.js';
import { UserId } from '../../src/features/user/user.js';

const ANA = UserId.generate();
const BEN = UserId.generate();
const START = new Date('2026-11-05T00:00:00Z');

describe('memberWindows', () => {
  test('a member counts from the later of joining and the period start', () => {
    const windows = memberWindows(
      [
        { userId: ANA, role: 'admin', joinedAt: new Date('2026-11-01T09:00:00Z') },
        { userId: BEN, role: 'member', joinedAt: new Date('2026-11-07T18:30:00Z') },
      ],
      START,
    );
    assert.deepEqual(windows, [
      { userId: ANA.value, from: START },
      { userId: BEN.value, from: new Date('2026-11-07T18:30:00Z') },
    ]);
  });

  test('no members, no windows', () => {
    assert.deepEqual(memberWindows([], START), []);
  });
});
```

- [ ] **Step 2: Run it and see it fail** (module not found).
- [ ] **Step 3: Implement**

```ts
import type { Membership } from './group.js';

/** When one member's reading starts to count for a group. */
export interface MemberWindow {
  userId: string;
  /** Inclusive: the later of the join time and the period start. */
  from: Date;
}

/** F-GRP-04: only reading done after joining, and inside the period, counts. */
export function memberWindows(members: readonly Membership[], startsAt: Date): MemberWindow[] {
  return members.map((m) => ({
    userId: m.userId.value,
    from: m.joinedAt > startsAt ? m.joinedAt : startsAt,
  }));
}
```

- [ ] **Step 4: Run it and see it pass.** Commit `feat: add member windows for counting reading after joining`.

---

### Task 2: `countedMinutes` per reader window, and `pagesRead`

**Files:**
- Modify: `apps/backend/src/features/reading-session/reading-activity-query.ts`
- Modify: `apps/backend/tests/integration/reading-activity-query.test.ts`
- Modify: `apps/backend/tests/unit/explore-service.test.ts` (fake gets `pagesRead`)

- [ ] **Step 1: Write the failing tests.** Change the existing calls to the new shape (`{ windows: [{ userId: ANA, from: FROM }], to: TO }`), let the `session` helper also write `pages_read`, and add:

```ts
test('each reader counts from their own start: minutes before joining count 0', async () => {
  const anaJoined = new Date('2026-11-03T12:00:00Z');
  await session(ANA, dune, '2026-11-02T10:00:00Z', 300); // before Ana joined
  await session(ANA, dune, '2026-11-04T10:00:00Z', 20);
  await session(BEN, dune, '2026-11-02T10:00:00Z', 15); // Ben was already a member

  const read = await activity.countedMinutes({
    windows: [
      { userId: ANA, from: anaJoined },
      { userId: BEN, from: FROM },
    ],
    to: TO,
  });

  assert.deepEqual(sorted(read), sorted([
    { userId: ANA, bookId: dune.id.value, minutes: 20 },
    { userId: BEN, bookId: dune.id.value, minutes: 15 },
  ]));
});

test('a session that started before joining and ended after counts in full', async () => {
  await session(ANA, dune, '2026-11-03T13:00:00Z', 90, 0, '2026-11-03T11:30:00Z');
  const read = await activity.countedMinutes({
    windows: [{ userId: ANA, from: new Date('2026-11-03T12:00:00Z') }],
    to: TO,
  });
  assert.deepEqual(read, [{ userId: ANA, bookId: dune.id.value, minutes: 90 }]);
});

test('pagesRead sums pages of the same sessions and leaves out books with 0 pages', async () => {
  await session(ANA, dune, '2026-11-02T10:00:00Z', 30, 40);
  await session(ANA, dune, '2026-11-03T10:00:00Z', 30, 12);
  await session(ANA, emma, '2026-11-03T11:00:00Z', 10, 0);
  await session(ANA, emma, '2026-10-31T10:00:00Z', 10, 99); // before the window
  await session(BEN, emma, '2026-11-04T10:00:00Z', 10, 7);

  const read = await activity.pagesRead({ windows: everyone([ANA, BEN]), to: TO });
  assert.deepEqual(sorted(read), sorted([
    { userId: ANA, bookId: dune.id.value, pages: 52 },
    { userId: BEN, bookId: emma.id.value, pages: 7 },
  ]));
  assert.deepEqual(await activity.pagesRead({ windows: [], to: TO }), []);
});
```

- [ ] **Step 2: Run and see them fail** (`windows` unknown, `pagesRead` missing).
- [ ] **Step 3: Implement.** `ActivityWindow` becomes `{ windows: readonly ReaderWindow[]; to: Date; bookId?: string }` with `ReaderWindow = { userId; from }`. A private `endedInWindows(window)` builds `or(...windows.map(w => and(eq(user_id, w.userId), gte(ended_at, w.from))))` plus `ended_at IS NOT NULL`, `ended_at < to` and the optional book. `countedMinutes` sums `counted_minutes`; `pagesRead` sums `pages_read` with `having sum > 0`. Both return `[]` for no windows.
- [ ] **Step 4: Run and see them pass.** Commit `feat: count session minutes and pages per member window`.

---

### Task 3: `booksFinished` per reader window

**Files:**
- Modify: `apps/backend/src/features/reading-status/reading-progress-query.ts`
- Modify: `apps/backend/tests/integration/reading-progress-query.test.ts`
- Modify: `apps/backend/tests/unit/explore-service.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
test('booksFinished counts a book finished on the join day and ignores the day before', async () => {
  await finished(ANA, dune, '2026-11-03'); // the day Ana joined
  await finished(ANA, emma, '2026-11-02'); // the day before
  await finished(BEN, emma, '2026-11-07'); // last day of the period
  await finished(CAL, dune, '2026-11-08'); // after the period
  await pool.query(`INSERT INTO reading_status (user_id, book_id, status, finished_on)
                    VALUES ($1, $2, 'did-not-finish', '2026-11-04')`, [CAL, emma.id.value]);

  const books = await progress.booksFinished({
    windows: [
      { userId: ANA, from: new Date('2026-11-03T18:00:00Z') },
      { userId: BEN, from: FROM },
      { userId: CAL, from: FROM },
    ],
    endDate: '2026-11-07',
  });

  assert.deepEqual(sorted(books), sorted([
    { userId: ANA, bookId: dune.id.value },
    { userId: BEN, bookId: emma.id.value },
  ]));
});
```

- [ ] **Step 2: Run and see it fail.**
- [ ] **Step 3: Implement** `booksFinished({ windows, endDate })`: `status = 'finished'`, `finished_on <= endDate` and, per window, `user_id = w.userId AND finished_on >= isoDay(w.from)` (UTC calendar days).
- [ ] **Step 4: Run and see it pass.** Commit `feat: list books finished per member window`.

---

### Task 4: Pages on the `ReadingSession` entity

**Files:**
- Modify: `apps/backend/src/features/reading-session/reading-session.ts`
- Modify: `apps/backend/tests/unit/reading-session.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
describe('pages read', () => {
  const reader = UserId.generate();

  test('a new session remembers the page it started on', () => {
    assert.equal(ReadingSession.start(reader, BookId.generate(), START, 40).startPage, 40);
  });
  test('pages read is the end page minus the start page', () => {
    const s = ReadingSession.start(reader, BookId.generate(), START, 40);
    s.finish(reader, after(60), PageProgress.of(70));
    assert.equal(s.pagesRead, 30);
  });
  test('no end page or the same page counts 0 pages', ...);
  test('an end page below the start page is rejected and the session keeps running', () => {
    const s = ReadingSession.start(reader, BookId.generate(), START, 40);
    assert.throws(() => s.finish(reader, after(60), PageProgress.of(39)), EndPageBeforeStartError);
    assert.equal(s.isActive, true);
  });
  test('a session from before pages were recorded counts 0 pages', ...); // startPage null
});
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** State gets `startPage: number | null` and `pagesRead: number`. `start(userId, bookId, now, startPage = 0)`. `finish(by, now, endPage?: PageProgress)` checks owner and active, then `EndPageBeforeStartError` (an `InvalidValueError`, so 400) when `endPage.page < startPage`, then sets `pagesRead = endPage.page − startPage` (0 when no end page or no start page). The page count bound and the integer check stay in `Book.progressAt`/`PageProgress`.
- [ ] **Step 4: Run and see them pass.** Commit `feat: record pages read when a reading session finishes`.

---

### Task 5: Migration and repository mapping

**Files:**
- Modify: `apps/backend/src/database/schema.ts`, `apps/backend/src/database/schema.sql`
- Create: `apps/backend/src/database/migrations/0016_reading_session_start_page.sql` (+ `meta/0016_snapshot.json`, `meta/_journal.json`)
- Modify: `apps/backend/src/features/reading-session/reading-session-repository.ts`
- Modify: `apps/backend/tests/integration/reading-session-repository.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
test('saves and loads the start page and the pages read', async () => {
  const session = ReadingSession.start(USER_ID, dune.id, new Date('2026-11-01T10:00:00Z'), 40);
  await sessions.save(session);
  assert.equal((await sessions.findById(session.id))?.startPage, 40);

  session.finish(USER_ID, new Date('2026-11-01T10:30:00Z'), PageProgress.of(75));
  await sessions.save(session);
  const loaded = await sessions.findById(session.id);
  assert.equal(loaded?.pagesRead, 35);
  assert.equal(loaded?.startPage, 40);
});
```

- [ ] **Step 2: Run and see it fail** (column does not exist).
- [ ] **Step 3: Add the column and generate the migration**

```ts
// schema.ts, readingSessions
startPage: integer('start_page'),
```

```bash
DATABASE_URL=$LOCAL_DB pnpm -s exec drizzle-kit generate --name reading_session_start_page
```

Append the data change to the generated SQL:

```sql
--> statement-breakpoint
-- #191: the streak win metric is removed; existing streak challenges rank by minutes.
UPDATE "challenges" SET "win_metric" = 'minutes' WHERE "win_metric" = 'streak';
```

Add `start_page INTEGER` to `schema.sql`. Apply locally: `DATABASE_URL=$LOCAL_DB pnpm -s db:migrate`.

- [ ] **Step 4: Map the columns** in `toDomain`/`toRow` and in the upsert `set` (`pagesRead`). Run and see the test pass. Commit `db: add start page to reading sessions and drop streak challenges`.

---

### Task 6: Service, route and DTO

**Files:**
- Modify: `apps/backend/src/features/reading-status/reading-status-service.ts`
- Modify: `apps/backend/src/features/reading-session/reading-session-service.ts`, `-routes.ts`, `-dto.ts`
- Modify: `apps/backend/tests/unit/reading-session-service.test.ts`
- Create: `apps/backend/tests/integration/reading-session-api.test.ts`

- [ ] **Step 1: Write the failing unit tests** (real `ReadingStatusService` over `InMemoryReadingStatusRepository`):

```ts
describe('pages read (F-GRP-04)', () => {
  test('the session starts on the page the reader is on in the library', ...); // entry at 40 -> startPage 40
  test('a book new to the library starts on page 0', ...);
  test('finishing with an end page saves the pages and moves the library page', ...); // 40 -> 70: pagesRead 30, page 70
  test('finishing without an end page counts 0 pages and leaves the library alone', ...);
  test('an end page below the start, above the book or not a whole number is rejected', async () => {
    for (const endPage of [39, 689, 12.5, 'x']) {
      await assert.rejects(service.finish({ id, userId, endPage }), InvalidValueError);
    }
    assert.ok(await service.active(USER_ID)); // still running
  });
});
```

- [ ] **Step 2: Write the failing API test** `tests/integration/reading-session-api.test.ts` (`// @req F-GRP-04 F-READ-01`): `PATCH /reading-sessions/:id/finish` with `{ endPage: 50 }` after starting on page 10 returns `pagesRead: 40`, `startPage: 10`, and `GET /me/library` shows page 50; `{ endPage: 5 }`, `{ endPage: 9999 }` and `{ endPage: 12.5 }` return 400; no body returns `pagesRead: 0`.
- [ ] **Step 3: Run and see them fail.**
- [ ] **Step 4: Implement.**
  - `ReadingStatusService.currentPageOf(userId, bookId)` returns the entry's page or 0; `recordPageReached(userId, bookId, progress)` updates the page when the entry tracks progress.
  - `ReadingSessionService.start` reads `currentPageOf` inside the reader lock and passes it to `ReadingSession.start`.
  - `FinishReadingSessionCommand` gets `endPage?: unknown`; `finish` parses it with `book.progressAt(endPage)` (missing or `null` means no end page), calls `session.finish(by, now, endPage)`, saves, then `recordPageReached` when an end page was given.
  - Route passes `endPage: req.body?.endPage`; DTO adds `startPage` and `pagesRead`.
- [ ] **Step 5: Run and see them pass.** Commit `feat: accept the end page when a reading session finishes`.

---

### Task 7: Remove the `streak` win metric

**Files:**
- Modify: `apps/backend/src/features/challenge-group/challenge-group.ts`
- Modify: `apps/backend/src/database/seed/seed-data.ts` (type)
- Modify: `apps/backend/tests/unit/challenge-group.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
test('the win metrics are minutes, pages and books; streak is rejected', () => {
  assert.deepEqual([...WIN_METRICS], ['minutes', 'pages', 'books']);
  assert.throws(() => WinMetric.of('streak'), InvalidWinMetricError);
});
```

- [ ] **Step 2: Run, see it fail; set `WIN_METRICS = ['minutes', 'pages', 'books']`; run, see it pass.** Commit `feat: remove the streak win metric`.

---

### Task 8: Score strategies follow the member windows

**Files:**
- Modify: `apps/backend/src/features/challenge-group/standings-query.ts`
- Create: `apps/backend/tests/integration/standings-query.test.ts`
- Modify: `apps/backend/tests/integration/reading-activity-query.test.ts` (existing strategy test, new `byBook(group)` signature)

- [ ] **Step 1: Write the failing integration tests** (`// @req F-GRP-04 F-GRP-03`). The challenge is rebuilt with `ChallengeGroup.reconstitute` so each member has a chosen `joinedAt`:

```ts
test('minutes: a newcomer starts at 0 and only reading after joining and the start counts', async () => {
  // Challenge 5-11 Nov. Ana joined 3 Nov; Ben joined 6 Nov 12:00.
  await session(ANA, dune, '2026-11-04T10:00:00Z', 30); // after joining, before the start
  await session(ANA, dune, '2026-11-06T10:00:00Z', 20);
  await session(BEN, dune, '2026-11-06T08:00:00Z', 300); // before Ben joined
  await session(BEN, emma, '2026-11-07T10:00:00Z', 20);
  const standings = await new StandingsQuery(db).forGroup(challenge('minutes'));
  assert.deepEqual(standings.map((s) => [s.username, s.score]), [['ana', 20], ['ben', 20]]);
});

test('pages: scores the pages of sessions after joining, per book', ...);
test('books: one point per book finished from the join day to the end date', ...);
```

- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement** a `PerBookScore` abstract base (Template Method): `byBook(group)` builds `memberWindows(group.members, period.startsAt)`, calls the abstract `read(windows, group)` for `{ userId, bookId, value }` rows, looks up titles and groups per member, highest first. `CountedMinutesScore` reads `countedMinutes`, `PagesReadScore` reads `pagesRead`, `BooksFinishedScore` reads `booksFinished` (value 1 each). `StandingsQuery` maps all three metrics; `ScoreStrategy.byBook` takes only the group.
- [ ] **Step 4: Run and see them pass.** Commit `feat: score challenge pages and books after members joined`.

---

### Task 9: Book club rounds follow the member windows

**Files:**
- Modify: `apps/backend/src/features/book-club/club-progress-query.ts`
- Modify: `apps/backend/tests/integration/book-club-repository.test.ts`

- [ ] **Step 1: Write the failing test** (`@req` gains F-GRP-04): Maya joins two hours from now; her session on the round book that ended one hour from now is left out, the one three hours from now counts.
- [ ] **Step 2: Run, see it fail; pass `memberWindows(club.members, round.period.startsAt)` to `countedMinutes`; run, see it pass.** Commit `feat: count book club minutes only after members joined`.

---

### Task 10: Frontend API client

**Files:**
- Modify: `apps/frontend/src/services/api.ts`, `apps/frontend/src/types/groups.ts`
- Modify: `apps/frontend/src/services/__tests__/api.spec.ts`

- [ ] **Step 1: Write the failing tests**

```ts
it('finishReadingSession sends the end page', async () => {
  respondWith(jsonResponse({ id: 's1', pagesRead: 30 }));
  await api.finishReadingSession('s1', 120);
  expect(lastCall().method).toBe('PATCH');
  expect(JSON.parse(lastCall().body)).toEqual({ endPage: 120 });
});

it('shows pages and books scores with their unit', () => {
  const page = api.mapApiGroupToChallengeDetail(detail({ challenge: { ..., winMetric: 'pages' }, standings: [...] }), 'u1', now);
  expect(page.leaderboard[0]!.score).toBe('120 pages');
  expect(page.leaderboard[0]!.books).toEqual([{ title: 'Emma', score: '120 pages' }]);
});
```

- [ ] **Step 2: Run, see them fail; implement** `finishReadingSession(sessionId, endPage?)` (JSON body when given), `startPage`/`pagesRead` on `ApiReadingSession`, a `METRIC_UNITS` map (`min`, `page(s)`, `book(s)`) used for the scores and the per-book breakdown, and `WinMetric = 'minutes' | 'pages' | 'books'`. Run, see them pass. Commit `feat: send the end page and show pages and books scores`.

---

### Task 11: Session screen sends the end page

**Files:**
- Modify: `apps/frontend/src/views/ActiveSessionView.vue`
- Modify: `apps/frontend/src/views/__tests__/ActiveSessionView.server.spec.ts`

- [ ] **Step 1: Write the failing tests**

```ts
it('sends the current page as the end page', async () => { /* set page 60, stop -> finishReadingSession(SESSION_ID, 60) */ });
it('asks before finishing on the start page and keeps running when cancelled', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  /* stop -> confirm called with 'Finish without updating your page? This session will count 0 pages.'; no request */
});
it('shows an error under the page field and sends nothing when the page is below the start', ...);
```

Existing stop tests confirm the pop-up (`vi.spyOn(window, 'confirm').mockReturnValue(true)`) and expect `finishReadingSession(SESSION_ID, 0)`.

- [ ] **Step 2: Run, see them fail; implement** in `stopSession`: compare `currentPage` with the start page (the server `startPage`, falling back to the library page); lower sets `pageError` (shown under the page field in burgundy `#6f1d1b`) and returns; equal asks `window.confirm(...)`; otherwise, or when confirmed, calls `finishReadingSession(id, currentPage)`. Run, see them pass. Commit `feat: send the end page when the reader stops a session`.

---

### Task 12: Create challenge offers minutes, pages and books

**Files:**
- Modify: `apps/frontend/src/views/CreateGroupView.vue`
- Modify: `apps/frontend/src/views/__tests__/CreateGroupView.spec.ts`

- [ ] **Step 1: Write the failing test**: the metric `<select>` and the chips list exactly Minutes, Pages and Books; the existing shortcut test uses the Books chip.
- [ ] **Step 2: Run, see it fail; remove the Streak option and update the hint; run, see it pass.** Commit `feat: remove streak from the challenge metric options`.

---

### Task 13: Verify, docs and log

- [ ] Backend: `test` (local DB), `lint`, `typecheck`, `build`; root `format:check`. Frontend: `test`, `lint`, `typecheck`, `format:check`, `build-only`.
- [ ] `docs/requirements/requirements.md` F-GRP-04: only reading after joining counts; metrics minutes, pages, books. `docs/architecture/api_routes.md`: `endPage` on the finish route, `startPage`/`pagesRead` in the session.
- [ ] Iteration 3 `log.md` and `LLM_LOG.md` entries. Commit `docs: log counting reading after joining`, then `git push`.
