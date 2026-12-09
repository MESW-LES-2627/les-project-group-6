# Infrastructure

Draft v0.1 · 2026-10-17

What we run, where it runs, and how it is deployed. This covers **Core** (sprints 1 and 2, see [features_priority.md](../product/features_priority.md)); pieces needed later are listed at the end. Library choices (HTTP layer, database access) are not covered here.

---

## Overview

```
                    ┌──────────────────────────┐
  browser ─────────▶│ Frontend (Vue SPA)       │  static files: Vercel / Netlify
     │              └──────────────────────────┘
     │ login (supabase-js)
     ├────────────────────────────▶ Supabase Auth ──▶ sends password-reset email
     │ REST + JWT
     ▼
  ┌──────────────────────────┐      ┌──────────────────────┐
  │ Backend (Node, our code) │─────▶│ Postgres (Supabase)  │
  │ Render web service       │      └──────────────────────┘
  └──────────────────────────┘
     ├──▶ Supabase Auth JWKS  (verify tokens)
     └──▶ Open Library API    (book search and metadata)
```

## Pieces needed for Core

| # | Piece | What it is | Where | Cost | Owner |
|---|---|---|---|---|---|
| 1 | **Database** | Postgres | Supabase *(to confirm)* | Free tier | Us: schema and migrations |
| 2 | **Backend server** | One long-running Node process serving the REST API | Render web service | Free tier | Us |
| 3 | **Frontend hosting** | Static files of the Vue build | Vercel or Netlify | Free tier | Us: only the build |
| 4 | Authentication | Accounts, sessions, password reset email | Supabase Auth ([ADR-0002](../ADRs/0002-external-dependencies.md)) | Free tier | External |
| 5 | Book data | Search and metadata | Open Library API ([ADR-0002](../ADRs/0002-external-dependencies.md)) | Free, no key | External |

Free-tier limits change often. Check them again before relying on them.

## Decisions

### A live public URL at every iteration

The class needs a working public URL at the end of each iteration, so a local demo is not enough. Every merge to `main` deploys automatically (see [Deployment](#deployment-cicd)).

### No background jobs: everything is computed on read

The app is reachable 24/7, but no feature in Core needs a process that does work while nobody is using it. We store only the raw facts (sessions, library entries, friendships, groups) and calculate every derived value when it is read:

| Value | Calculated from |
|---|---|
| Total minutes, books read | `reading_sessions` and `user_books` |
| Challenge status (scheduled, active, finished) | `start_date`, `end_date` and the current time |
| Leaderboard | Sessions inside the challenge period, from current members |
| Winners and "challenges won" | The same leaderboard once the challenge has ended |

- *Why:* no scheduler to run or monitor, no "midnight job" to reset streaks or close challenges, and the backend stays stateless, so a host that sleeps when idle still works.
- *Exception, the streak (F-READ-04):* `users` stores `current_streak`, `longest_streak` and `last_read_date` (the last day, in the user's timezone, that counted). They are updated when the reader reads, never by a job:
    - A day counts when the reader finishes a session of **5 counted minutes or more** (on the day it ends), moves a book that is **in progress forward by 5 pages or more**, or moves a book from **in progress to finished**. The last two let readers who read away from the app keep their streak.
    - On a counted day: `last_read_date` is today → no change; it is yesterday → `current_streak + 1`; otherwise → `current_streak = 1`. Then `longest_streak = max(longest_streak, current_streak)` and `last_read_date = today`.
    - On read, the streak shown is `current_streak` while `last_read_date` is today or yesterday, and 0 after that, so no midnight reset is needed.
    - *Why stored:* days counted from page progress leave no session behind, so they cannot be worked out from `reading_sessions` alone.
    - *Rejected:* a `hit_streak` flag reset every day, because it needs a midnight job (without it the streak never went past 1, see the review on PR #160).
- *Consequence:* cached tables from [table_UML.md](table_UML.md) (`USER_STREAK`, whose fields live on `users` instead, `LEADERBOARD_ENTRY`, `challenge_winners`, and the counter columns on `USER` such as `counted_minutes`, `books_read_count`, `challenges_won`) are **not** created in Core. We add them only if queries become slow.
- *Rejected:* storing the other values and keeping them up to date, because it needs a scheduled job to close challenges.

Known edge cases:

1. **Results could change after a challenge ends** if a member deletes a session. *Proposed:* deleting a session that counted in a finished challenge is blocked.
2. **Changing timezone does not move days already counted**: `last_read_date` keeps the day of the old timezone, and the profile calendar places sessions in the new one. *Proposed:* accepted, since it is rare and harmless.

### Days are counted in the user's timezone

Each user has a `timezone` (IANA name, e.g. `Europe/Lisbon`), taken from the browser at sign-up (`Intl.DateTimeFormat().resolvedOptions().timeZone`) and editable in settings. Streaks and "today" are calculated in that timezone. Timestamps are stored in UTC.

### Supabase handles identity, our database owns the user

Supabase Auth only knows who the user is (email, password, session). Everything else (username, profile, timezone, sessions, library, groups) lives in our own `users` table, which uses **the same UUID** as the Supabase user.

```
auth.users (Supabase, never touched)          users (ours)
┌──────────────────────┐                      ┌────────────────────────────────┐
│ id  uuid  ───────────┼──── same value ─────▶│ id  uuid PK                    │
│ email                │                      │ username UK                    │
│ encrypted_password   │                      │ display_name, bio, photo_url   │
│ ...                  │                      │ timezone                       │
└──────────────────────┘                      │ profile_visibility, ...        │
                                              └────────────────────────────────┘
                                                 ▲ reading_sessions.user_id
                                                 ▲ user_books.user_id
                                                 ▲ group_members.user_id ...
```

How a request is authenticated:

1. The frontend logs in with `supabase-js` and receives a JWT. Its `sub` claim is the Supabase user ID.
2. Every API call sends `Authorization: Bearer <jwt>`.
3. The backend's `SupabaseAuthProvider` verifies the token with Supabase's public keys (JWKS) and returns the user ID.
4. An auth middleware loads our `User` by that ID and attaches it to the request. Services and repositories only see our `User`, never Supabase.

Creating our user row: right after sign-up, the frontend calls `POST /me { username, displayName, timezone }`. The backend inserts the `users` row and checks that the username is unique (F-AUTH-01). A logged-in user with no `users` row is sent back to this step, which also covers an interrupted sign-up.

*Consequence for [table_UML.md](table_UML.md):* `USER.password_hash` and the `PASSWORD_RESET_TOKEN` table are handled by Supabase and should be removed, and `USER.timezone` should be added.

### HTTP

- **REST with JSON over HTTPS** between the frontend and the backend.
- The frontend and the backend are on different domains, so the backend allows the frontend origin with **CORS**.
- **Reading timer:** starting a session saves `started_at` on the server, and stopping it calculates the duration on the server. The client only displays a ticking clock. This is what lets a session survive a closed tab (F-READ-01), and it prevents the client from sending made-up durations.
- **Group chat:** REST for sending and history, Socket.IO to push new messages to members with the group open. See [ADR-0006](../ADRs/0006-group-chat-realtime.md).

## Environments

| Environment | Frontend | Backend | Database |
|---|---|---|---|
| **Local** | `localhost` dev server | `localhost` Node process | Dev database *(to decide: shared Supabase dev project, or Supabase CLI in Docker)* |
| **Production** | Vercel or Netlify | Render | Supabase production project |

No staging environment: for five people over two months, it costs more than it gives.

## Deployment (CI/CD)

GitHub Actions:

- **On every pull request:** lint, type check and tests for the frontend and the backend.
- **On merge to `main`:** apply the database migrations, deploy the backend and deploy the frontend.
- **Keep-alive (scheduled, every 10 minutes):** call the backend's `GET /health`. Render's free service sleeps after about 15 idle minutes (the first request then takes 30–60 s), and a Supabase free project pauses after about a week of inactivity. `/health` runs a small database query, so one ping keeps both awake.

### Database migrations

The schema is changed only through SQL migration files in the repository, applied in order, so every environment has the same schema. The tool is chosen together with the database access library.

### Secrets and configuration

- Supabase URL and keys and `DATABASE_URL` are kept in the hosts' environment settings and in GitHub Actions secrets. They are never committed.
- `.env.example` in each app lists the variables needed to run it locally.

## Not needed in Core

| Piece | Why not yet | When and what |
|---|---|---|
| Scheduler or cron | Everything is computed on read | Optional features (retrospectives, nudges, "streak at risk" emails): a daily GitHub Actions cron or Supabase `pg_cron` |
| File storage | Covers come from Open Library or are the default cover; profile photos and chat media are not in Core | Supabase Storage when photos, cover upload or chat media are built. Buckets created by migration `0022` (#217). The backend signs uploads and the browser sends the file straight to the bucket (#217) |
| Our own email service | Supabase sends the password reset email. Its built-in sender allows only a few emails per hour, which is enough for a demo | Resend behind a `Notifier` interface, if email notifications are built ([ADR-0002](../ADRs/0002-external-dependencies.md)) |
| Real-time | No live feature in Core | Polling or SSE for chat; revisit for live reading rooms (F-GRP-09) |
| Cache, queue, load balancer, containers in production | Not needed at our scale | Only if a real need appears |

## Open decisions

1. **Database:** use Supabase Postgres (proposed: same project, free tier), accessed as plain Postgres from our backend, without the Supabase client or Row Level Security. Needs an ADR.
2. **Frontend hosting:** a separate static host (proposed), or the backend also serves the SPA (one URL and no CORS, but the login page waits whenever the backend cold-starts).
3. **Local database:** a shared Supabase dev project (simplest), or the Supabase CLI in Docker (each developer isolated, needs Docker).
4. **Edge cases** of computing on read: confirm the two proposals above.
