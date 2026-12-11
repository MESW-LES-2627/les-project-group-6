# "For you" recommendations and book genres (F-EXP-06, #218)

**Date:** 2026-12-06 · **Issue:** #218 · **Estimate:** 5 · **Requirement:** F-EXP-06 (Personalized suggestions)

## Goal

Add a **For you** row at the top of Explore that suggests books based on the genres, themes and authors the reader already reads and likes. Store book genres so they also show on the book page and power the existing Library genre filter.

## Decisions

| Decision | Chosen | Rejected and why |
|---|---|---|
| Signal | Content-based: genres, themes, authors | Collaborative filtering: too few users for good results. Friends' ratings: not what the feature is about. |
| Genre source | Open Library `subject` field, already returned by `search.json` | Manual genres: no data. |
| Storage | Join tables `subjects` + `book_subjects` | `text[]` column: duplicated strings, genre mapping repeated on every row, harder scoring queries. |
| Scoring | TF-IDF weights + cosine similarity | Weighted overlap: common genres dominate. Embeddings/LLM: too heavy. |
| Scope | Recommender + genre display (book page, Library filter) | Profile "favourite genres": follow-up. |

## 1. Data and ingestion

### Schema (next free migration number)

```
subjects       id uuid PK, name text UNIQUE (lower-cased, trimmed),
               genre text NULL,          -- one of the fixed genres, NULL for a theme
               is_noise boolean NOT NULL DEFAULT false,
               idf real NOT NULL DEFAULT 0
book_subjects  book_id uuid FK -> books ON DELETE CASCADE,
               subject_id uuid FK -> subjects ON DELETE CASCADE,
               PRIMARY KEY (book_id, subject_id), INDEX (subject_id)
```

### Genre map (`genre-map.ts`)

Fixed list: Fantasy, Science Fiction, Mystery, Thriller, Romance, Horror, Historical, Biography, Classics, Young Adult, Children, Poetry, Non-fiction, Self-help, Comics.

A keyword map assigns a subject to a genre (e.g. `fantasy fiction`, `juvenile fantasy` -> Fantasy). A noise list marks subjects such as `fiction`, `general`, `large type books`, `accessible book`, `media tie-in` as `is_noise`; noise subjects are stored but never used for scoring or display. Any other subject is a **theme**.

### Sources

1. `open-library-catalog.ts` adds `subject` to `FIELDS`. When a catalogue book is saved, its first 30 non-noise subjects are upserted into `subjects` and linked in `book_subjects`.
2. Community-added books have no subjects and are never candidates (they are private, F-BOOK-02).
3. `backfill-subjects.ts` (run via `make`) fetches subjects for books that have none, rate-limited, like `backfill-published-years.ts`.
4. IDF recompute: one SQL statement sets `subjects.idf = ln(N / df)`, where `N` is the number of catalogue books and `df` the books linked to the subject. It runs after the backfill and at backend startup. Author IDF is computed in the feature query from `book_authors` with the same formula.

### API

Book DTOs gain `genres: string[]` (distinct genres of the book's subjects, ordered by how many subjects map to each).

## 2. Recommendation service and API

Location: `apps/backend/src/features/explore/recommendation/`.

| Unit | Responsibility | Depends on |
|---|---|---|
| `FeatureVector` | Value object: map of feature key (`g:<genre>`, `t:<subjectId>`, `a:<authorId>`) to weight; `add`, `scale`, `dot`, `norm`, `cosine`. | none |
| `RecommendationScorer` | Pure: given a profile vector and candidate vectors, returns candidates sorted by cosine, each with its top 2 contributing features as reasons. | `FeatureVector` |
| `ReaderTasteQuery` | Read contract: the reader's books with a taste weight. | `reading_status`, `reviews` |
| `BookFeatureQuery` | Read contract: features + IDF for given books; candidate ids sharing at least one feature with the reader, excluding the reader's library and community-added books, limit 500. | `book_subjects`, `subjects`, `book_authors` |
| `RecommendationService` | Builds the profile, fetches candidates, scores, returns the top 12 or the fallback. | the above, `IBookRepository`, `ExploreService` (trending) |

### Weights

- Taste weight per book: rating 5 -> 1.0, 4 -> 0.8, 3 -> 0.3, 1-2 -> 0; finished and unrated -> 0.5; in progress -> 0.4; not started -> 0.
- Feature weight: `idf x type factor`; factors genre 1.0, theme 1.0, author 1.0 (constants; author was 1.5 until 2026-12-09, when it filled the row with "More from" picks).
- Profile vector: sum over the reader's books of `taste weight x book vector`.
- Score: `cosine(profile, candidate)`, in [0, 1].
- Reasons: the 2 features with the largest `profile[f] x candidate[f]`; kinds `genre`, `theme`, `author`.

### Fallback

If the reader has fewer than 3 books with taste weight > 0, or no candidate scores above 0, the response uses `source: "fallback"` and the trending list.

### Endpoint

`GET /api/explore/for-you`, authenticated (401 otherwise).

```json
{
  "source": "personal",
  "items": [
    {
      "book": { "id": "…", "title": "…", "genres": ["Fantasy"] },
      "score": 0.42,
      "reasons": [{ "kind": "theme", "label": "dragons" }, { "kind": "author", "label": "J.R.R. Tolkien" }]
    }
  ]
}
```

Separate from the Explore overview so the overview stays shared and the personal row loads on its own.

### Errors and performance

- Open Library down during ingestion: the book is saved without subjects; the backfill fills it later. Recommendations never call Open Library.
- Two queries per request, scoring in memory over at most 500 candidates. No cache until it proves slow.

## 3. Frontend

- `services/explore.ts`: `getForYou()`.
- `components/explore/ForYouRow.vue`, first section of `ExploreView`:
  - title "For you"; on fallback "Start here" with subtitle "Rate a few books to get personal picks";
  - same card as Trending, plus one reason chip: "Because you read Fantasy", "More from Tolkien", "Similar themes: dragons" (Gold `#bb9457` on Cream `#ffe6a7`);
  - skeleton cards while loading; the row is hidden on error.
- Book page: up to 3 genre chips.
- Library: map `book.genres[0]` to the existing `genre` field so the genre filter appears.

## 4. Tests

All tagged `// @req F-EXP-06` (genre display tests also tag the Library filter requirement).

- Unit: `FeatureVector` (identical -> 1, disjoint -> 0, scaling invariance); scorer ranking with fixed vectors (tolerance `1e-6`); a rare shared theme outranks a common shared genre; reason selection; genre map and noise filter.
- Integration (test DB): excludes books in the reader's library and community-added books; fallback below 3 books; 401 without session; ingestion stores subjects; IDF recompute values.
- Frontend: `ForYouRow` personal, fallback, loading, error; genre chips on the book page.

## 5. Docs

F-EXP-06 rules in `requirements.md`; ADR "Content-based recommendations with TF-IDF"; iteration 4 `log.md` and `LLM_LOG.md`; route in the API docs; `docs/README.md` if new files are added.

## Out of scope

Profile "favourite genres", caching, collaborative filtering, user feedback ("not interested").
