<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AddBookForm from '@/components/explore/AddBookForm.vue';
import BookSearchResults from '@/components/explore/BookSearchResults.vue';
import ExploreSearchBar from '@/components/explore/ExploreSearchBar.vue';
import TrendingBookCard from '@/components/explore/TrendingBookCard.vue';
import UserSearchResults from '@/components/explore/UserSearchResults.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import PageSkeleton from '@/components/layout/PageSkeleton.vue';
import {
  addBook,
  addToLibrary,
  getExplore,
  mapApiBookToLibraryBook,
  searchBooks,
  searchUsers,
  type ApiExplore,
  type NewBookPayload,
  type UserSearchResult,
} from '@/services/api';
import type { LibraryBook } from '@/types/library';

type TabId = 'trending' | 'most-read';

const TABS: { id: TabId; label: string; rankLabel: string; emptyText: string }[] = [
  {
    id: 'trending',
    label: 'Trending',
    rankLabel: '#1 Trending',
    emptyText: 'No books added this week yet.',
  },
  {
    id: 'most-read',
    label: 'Most read this week',
    rankLabel: '#1 This week',
    emptyText: 'No reading logged this week yet.',
  },
];

const route = useRoute();
const router = useRouter();

// F-EXP-04: the two weekly lists.
const overview = ref<ApiExplore | null>(null);
const loading = ref(true);
const loadError = ref(false);
const activeTab = ref<TabId>('trending');
const tab = computed(() => TABS.find((t) => t.id === activeTab.value)!);

async function loadOverview() {
  loading.value = true;
  loadError.value = false;
  try {
    overview.value = await getExplore();
  } catch {
    loadError.value = true;
  } finally {
    loading.value = false;
  }
}

onMounted(loadOverview);

// With nothing trending this week, the Trending tab shows random books to start with.
const showingSuggestions = computed(
  () =>
    activeTab.value === 'trending' &&
    !!overview.value &&
    overview.value.trending.length === 0 &&
    overview.value.suggestions.length > 0,
);

const cards = computed<{ book: LibraryBook; metric: string }[]>(() => {
  if (!overview.value) return [];
  if (showingSuggestions.value) {
    return overview.value.suggestions.map((book) => ({
      book: mapApiBookToLibraryBook(book),
      metric: 'A pick to start with',
    }));
  }
  if (activeTab.value === 'trending') {
    return overview.value.trending.map((entry) => ({
      book: mapApiBookToLibraryBook(entry.book),
      metric: entry.readers === 1 ? '1 reader added it' : `${entry.readers} readers added it`,
    }));
  }
  return overview.value.mostReadThisWeek.map((entry) => ({
    book: mapApiBookToLibraryBook(entry.book),
    metric: `${entry.minutes} min read`,
  }));
});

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

/** The `?q=` a text leads to: trimmed, or '' when too short to search. */
function toQuery(text: string): string {
  const trimmed = text.trim();
  return trimmed.length >= MIN_QUERY_LENGTH ? trimmed : '';
}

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
const booksLoading = ref(false);
const readersLoading = ref(false);
let latestSearch = 0;
let inFlight: AbortController | undefined;
let typingTimer: ReturnType<typeof setTimeout> | undefined;

// Before #195 readers were searched from `?uq=`; old links now open the single search.
if (typeof route.query.uq === 'string') {
  void router.replace(routeWith(query.value || toQuery(route.query.uq)));
}

watch(draft, (text) => {
  clearTimeout(typingTimer);
  if (toQuery(text) === query.value) return;
  typingTimer = setTimeout(() => void router.replace(routeWith(toQuery(text))), TYPING_DELAY_MS);
});

/** Calls `done` with the outcome of `request`, unless a newer search has started since. */
function settle<T>(
  request: Promise<T>,
  id: number,
  done: (result: PromiseSettledResult<T>) => void,
) {
  void request.then(
    (value) => id === latestSearch && done({ status: 'fulfilled', value }),
    (reason: unknown) => id === latestSearch && done({ status: 'rejected', reason }),
  );
}

/** Searches books and readers at once. Each tab settles on its own, so a slow or failing
 *  search never holds back or hides the other's results. */
function runSearch(q: string) {
  inFlight?.abort();
  bookError.value = false;
  readerError.value = false;
  const id = ++latestSearch;
  if (!q) {
    bookResults.value = [];
    readerResults.value = [];
    booksLoading.value = false;
    readersLoading.value = false;
    return;
  }
  booksLoading.value = true;
  readersLoading.value = true;
  const controller = (inFlight = new AbortController());
  settle(searchBooks(q, controller.signal), id, (books) => {
    bookResults.value =
      books.status === 'fulfilled' ? books.value.map((b) => mapApiBookToLibraryBook(b)) : [];
    bookError.value = books.status === 'rejected';
    booksLoading.value = false;
  });
  settle(searchUsers(q, controller.signal), id, (readers) => {
    readerResults.value = readers.status === 'fulfilled' ? readers.value : [];
    readerError.value = readers.status === 'rejected';
    readersLoading.value = false;
  });
}

watch(
  query,
  (q) => {
    if (toQuery(draft.value) !== q) draft.value = q;
    runSearch(q);
  },
  { immediate: true },
);

/** The count in a tab label: "…" while loading, none when the search failed. */
function countOf(loading: boolean, error: boolean, found: number): string | null {
  if (loading) return '…';
  return error ? null : String(found);
}

const resultCounts = computed<Record<ResultTabId, string | null>>(() => ({
  books: countOf(booksLoading.value, bookError.value, bookResults.value.length),
  readers: countOf(readersLoading.value, readerError.value, readerResults.value.length),
}));

/** Enter searches at once. The same query again is a retry: it keeps the open tab. */
function search(text: string) {
  clearTimeout(typingTimer);
  const q = toQuery(text);
  if (q && q === query.value) runSearch(q);
  else void router.push(routeWith(q));
}

/** Switching tab only changes `?tab=`; the results are already loaded. Selecting the open
 *  tab again is a no-op for the router, so there is no check against the (possibly stale) URL. */
function selectResultTab(id: ResultTabId) {
  void router.replace(routeWith(query.value, id));
}

const TAB_KEYS: Record<string, (index: number, count: number) => number> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_, count) => count - 1,
};

const resultTabButtons = useTemplateRef<HTMLButtonElement[]>('resultTabButtons');

/** Arrow keys, Home and End select and focus another tab (WAI-ARIA tabs pattern). It moves
 *  from the pressed tab, not from `?tab=`, which only updates once the router has navigated. */
function onResultTabKeydown(event: KeyboardEvent, pressed: ResultTabId) {
  const move = TAB_KEYS[event.key];
  if (!move) return;
  event.preventDefault();
  const current = RESULT_TABS.findIndex((t) => t.id === pressed);
  const next = RESULT_TABS[move(current, RESULT_TABS.length)]!.id;
  selectResultTab(next);
  resultTabButtons.value?.find((button) => button.id === `result-tab-${next}`)?.focus();
}

// F-BOOK-02: a book no source knows is created by the reader and shelved as "Not started".
const adding = ref(false);
const saving = ref(false);
const addError = ref('');

watch(query, () => {
  adding.value = false;
  addError.value = '';
});

const addBookForm = useTemplateRef<InstanceType<typeof AddBookForm>>('addBookForm');

/** Opens the add form and moves focus to its title, so the reader sees where it opened. */
async function openAddForm() {
  addError.value = '';
  adding.value = true;
  await nextTick();
  const el = addBookForm.value?.$el as HTMLElement | undefined;
  el?.scrollIntoView?.({ block: 'nearest' });
  el?.querySelector<HTMLInputElement>('#add-book-title-input')?.focus();
}

async function saveBook(payload: NewBookPayload) {
  saving.value = true;
  addError.value = '';
  try {
    const book = await addBook(payload);
    await addToLibrary(book.id);
    await router.push({ name: 'book-detail', params: { bookId: book.id } });
  } catch (e) {
    addError.value = (e as Error).message || "Couldn't add the book.";
  } finally {
    saving.value = false;
  }
}

onBeforeUnmount(() => {
  clearTimeout(typingTimer);
  latestSearch++;
  inFlight?.abort();
});
</script>

<template>
  <main class="page-column explore">
    <PageHeader
      eyebrow="Discover something good"
      title="Follow your curiosity."
      subtitle="Your next favorite book or fellow reader might be one search away."
    />

    <div class="search-column">
      <ExploreSearchBar v-model="draft" @submit="search" />

      <!-- F-BOOK-02: adding a missing book is reachable before any search, without scrolling -->
      <p v-if="!adding" class="muted add-entry">
        Can't find a book?
        <button type="button" class="button-outline button-small" @click="openAddForm">
          Add book
        </button>
      </p>

      <template v-if="query">
        <div class="page-tabs result-tabs" role="tablist" aria-label="Search results">
          <button
            v-for="t in RESULT_TABS"
            :id="`result-tab-${t.id}`"
            ref="resultTabButtons"
            :key="t.id"
            type="button"
            role="tab"
            :class="['page-tab', { active: resultTab === t.id }]"
            :aria-selected="resultTab === t.id"
            :aria-controls="`result-panel-${t.id}`"
            :tabindex="resultTab === t.id ? 0 : -1"
            @click="selectResultTab(t.id)"
            @keydown="onResultTabKeydown($event, t.id)"
          >
            {{ t.label }}
            <span v-if="resultCounts[t.id] !== null" class="count">({{ resultCounts[t.id] }})</span>
          </button>
        </div>

        <div
          id="result-panel-books"
          class="result-panel"
          role="tabpanel"
          aria-labelledby="result-tab-books"
          :hidden="resultTab !== 'books'"
        >
          <BookSearchResults
            :query="query"
            :books="bookResults"
            :loading="booksLoading && bookResults.length === 0"
            :error="bookError"
            @clear="search('')"
            @add="openAddForm"
          />
        </div>

        <div
          id="result-panel-readers"
          class="result-panel"
          role="tabpanel"
          aria-labelledby="result-tab-readers"
          :hidden="resultTab !== 'readers'"
        >
          <UserSearchResults
            :query="query"
            :users="readerResults"
            :loading="readersLoading && readerResults.length === 0"
            :error="readerError"
            @clear="search('')"
          />
        </div>
      </template>

      <AddBookForm
        v-if="adding"
        ref="addBookForm"
        :initial-title="query"
        :saving="saving"
        :error="addError"
        @submit="saveBook"
        @cancel="adding = false"
      />
    </div>

    <section class="trending" aria-labelledby="trending-title">
      <h2 id="trending-title" class="trending-title">A good time to pick these up.</h2>
      <div class="page-tabs" role="group" aria-label="Book lists">
        <button
          v-for="t in TABS"
          :key="t.id"
          type="button"
          :class="['page-tab', { active: activeTab === t.id }]"
          :aria-pressed="activeTab === t.id"
          @click="activeTab = t.id"
        >
          {{ t.label }}
        </button>
      </div>

      <PageSkeleton v-if="loading" variant="list" label="Loading trending books…" card="column" />
      <div v-else-if="loadError" class="state">
        <p class="muted">Couldn't load trending books.</p>
        <button type="button" class="button-outline button-small" @click="loadOverview">
          Try again
        </button>
      </div>
      <p v-else-if="cards.length === 0" class="muted state">{{ tab.emptyText }}</p>
      <p v-else-if="showingSuggestions" class="muted state suggestions-note">
        Nothing is trending this week yet, so here are a few books to start with.
      </p>
      <ul v-if="!loading && !loadError && cards.length > 0" class="cards">
        <li v-for="(card, index) in cards" :key="card.book.id">
          <TrendingBookCard
            :book="card.book"
            :metric="card.metric"
            :rank-label="index === 0 && !showingSuggestions ? tab.rankLabel : undefined"
          />
        </li>
      </ul>
    </section>
  </main>
</template>

<style scoped>
.explore {
  /* The app shell is a flex column; without a width the centred column shrinks to its content */
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  padding-top: var(--space-8);
  padding-bottom: var(--space-8);
}

.search-column {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.add-entry {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: center;
  margin: 0;
  font-size: var(--font-size-sm);
}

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

.trending-title {
  margin: var(--space-4) 0 var(--space-2);
  font-size: var(--font-size-xl);
}

.state {
  margin-top: var(--space-6);
}

.suggestions-note + .cards {
  margin-top: var(--space-4);
}

.state p {
  margin: 0 0 var(--space-3);
}

.cards {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-4);
  margin: var(--space-6) 0 0;
  padding: 0;
  list-style: none;
}

@media (max-width: 1099px) {
  .cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 599px) {
  .cards {
    grid-template-columns: 1fr;
  }

  .trending-title {
    font-size: var(--font-size-lg);
  }
}
</style>
