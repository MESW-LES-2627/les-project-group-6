# Single search bar in Explore: design

- **Story:** [#195 Use a single search bar in Explore](https://github.com/MESW-LES-2627/les-project-group-6/issues/195)
- **Requirements:** F-EXP-01 (search books), F-SOC-02 (search users)
- **Date:** 2026-12-01

## Goal

Explore has exactly one search bar. Searching "dune" finds matching books and matching readers, shown in two tabs, **Books (n)** and **Readers (n)**. The reader no longer chooses where to search.

## Scope

In scope:

- One search input on Explore that searches books and readers at the same time.
- Tabs for the two result lists, with counts.
- One `?q=` URL parameter plus `?tab=readers`.

Out of scope:

- Backend changes. Both endpoints already exist.
- Fuzzy matching for reader search (it keeps its exact `LIKE` matching).
- Hiding private profiles from results (they keep their "Private" badge).

## Decisions

| Decision | Chosen | Rejected and why |
| --- | --- | --- |
| How to search both | The frontend calls `GET /book?q=` and `GET /users?q=` in parallel | A new combined backend endpoint: more code, and the book search must keep its Open Library top-up. |
| Results layout | Tabs, **Books (n)** and **Readers (n)** | Two stacked sections: the team preferred tabs, and the counts in the tab labels keep both result types visible. |
| Selected tab after a search | Always **Books** | Switching to Readers when there are no books: the team preferred a predictable default. |
| Failure of one search | Its tab shows an error, the other tab still works (`Promise.allSettled`) | Failing the whole search: one slow or broken endpoint would hide the other's results. |

## Frontend

### Search bar

- `components/explore/ExploreSearchBar.vue` becomes the only input: label "Search books and readers", placeholder `Try “dune” or “@pedro”`, hint "Title, author, ISBN, username or name".
- `components/explore/UserSearchBar.vue` and its test are deleted.

### `views/ExploreView.vue`

- One `draft`, one typing timer (`TYPING_DELAY_MS = 300`), `MIN_QUERY_LENGTH = 2` and one `AbortController`. The duplicated reader state (`userDraft`, `userResults`, its timer and controller) is removed.
- Each query runs `Promise.allSettled([searchBooks(q, signal), searchUsers(q, signal)])` and keeps a result or an error per tab.
- URL: `?q=` and optional `?tab=readers`. Typing uses `router.replace`, Enter uses `router.push`, as today. On load, an old `?uq=` is rewritten to `?q=` with `router.replace`.
- A new query always selects Books (removes `tab`). Changing tab updates `?tab=` and does not search again.

### Tabs

- Below the bar: `role="tablist"` with two `role="tab"` buttons, **Books (n)** and **Readers (n)**, each with `aria-controls` on its `role="tabpanel"`. A count shows "…" while its search is loading. Arrow keys move between tabs.
- The Books panel keeps the region named "Books", `BookSearchResults` and the "Add this book" form (F-BOOK-02).
- The Readers panel holds `UserSearchResults`.
- With no query, the tabs are hidden and Trending and Most read show as today.

## Backend

No changes.

## Tests

- `views/__tests__/ExploreView.spec.ts` (`// @req F-EXP-01 F-SOC-02`):
  - exactly one `role="search"` on the page;
  - "dune" calls `searchBooks` and `searchUsers` once each after 300 ms;
  - both tab counts show; Books is selected after a new query;
  - selecting Readers sets `?tab=readers` and shows readers without a new request;
  - a failed reader search shows an error in Readers while Books still shows results;
  - `?uq=pedro` is rewritten to `?q=pedro`.
- `UserSearchResults.spec.ts` gets its missing `// @req F-SOC-02` line.
- e2e `frontend/e2e/explore.spec.ts`: one search bar; the fixture book appears under Books; switching to Readers shows the tab panel.
