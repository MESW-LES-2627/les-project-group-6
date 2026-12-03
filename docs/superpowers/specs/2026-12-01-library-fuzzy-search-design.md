# Fuzzy search in my library: design

- **Story:** [#201 Fuzzy search in my library](https://github.com/MESW-LES-2627/les-project-group-6/issues/201)
- **Requirements:** F-LIB-01 (library), F-EXP-01 (search rules reused)
- **Date:** 2026-12-01

## Goal

The library search tolerates typos the same way Explore does. "hary poter" finds Harry Potter, and "rowlin" finds the reader's books by J.K. Rowling. The best match shows first.

## Scope

In scope:

- `GET /me/library?q=` with the same matching rules as book search, limited to the reader's own books.
- Sharing those rules between book search and library search.
- A **Best match** sort while searching.

Out of scope:

- Searching tags, folders or reviews as text.
- Pagination of the library.

## Decisions

| Decision | Chosen | Rejected and why |
| --- | --- | --- |
| Where the search runs | In Postgres, reusing Explore's `pg_trgm` word similarity (threshold 0.5) | In the browser with fuse.js: a new dependency, and its typo and accent handling would differ from Explore. |
| Order while searching | **Best match** first, selected automatically; the reader can still pick another sort; clearing the search restores the previous sort | Keeping the reader's sort: a weak match could show above the exact book. |
| Sharing the rules | Move them to `database/text-search.ts`, used by book search and library search | Copying them into the library query: the two searches would drift apart. |

## Backend

### Shared matching (`apps/backend/src/database/text-search.ts`)

Moved out of `features/book/book-repository.ts`, unchanged:

- `folded(column)`: `f_unaccent(lower(column))`, the expression the trigram indexes use.
- `TRIGRAM_MIN_LENGTH = 3`, `WORD_SIMILARITY_THRESHOLD = 0.5`.
- `escapeLike(text)`, `isbnStartsWith(query)`.
- `withWordSimilarityThreshold(db, fn)`: runs `fn` in a transaction with `set_config('pg_trgm.word_similarity_threshold', '0.5', true)`.

`DrizzleBookRepository.search` imports them; its behaviour does not change.

### Library query (`features/library/library-query.ts`)

- `LibraryQuery.forUser(userId, { status?, q? })`; `GET /me/library` reads `?q=` and passes it on.
- `q` is trimmed and cut to 100 characters. Blank: the whole library, as today.
- With a query, the reader's `reading_status` rows are kept when their book matches:
  - 3 or more characters: `needle <% folded(books.title)` or `needle <% folded(authors.name)` through `book_authors`, as id subqueries so each uses its trigram index;
  - shorter: title prefix, or the start of a word in an author name (`LIKE`);
  - ISBN prefix in both cases.
- Order: ISBN match, title starting with the query, `greatest(word_similarity(title), max author word_similarity)` DESC, then title.
- Response shape unchanged (`LibraryItemView[]`); the order carries the ranking.

## Frontend

- `services/api.ts`: `getUserLibrary({ status?, q?, signal? })` adds `?q=`.
- `views/LibraryView.vue`:
  - the whole library still loads once on mount;
  - typing waits 300 ms, then calls `getUserLibrary({ q })`; each new call aborts the previous one; the results replace the shown list;
  - status, tag, folder and genre filters still apply in the browser on top of the results;
  - while there is a query, the sort menu has **Best match**, selected automatically, which keeps the server's order; clearing the query removes it and restores the previous sort;
  - if the request fails, an error line shows and the full library stays visible.
- `utils/library.ts`: `sortBooks` accepts `'relevance'` and returns the list as given.

## Tests

- `tests/integration/library-query.test.ts` (new, `// @req F-LIB-01 F-EXP-01`, real Postgres):
  - "hary poter" finds Harry Potter; "rowlin" finds the reader's Rowling books;
  - another reader's books never show;
  - `status` combines with `q`;
  - the best match ranks first; a 2-character query uses prefix matching; an ISBN prefix matches.
- `tests/integration/book-repository.test.ts`: restore a real typo case ("hary poter"), lost in commit `3f22111`, and the matching comment in `book-repository.ts`.
- `views/__tests__/LibraryView.spec.ts`: the debounced call with `q`; Best match selected and then removed with the previous sort restored; filters applied on top of results; error keeps the full library.
- `services/__tests__/api.spec.ts`: the `/api/me/library?q=` URL.
