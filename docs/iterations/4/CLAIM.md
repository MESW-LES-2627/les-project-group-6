# CLAIM — Iteration 4

Team: Group 6 — Bookmarked  
Tag: `iter-4`  
Previous tag: [`iter-3`](https://github.com/MESW-LES-2627/les-project-group-6/tree/iter-3)

## Sprint summary

**5 to 18 December 2026.** We closed 26 of the 30 stories planned for the sprint, for **105 effort points** (Iteration 3 closed 17 of 24, for 79). Every MVP feature and every critical and high-priority story is done; only one medium-priority story was left behind.

| Area | Delivered |
| :--- | :--- |
| Explore and recommendations | "For you" recommendations from a TF-IDF recommender over book genres (#218). |
| Profiles and privacy | Profile picture and bio (#251), friends list on the profile (#185), personal reading speed (#242), and per-part profile privacy with a Privacy page (#287). |
| Social | Friends reading now (#253) and the friends' activity feed on Home (#254). |
| Groups | Image uploads for chat and group covers (#217), and public groups that any reader can find and join (#241). |
| Gamification and retention | Reading badges and secret badges (#219, #244), personal reading goals (#263), monthly and yearly recaps (#239, #245). |
| Books | Moderation of manually added books with an admin queue (#180, #181, [ADR-0007](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/docs/architecture/adr/0007-moderation-of-manually-added-books.md)). |
| Notifications and onboarding | In-app notifications (#200), first-visit welcome story (#220) and automatic session timeout (#228). |
| Design | Backend grouped by bounded context, code smells 6.1 to 6.6 fixed, and Iteration 4 class and component diagrams. |

**Open at sprint close.** Book club discussion threads (#243), observability and feature flags (#222, no acceptance criteria yet), the reading pet (#199) and the streak and leaderboard emails (#221). See the retrospective for the action points.

## Required permalinks

Use links that work on tag `iter-4`. If something does not exist yet, write `none yet` — do not paste a link that 404s.

| What | Link |
| :--- | :--- |
| MVP | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/docs/iterations/0/mvp.md> |
| Vision | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/docs/iterations/0/Vision.md> |
| Definition of Done | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/docs/iterations/0/DefenitionOfDone.md> |
| This tag (`iter-4`) | <https://github.com/MESW-LES-2627/les-project-group-6/releases/tag/iter-4> |
| Latest version | [`v0.52.0`](https://github.com/MESW-LES-2627/les-project-group-6/tree/v0.52.0) |
| Production | <https://bookmarked-les.onrender.com/> |
| Staging | <https://bookmarked-les-stg.onrender.com/> |
| CI/CD Pipeline | See the [pipelines table](#cicd-pipelines) below |
| Stories in this increment | <https://github.com/orgs/MESW-LES-2627/projects/23/views/12> |
| Design report (OOP) | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/docs/design.md> |
| Class diagram | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/docs/oop_assets/class_diagram_iteration_4.md> |
| Component diagram | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/docs/oop_assets/component_diagram_iteration_4.md> |
| Retrospective | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/docs/iterations/4/retrospective.md> |
| Iteration log | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/docs/iterations/4/log.md> |
| AI log | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/docs/iterations/4/LLM_LOG.md> |

## CI/CD pipelines

All runs: <https://github.com/MESW-LES-2627/les-project-group-6/actions>

| Pipeline | Runs | What it does |
| :--- | :--- | :--- |
| [Backend CI](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/backend-ci.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/.github/workflows/backend-ci.yml)) | PR to `main` touching the backend | Lints, type-checks and tests the backend. |
| [Frontend CI](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/frontend-ci.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/.github/workflows/frontend-ci.yml)) | PR to `main` touching the frontend | Lints, type-checks, tests and builds the frontend. |
| [E2E](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/e2e.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/.github/workflows/e2e.yml)) | Push to `main`, or manual | Runs the Playwright end-to-end tests against the app. |
| [Mutation tests](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/mutation.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/.github/workflows/mutation.yml)) | Mondays 03:00 UTC, or manual | Runs mutation testing on the backend and frontend. |
| [Commit messages](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/commitlint.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/.github/workflows/commitlint.yml)) | Every PR to `main` | Checks every commit follows Conventional Commits, so releases can be versioned automatically. |
| [Backend CD (stg)](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/backend-cd-stg.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/.github/workflows/backend-cd-stg.yml)) | Manual, any branch | Deploys the chosen branch of the backend to the staging Render service and checks `/health`. |
| [Frontend CD (stg)](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/frontend-cd-stg.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/.github/workflows/frontend-cd-stg.yml)) | Manual, any branch | Deploys the chosen branch of the frontend to the staging Render site and checks it answers. |
| [Backend CD (prod)](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/backend-cd-prod.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/.github/workflows/backend-cd-prod.yml)) | Merge to `main` touching the backend | Runs backend CI, migrates the prod database, deploys to Render and checks `/health`. |
| [Frontend CD (prod)](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/frontend-cd-prod.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/.github/workflows/frontend-cd-prod.yml)) | Merge to `main` touching the frontend | Runs frontend CI, deploys the static site to Render and checks it answers. |
| [Release](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/release.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/.github/workflows/release.yml)) | After a successful prod CD | Tags the version (`vX.Y.Z`) with semantic-release. |
| [Iteration release](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/iteration-release.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-4/.github/workflows/iteration-release.yml)) | Manual, end of sprint | Creates the `iter-N` GitHub Release for the sprint. |
