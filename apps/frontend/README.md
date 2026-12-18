# Bookmarked frontend

Vue 3 + TypeScript + Vite, in the root pnpm workspace. Install dependencies from the repository root with `pnpm install --frozen-lockfile` using Node 24 (see the root README).

## Run locally

In separate terminals from the repository root:

```sh
pnpm dev:backend
pnpm --filter @bookmarked/frontend dev
```

Open the Vite URL (normally http://localhost:5173) and sign in. Every page shows the signed-in reader's data from the API; there is no fallback to mock data, so a failed request shows an error or an empty state, never invented content.

- `/home`: the bedside book (the running session's book, else the latest book in progress), active challenges with the reader's rank, active book clubs, pending friend requests and group invites, and what is trending this week (`GET /explore`).
- `/library`: the reader's books (`GET /me/library`), folders and tags. `/library/:bookId` shows the book's authors, description, ISBN, reading status, folders, tags, reviews and the club reading it; Home and book-detail actions show “Continue session” whenever a reading session is running, including when viewing another book. They return to that session’s book; otherwise “Start session” opens `/session/:bookId`. The timer reads the active session before creating one, so continuing or refreshing sends no start request and preserves the server timer and session ID (#188, F-READ-01).
- `/groups`: the reader's challenges and book clubs, `/groups/new` to create one and invite friends, and `/groups/:groupId` for a challenge or club page.
- `/profile`: the reader's bookplate, books in progress, finished shelf, recently touched books, folders, reading time, personal reading speed, reviews and friends. Reading speed uses `GET /me/reading-stats` and shows pages per minute or the number of eligible sessions still needed. The statistics load again on each visit, including after finishing a timed session. The friends list shows each accepted friend with their name and username; each one opens their profile and can be removed. With no friends yet, it invites the reader to Explore.

**Still mock data**, only for features that are not built yet (see the comments in [`src/mocks/`](src/mocks/)): on Home the streak, yearly goals, friend activity and friends reading now; on the profile the chapter/XP level, challenges won and imported hours; the header's unread notification count. Remove each part when its endpoint exists.

The default API base is `/api`. Vite proxies `/api/health` to `http://localhost:3000/health`, avoiding browser CORS errors. If your backend uses a different local port, change the proxy target in `vite.config.ts`. Copy `.env.example` to `.env.local` only if overriding the API base. Requests time out after ten seconds.

If a local `.env` or `.env.local` still sets `VITE_API_BASE_URL=http://localhost:3000`, change it to `/api` and restart Vite. An absolute backend URL bypasses the development proxy and requires backend CORS headers. Environment files are read when Vite starts.

## Production

Build with `pnpm --filter @bookmarked/frontend build` and deploy `dist/`. Configure the host to route `/api/*` to the backend, removing the `/api` prefix: `/api/health` must reach backend `GET /health`. Apply this rule before the SPA fallback (`/*` → `index.html`) so deep links such as `/home` work. The Vite development proxy is not part of the production build or `vite preview`.

Alternatively, set `VITE_API_BASE_URL` to the public backend URL **at build time** (e.g. on Render's Environment settings). The Express backend configures permissive CORS headers to support cross-origin requests. Do not put secrets in `VITE_*` variables, which are public in the bundle.

After deployment, open `/library` and check for a successful library API request in browser network tools. Production verification requires a deployed frontend/backend and host routing.

## Checks

Run from the repository root:

```sh
pnpm --filter @bookmarked/frontend lint
pnpm --filter @bookmarked/frontend format:check
pnpm --filter @bookmarked/frontend typecheck
pnpm --filter @bookmarked/frontend test
pnpm --filter @bookmarked/frontend build
```

Lint uses Oxlint and ESLint with `eslint-plugin-vue`. Formatting uses the root Prettier configuration. Typechecking uses `vue-tsc`, including tests. `test` runs Vitest once with jsdom and `@vue/test-utils`; use `test:watch` for watch mode and `format` to apply Prettier. Frontend CI runs these checks on frontend and shared config changes.

End-to-end tests: `pnpm test:e2e`, see [e2e/README.md](e2e/README.md). Deterministic session navigation tests run separately with `corepack pnpm --filter @bookmarked/frontend exec playwright test --config playwright.session.config.ts` (desktop/mobile Chromium, mocked API, no shared account or database). The friends list has its own deterministic suite: `pnpm --filter @bookmarked/frontend test:e2e:friends`.

## Source layout and design

- `src/assets/styles/tokens.css`: brand colors, semantic aliases, typography, spacing, radii and layout/motion tokens. Use the `--font-size-*` scale for font sizes.
- `src/assets/styles/main.css`: global styles and shared classes (`.page-column`, `.button`, `.text-link`, `.book-link`, `.progress-bar`, `.section-title`, `.section-heading`, `.page-tabs`, `.field-input`, `.link-button`, `.sr-only`).
- `src/views/`: the authentication screen, the complete-profile step (`CompleteProfileView`), the home page (`HomeView`), the not-found placeholder, the profile, library, book-detail and active-session pages, the recaps (`RecapsView`, the grid of months and years, and `RecapView`, one month or year told as a story), and the groups pages (`GroupsView`, `CreateGroupView`, `GroupDetailView`, which shows `ChallengeGroupView` or `BookClubGroupView`); view tests live in `__tests__/`.
- `src/components/layout/`: `AppHeader` and `AppFooter`, hidden on routes with `meta.hideAppChrome` (Login), and `PagePlate`, the burgundy band that opens the library and groups pages (the same plate as the profile's bookplate).
- `src/components/library/`: book card, `BookCoverImage` (a 2:3 cover that shows the title when the image is missing), folders and tags sidebar, and book-detail panels.
- `src/components/groups/`: the groups building blocks (`GroupCard`, `GroupLeaderboard`, `GroupChat`, `GroupsPageHeader`, `InfoNote`, `ToggleSwitch`, `MemberAvatar`).
- `src/components/profile/`: profile sections with their empty states, including the friends list (`FriendsList`) and reading statistics (`ReadingTime`, with personal speed on the owner's profile).
- `src/components/session/`: reading timer with pause, resume and stop events.
- `src/types/`, `src/utils/`: domain types and helpers; `utils/home.ts` and `utils/profile.ts` turn API responses into the Home and profile sections.
- `src/mocks/`: mock data only for the Home and profile sections whose features are not built yet.
- `src/__tests__/`: shared test fixtures (library books, a book club page) used by component and view tests.
- `src/router/`: routes, the auth guard and router tests.
- `src/stores/`: the session store (`session.ts`) and its test doubles.
- `src/services/api.ts`: the single import path every view uses for the backend API; it only re-exports the feature modules in `src/services/api/` (`account`, `library`, `reading-sessions`, `groups`, `book-clubs`, `chat`, `uploads`, `books`, `reviews`, `social`, `moderation`, `notifications`, `health`), which share the HTTP core in `src/services/api/http.ts`; `src/services/home.ts`: the Facade of the home page, one call per section (see [docs/design.md §5.2.6](../../docs/design.md#526-one-call-per-section-of-the-home-page--facade)); `src/services/auth.ts`: the Supabase adapter (see [Authentication](#authentication)); `src/services/chat-socket.ts`: the listen-only Socket.IO wrapper for the group chat (ADR-0006); `src/services/__tests__/`: adapter tests.

The [Home](../../docs/design/screens/05-home.png) and [authentication](../../docs/design/screens/01-authentication.png) screenshots guide typography: [Lora](https://fonts.google.com/specimen/Lora) for book titles, quotes and editorial text; [Inter](https://fonts.google.com/specimen/Inter) for body copy, navigation, labels and controls, and for page and section titles on the profile, library, groups and login pages, which share the profile's look (see `PRODUCT.md`). `index.html` loads both with `display=swap`, with local serif/sans-serif fallbacks. Warm neutral background, surface, muted text and border tokens follow the screenshots; the five brand colors are unchanged.

## Authentication

Every page except `/login`, `/forgot-password` and `/reset-password` needs a signed-in reader (F-AUTH-01, [issue #7](https://github.com/MESW-LES-2627/les-project-group-6/issues/7)). Identity (email, password, session) is Supabase Auth; the profile (username, display name, timezone) is our `users` row behind `POST/GET /me`.

Set the public project values in `apps/frontend/.env.local` (copy `.env.example`) and restart Vite. In production they are environment variables of the **frontend** static site on Render, read at build time, so a change needs a redeploy. Never use a service-role or secret key in `VITE_*` variables. The backend needs `SUPABASE_URL` (see its README).

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-public-publishable-key
```

In Supabase, add `http://localhost:5173/login` and the production `/login` URL to the allowed redirect URLs (the sign-up confirmation email links there).

How it fits together:

- `src/services/auth.ts`: the Supabase adapter (`AuthProvider`): sign in, sign up, sign out, the current account, the access token and session changes, all in our own types. One client; “Keep me signed in” picks local storage, otherwise session storage (`rememberAwareStorage`).
- `src/stores/session.ts`: the session store (`session.state.status` is `signed-out`, `profile-required`, `ready`, `recovery` or `error`, plus `me`). Sign-up first checks `GET /usernames/:username/availability`, so a taken username never creates a Supabase account. When Supabase returns a session at once, it calls `POST /me` with the browser timezone and opens Home. With email confirmation on, the reader confirms, logs in and the store finishes the profile from the sign-up metadata; if that fails (e.g. the username was taken meanwhile), they land on `/complete-profile`.
- `src/router/index.ts`: `installAuthGuard` sends visitors to `/login?redirect=…` (only same-site paths are followed, `src/utils/redirect.ts`), readers without a profile to `/complete-profile`, and signed-in readers away from both.
- `src/services/api/http.ts`: every request goes through `apiFetch`, which adds `Authorization: Bearer <token>`; the API takes the user from the token, so no call sends a `userId`. A `401` signs the reader out and shows the login page. The chat socket sends the token in its handshake.
- **Sign out** is in the header's account menu (and on the complete-profile page).

Login is by email and password only: Supabase signs in by email, and a public username → email lookup would leak emails, so username login is not offered. Password recovery (F-AUTH-02) uses `/forgot-password` and `/reset-password`; see the [recovery guide](../../docs/architecture/password-recovery.md) for the adapter/session design, required Supabase redirect allowlist and one-hour expiry configuration, and live verification steps. Social login is not implemented.

Tests never contact Supabase: `src/services/__tests__/auth.spec.ts` mocks the SDK, `src/stores/__tests__/session.spec.ts` and the router guard tests use the doubles in `src/stores/__tests__/fake-session.ts`, and `LoginView.spec.ts` / `CompleteProfileView.spec.ts` run the pages through the store with a faked API.

Deterministic recovery and authentication browser regressions (no backend, database or live email):

```sh
pnpm --filter @bookmarked/frontend exec playwright test --config playwright.recovery.config.ts
```

This separate configuration tests desktop/mobile Chromium with network mocks and a dedicated build in `dist-ssr/recovery`; it does not establish live Supabase email delivery or dashboard configuration.
