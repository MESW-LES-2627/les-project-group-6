# Single Search Bar in Explore Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Explore has exactly one search bar. A query searches books and readers at the same time and shows them in two tabs, **Books (n)** and **Readers (n)** (story #195, F-EXP-01, F-SOC-02).

**Architecture:** Frontend only. `ExploreView` keeps one draft, one typing timer and one `AbortController`, and runs `Promise.allSettled([searchBooks(q), searchUsers(q)])` for every query, keeping a result or an error per tab. The query lives in `?q=`, the open tab in `?tab=readers`; a new query always opens Books, changing tab never searches again. Old `?uq=` links are rewritten to `?q=`. `UserSearchBar` is deleted.

**Tech Stack:** Vue 3 (`<script setup>`), vue-router 5, Vitest with `@vue/test-utils`, Playwright (e2e, updated but not run).

**Spec:** [`docs/superpowers/specs/2026-12-01-explore-single-search-design.md`](../specs/2026-12-01-explore-single-search-design.md)

**Running things:**
- Frontend tests: `pnpm --filter @bookmarked/frontend test` (from the repository root). One file: `pnpm --filter @bookmarked/frontend exec vitest run src/views/__tests__/ExploreView.spec.ts`.
- Checks: `pnpm --filter @bookmarked/frontend lint`, `typecheck`, `format:check`, `build-only`.
- Do **not** run Playwright: the e2e suite writes to the shared remote database.

---

## File map

| File | Change |
|---|---|
| `apps/frontend/src/components/explore/ExploreSearchBar.vue` | New label, placeholder and hint |
| `apps/frontend/src/components/explore/__tests__/ExploreSearchBar.spec.ts` | Asserts the new copy |
| `apps/frontend/src/views/ExploreView.vue` | One search for both lists, result tabs, `?tab=`, `?uq=` rewrite |
| `apps/frontend/src/views/__tests__/ExploreView.spec.ts` | Single-bar, tabs, failure and `?uq=` tests; reader tests rewritten |
| `apps/frontend/src/components/explore/UserSearchBar.vue` | Deleted |
| `apps/frontend/src/components/explore/__tests__/UserSearchBar.spec.ts` | Deleted |
| `apps/frontend/src/components/explore/__tests__/UserSearchResults.spec.ts` | Adds `// @req F-SOC-02` |
| `apps/frontend/e2e/explore.spec.ts` | One search bar, book under Books, Readers tab panel |
| `docs/iterations/3/log.md`, `docs/iterations/3/LLM_LOG.md` | Entries for this work |

## Notes for the engineer

- The Trending section already uses `.page-tabs` / `.page-tab` (a `role="group"` of `aria-pressed` buttons). The result tabs reuse the same classes for the look, but are a real `role="tablist"`. Existing tests find trending tabs by their exact text ("Trending", "Most read this week"), so they do not collide with "Books (1)".
- `BookSearchResults` and `UserSearchResults` both render `section.results`. Both panels stay in the DOM (hidden with the `hidden` attribute, so `aria-controls` always points at a real element); the Books panel comes first, so existing `wrapper.get('.results')` calls still find the books.
- A panel with `display: flex` would override the `hidden` attribute, so the panel class sets `[hidden] { display: none; }` explicitly.
- Trending and Most read stay visible below the search, with or without a query, as today.

---

### Task 1: New copy on the search bar

**Files:**
- Modify: `apps/frontend/src/components/explore/__tests__/ExploreSearchBar.spec.ts`
- Modify: `apps/frontend/src/components/explore/ExploreSearchBar.vue`

- [ ] **Step 1: Write the failing test**

Replace the assertions on the label and hint and add the placeholder:

```ts
    expect(wrapper.get('label').text()).toBe('Search books and readers');
    expect(wrapper.get('input').attributes('placeholder')).toBe('Try “dune” or “@pedro”');
    expect(wrapper.get('.hint').text()).toBe('Title, author, ISBN, username or name');
```

Change the first line to `// @req F-EXP-01 F-SOC-02`.

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm --filter @bookmarked/frontend exec vitest run src/components/explore/__tests__/ExploreSearchBar.spec.ts`
Expected: FAIL, `expected 'Search books' to be 'Search books and readers'`.

- [ ] **Step 3: Implement**

In `ExploreSearchBar.vue`: comment `// The only search field of the Explore page (F-EXP-01, F-SOC-02): books and readers.`, label `Search books and readers`, placeholder `Try “dune” or “@pedro”`, hint `Title, author, ISBN, username or name`.

- [ ] **Step 4: Run it and see it pass**

Same command. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/components/explore
git commit -m "feat(explore): label the search bar for books and readers"
```

---

### Task 2: One query searches books and readers, shown in tabs

**Files:**
- Modify: `apps/frontend/src/views/__tests__/ExploreView.spec.ts`
- Modify: `apps/frontend/src/views/ExploreView.vue`

- [ ] **Step 1: Write the failing tests**

First line: `// @req F-EXP-01 F-EXP-04 F-SOC-02` (the file still covers the weekly lists, F-EXP-04).

Add helpers next to `tab`:

```ts
const pedro: UserSearchResult = {
  id: 'u1',
  username: 'pedro_reads',
  displayName: 'Pedro Silva',
  photoUrl: null,
  bio: 'Literature enthusiast.',
  profileVisibility: 'public',
};

const resultTab = (wrapper: VueWrapper, label: 'Books' | 'Readers') =>
  wrapper.findAll('[role="tab"]').find((t) => t.text().startsWith(label))!;
const panel = (wrapper: VueWrapper, id: 'books' | 'readers') => wrapper.get(`#result-panel-${id}`);
```

Inside `describe('while typing')`, replace "searches readers 300 ms after the last keystroke" with:

```ts
    it('searches books and readers once each, 300 ms after the last keystroke', async () => {
      const { wrapper } = await mountView();

      await input(wrapper).setValue('dun');
      await input(wrapper).setValue('dune');
      await wait(299);
      expect(api.searchBooks).not.toHaveBeenCalled();
      expect(api.searchUsers).not.toHaveBeenCalled();

      await wait(1);
      expect(api.searchBooks).toHaveBeenCalledTimes(1);
      expect(api.searchBooks).toHaveBeenCalledWith('dune', expect.any(AbortSignal));
      expect(api.searchUsers).toHaveBeenCalledTimes(1);
      expect(api.searchUsers).toHaveBeenCalledWith('dune', expect.any(AbortSignal));
    });

    it('opens the Books tab for a new query', async () => {
      const { wrapper, router } = await mountView('/explore?q=dune&tab=readers');
      expect(resultTab(wrapper, 'Readers').attributes('aria-selected')).toBe('true');

      await input(wrapper).setValue('emma');
      await wait(300);

      expect(router.currentRoute.value.query).toEqual({ q: 'emma' });
      expect(resultTab(wrapper, 'Books').attributes('aria-selected')).toBe('true');
      expect(panel(wrapper, 'books').attributes('hidden')).toBeUndefined();
    });
```

Replace the whole `describe('Reader search')` block and the "says reader search is unavailable when it fails" test with:

```ts
  describe('Result tabs', () => {
    it('has exactly one search bar', async () => {
      const { wrapper } = await mountView();

      expect(wrapper.findAll('[role="search"]')).toHaveLength(1);
      expect(wrapper.find('[role="tablist"]').exists()).toBe(false);
    });

    it('shows both counts and selects Books', async () => {
      api.searchUsers.mockResolvedValue([pedro]);
      const { wrapper } = await mountView('/explore?q=dune');

      expect(wrapper.findAll('[role="tab"]').map((t) => t.text())).toEqual([
        'Books (1)',
        'Readers (1)',
      ]);
      expect(resultTab(wrapper, 'Books').attributes('aria-selected')).toBe('true');
      expect(resultTab(wrapper, 'Books').attributes('aria-controls')).toBe('result-panel-books');
      expect(panel(wrapper, 'books').attributes('role')).toBe('tabpanel');
      expect(panel(wrapper, 'books').text()).toContain('Dune');
      expect(panel(wrapper, 'readers').attributes('hidden')).toBeDefined();
    });

    it('shows … as the count while a search is loading', async () => {
      api.searchBooks.mockImplementation(() => new Promise(() => {}));
      const { wrapper } = await mountView('/explore?q=dune');

      expect(resultTab(wrapper, 'Books').text()).toBe('Books (…)');
      expect(resultTab(wrapper, 'Readers').text()).toBe('Readers (…)');
    });

    it('shows readers on the Readers tab without searching again', async () => {
      api.searchUsers.mockResolvedValue([pedro]);
      const { wrapper, router } = await mountView('/explore?q=pedro');

      await resultTab(wrapper, 'Readers').trigger('click');
      await flushPromises();

      expect(router.currentRoute.value.query).toEqual({ q: 'pedro', tab: 'readers' });
      expect(resultTab(wrapper, 'Readers').attributes('aria-selected')).toBe('true');
      expect(panel(wrapper, 'readers').attributes('hidden')).toBeUndefined();
      expect(panel(wrapper, 'books').attributes('hidden')).toBeDefined();
      expect(panel(wrapper, 'readers').text()).toContain('Pedro Silva');
      expect(panel(wrapper, 'readers').text()).toContain('@pedro_reads');
      expect(api.searchBooks).toHaveBeenCalledTimes(1);
      expect(api.searchUsers).toHaveBeenCalledTimes(1);
    });

    it('opens the Readers tab from the URL', async () => {
      const { wrapper } = await mountView('/explore?q=pedro&tab=readers');

      expect(resultTab(wrapper, 'Readers').attributes('aria-selected')).toBe('true');
      expect(panel(wrapper, 'readers').attributes('hidden')).toBeUndefined();
    });

    it('shows an error in Readers while Books still shows results', async () => {
      api.searchUsers.mockRejectedValue(new Error('down'));
      const { wrapper } = await mountView('/explore?q=dune');

      expect(panel(wrapper, 'books').text()).toContain('Dune');
      expect(panel(wrapper, 'readers').text()).toContain('Reader search is unavailable right now.');
    });

    it('clears the search from the Readers tab', async () => {
      const { wrapper, router } = await mountView('/explore?q=pedro&tab=readers');

      await panel(wrapper, 'readers').get('.link-button').trigger('click');
      await flushPromises();

      expect(router.currentRoute.value.query).toEqual({});
      expect(wrapper.find('[role="tablist"]').exists()).toBe(false);
    });
  });
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm --filter @bookmarked/frontend exec vitest run src/views/__tests__/ExploreView.spec.ts`
Expected: FAIL (two `role="search"` forms, no `role="tab"` elements, `searchUsers` not called for `q`).

- [ ] **Step 3: Implement in `ExploreView.vue`**

Replace the book-search, reader-search and `routeWith` code with one search:

```ts
// F-EXP-01, F-SOC-02: one bar searches books and readers at once. The query lives in
// `?q=` and the open result tab in `?tab=readers`, so reload and back keep both. Typing
// searches 300 ms after the last keystroke (replacing the URL); Enter searches at once (pushing it).
const MIN_QUERY_LENGTH = 2;
const TYPING_DELAY_MS = 300;

type ResultTabId = 'books' | 'readers';
const RESULT_TABS: { id: ResultTabId; label: string }[] = [
  { id: 'books', label: 'Books' },
  { id: 'readers', label: 'Readers' },
];

function toQuery(text: string): string { /* unchanged */ }

/** The Explore route for a query. Without a tab it opens Books, so a new query always does. */
function routeWith(q: string, resultTab: ResultTabId = 'books') {
  const next: Record<string, string> = {};
  if (q) next.q = q;
  if (q && resultTab === 'readers') next.tab = 'readers';
  return { name: 'explore', query: next };
}

const query = computed(() => (typeof route.query.q === 'string' ? route.query.q.trim() : ''));
const resultTab = computed<ResultTabId>(() =>
  route.query.tab === 'readers' ? 'readers' : 'books',
);
const draft = ref(query.value);
const bookResults = ref<LibraryBook[]>([]);
const bookError = ref(false);
const readerResults = ref<UserSearchResult[]>([]);
const readerError = ref(false);
const searching = ref(false);
let latestSearch = 0;
let inFlight: AbortController | undefined;
let typingTimer: ReturnType<typeof setTimeout> | undefined;

watch(draft, /* unchanged, with routeWith(toQuery(text)) */);

watch(
  query,
  async (q) => {
    if (toQuery(draft.value) !== q) draft.value = q;
    inFlight?.abort();
    bookError.value = false;
    readerError.value = false;
    const id = ++latestSearch;
    if (!q) {
      bookResults.value = [];
      readerResults.value = [];
      searching.value = false;
      return;
    }
    searching.value = true;
    const controller = (inFlight = new AbortController());
    // One failing search must not hide the other's results.
    const [books, readers] = await Promise.allSettled([
      searchBooks(q, controller.signal),
      searchUsers(q, controller.signal),
    ]);
    if (id !== latestSearch) return;
    bookResults.value =
      books.status === 'fulfilled' ? books.value.map((b) => mapApiBookToLibraryBook(b)) : [];
    bookError.value = books.status === 'rejected';
    readerResults.value = readers.status === 'fulfilled' ? readers.value : [];
    readerError.value = readers.status === 'rejected';
    searching.value = false;
  },
  { immediate: true },
);

const resultCounts = computed<Record<ResultTabId, string>>(() => ({
  books: searching.value ? '…' : String(bookResults.value.length),
  readers: searching.value ? '…' : String(readerResults.value.length),
}));

function search(text: string) {
  clearTimeout(typingTimer);
  void router.push(routeWith(toQuery(text)));
}

/** Switching tab only changes `?tab=`; the results are already loaded. */
function selectResultTab(id: ResultTabId) {
  if (id !== resultTab.value) void router.replace(routeWith(query.value, id));
}
```

`onBeforeUnmount` keeps only `clearTimeout(typingTimer)`, `latestSearch++` and `inFlight?.abort()`. Remove the `UserSearchBar` import.

Template: replace `.search-bars` with one column:

```html
    <div class="search-column">
      <ExploreSearchBar v-model="draft" @submit="search" />

      <template v-if="query">
        <div class="page-tabs result-tabs" role="tablist" aria-label="Search results">
          <button
            v-for="t in RESULT_TABS"
            :id="`result-tab-${t.id}`"
            :key="t.id"
            type="button"
            role="tab"
            :class="['page-tab', { active: resultTab === t.id }]"
            :aria-selected="resultTab === t.id"
            :aria-controls="`result-panel-${t.id}`"
            :tabindex="resultTab === t.id ? 0 : -1"
            @click="selectResultTab(t.id)"
          >
            {{ t.label }} <span class="count">({{ resultCounts[t.id] }})</span>
          </button>
        </div>

        <div id="result-panel-books" class="result-panel" role="tabpanel"
             aria-labelledby="result-tab-books" :hidden="resultTab !== 'books'">
          <BookSearchResults :query="query" :books="bookResults"
            :loading="searching && bookResults.length === 0" :error="bookError"
            @clear="search('')" @add="adding = true" />
          <AddBookForm v-if="adding" ... />
        </div>

        <div id="result-panel-readers" class="result-panel" role="tabpanel"
             aria-labelledby="result-tab-readers" :hidden="resultTab !== 'readers'">
          <UserSearchResults :query="query" :users="readerResults"
            :loading="searching && readerResults.length === 0" :error="readerError"
            @clear="search('')" />
        </div>
      </template>
    </div>
```

Styles: drop `.search-bars`; add

```css
.result-tabs .count {
  margin-left: 0;
}

.result-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

/* `display: flex` would otherwise override the hidden attribute */
.result-panel[hidden] {
  display: none;
}
```

- [ ] **Step 4: Run them and see them pass**

Same command. Expected: PASS, including the existing book-search, typing, add-book and trending tests.

- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/views
git commit -m "feat(explore): search books and readers from one bar in tabs"
```

---

### Task 3: Rewrite old `?uq=` links

**Files:**
- Modify: `apps/frontend/src/views/__tests__/ExploreView.spec.ts`
- Modify: `apps/frontend/src/views/ExploreView.vue`

- [ ] **Step 1: Write the failing test** (inside `describe('Result tabs')`)

```ts
    it('rewrites an old ?uq= link to ?q=', async () => {
      const { wrapper, router } = await mountView('/explore?uq=pedro');

      expect(router.currentRoute.value.query).toEqual({ q: 'pedro' });
      expect(api.searchUsers).toHaveBeenCalledWith('pedro', expect.any(AbortSignal));
      expect((wrapper.get('input[type="search"]').element as HTMLInputElement).value).toBe('pedro');
    });
```

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm --filter @bookmarked/frontend exec vitest run src/views/__tests__/ExploreView.spec.ts -t "uq"`
Expected: FAIL, query is `{ uq: 'pedro' }`.

- [ ] **Step 3: Implement** (after the `let typingTimer` line)

```ts
// Before #195 readers were searched from `?uq=`; old links now open the single search.
if (typeof route.query.uq === 'string') {
  void router.replace(routeWith(query.value || toQuery(route.query.uq)));
}
```

- [ ] **Step 4: Run it and see it pass**

Same command. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/views
git commit -m "feat(explore): rewrite old reader search links to the single query"
```

---

### Task 4: Arrow keys move between the result tabs

**Files:**
- Modify: `apps/frontend/src/views/__tests__/ExploreView.spec.ts`
- Modify: `apps/frontend/src/views/ExploreView.vue`

- [ ] **Step 1: Write the failing test** (inside `describe('Result tabs')`)

```ts
    it('moves between tabs with the arrow, Home and End keys', async () => {
      const { wrapper, router } = await mountView('/explore?q=dune');
      const press = async (label: 'Books' | 'Readers', key: string) => {
        await resultTab(wrapper, label).trigger('keydown', { key });
        await flushPromises();
      };

      await press('Books', 'ArrowRight');
      expect(router.currentRoute.value.query.tab).toBe('readers');
      await press('Readers', 'ArrowRight');
      expect(router.currentRoute.value.query.tab).toBeUndefined();
      await press('Books', 'ArrowLeft');
      expect(router.currentRoute.value.query.tab).toBe('readers');
      await press('Readers', 'Home');
      expect(router.currentRoute.value.query.tab).toBeUndefined();
      await press('Books', 'End');
      expect(router.currentRoute.value.query.tab).toBe('readers');
      expect(api.searchBooks).toHaveBeenCalledTimes(1);
    });
```

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm --filter @bookmarked/frontend exec vitest run src/views/__tests__/ExploreView.spec.ts -t "arrow"`
Expected: FAIL, `tab` stays undefined.

- [ ] **Step 3: Implement**

```ts
const TAB_KEYS: Record<string, (index: number, count: number) => number> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_, count) => count - 1,
};

/** Arrow keys, Home and End select and focus another tab (WAI-ARIA tabs pattern). */
function onResultTabKeydown(event: KeyboardEvent) {
  const move = TAB_KEYS[event.key];
  if (!move) return;
  event.preventDefault();
  const current = RESULT_TABS.findIndex((t) => t.id === resultTab.value);
  const next = move(current, RESULT_TABS.length);
  selectResultTab(RESULT_TABS[next]!.id);
  const buttons = (event.currentTarget as HTMLElement).parentElement?.children;
  (buttons?.[next] as HTMLElement | undefined)?.focus();
}
```

Add `@keydown="onResultTabKeydown"` to the tab button.

- [ ] **Step 4: Run it and see it pass**

Same command. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/frontend/src/views
git commit -m "feat(explore): move between result tabs with the keyboard"
```

---

### Task 5: Delete the reader search bar and tag the results test

**Files:**
- Delete: `apps/frontend/src/components/explore/UserSearchBar.vue`
- Delete: `apps/frontend/src/components/explore/__tests__/UserSearchBar.spec.ts`
- Modify: `apps/frontend/src/components/explore/__tests__/UserSearchResults.spec.ts`

- [ ] **Step 1: Delete and tag**

```bash
git rm apps/frontend/src/components/explore/UserSearchBar.vue \
  apps/frontend/src/components/explore/__tests__/UserSearchBar.spec.ts
```

Add `// @req F-SOC-02` as the first line of `UserSearchResults.spec.ts`.

- [ ] **Step 2: Check nothing still imports it**

Run: `grep -rn UserSearchBar apps/frontend/src` → no output. Then `pnpm --filter @bookmarked/frontend test` → all pass.

- [ ] **Step 3: Commit**

```bash
git add apps/frontend/src/components/explore
git commit -m "refactor(explore): remove the separate reader search bar"
```

---

### Task 6: Update the Explore e2e test

**Files:**
- Modify: `apps/frontend/e2e/explore.spec.ts`

- [ ] **Step 1: Rewrite the test** (not run: it writes to the shared database)

```ts
// @req F-EXP-01 F-EXP-04 F-SOC-02
import { expect, test } from '@playwright/test';
import { fixtureBook } from './env';

test('explore searches books and readers from one bar', async ({ page }) => {
  const book = fixtureBook();
  await page.goto('/explore');
  await expect(page.getByRole('heading', { name: 'Follow your curiosity.' })).toBeVisible();
  await expect(page.getByRole('search')).toHaveCount(1);

  await page.getByRole('searchbox', { name: 'Search books and readers' }).fill(book.title);
  await page.keyboard.press('Enter');
  // Only the seeded book is asserted; Open Library results may also appear.
  // Scoped to the results: trending cards use the same "View <title>" link.
  const books = page.getByRole('tabpanel', { name: /^Books/ });
  await expect(books.getByRole('link', { name: `View ${book.title}` }).first()).toBeVisible();

  await page.getByRole('tab', { name: /^Readers/ }).click();
  await expect(page.getByRole('tabpanel', { name: /^Readers/ })).toBeVisible();
  await expect(books).toBeHidden();
});
```

- [ ] **Step 2: Type-check and lint it**

Run: `pnpm --filter @bookmarked/frontend typecheck && pnpm --filter @bookmarked/frontend lint`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add apps/frontend/e2e/explore.spec.ts
git commit -m "test(e2e): cover the single explore search bar and its tabs"
```

---

### Task 7: Verify

- [ ] From the repository root, run and fix until all are green:

```bash
pnpm --filter @bookmarked/frontend test
pnpm --filter @bookmarked/frontend lint
pnpm --filter @bookmarked/frontend typecheck
pnpm --filter @bookmarked/frontend format:check
pnpm --filter @bookmarked/frontend build-only
```

Commit any formatting fixes as `style: format explore search files`.

---

### Task 8: Log the work and push

**Files:**
- Modify: `docs/iterations/3/log.md` (entry under `### 2026-12-01`, Status row for #195)
- Modify: `docs/iterations/3/LLM_LOG.md` (author Robert Gleison, Claude Opus 5.5, Claude Code)

- [ ] **Step 1:** Write both entries with the commit hashes and test counts.
- [ ] **Step 2:** `git commit -m "docs: log the single explore search bar"` and `git push`.
