# CLAIM — Iteration 3

Team: Group 6 — Bookmarked  
Tag: `iter-3`  
Previous tag: [`iter-2`](https://github.com/MESW-LES-2627/les-project-group-6/tree/iter-2)

> The published `iter-3` tag points to `552f34e`, which predates the completed claim and retrospective. The tagged retrospective permalink is pending.

## Sprint summary

**21 November to 4 December 2026.** We closed 17 of the 24 original stories and delivered one additional story, the active-session card on Home (#226). Iteration 3 focused on improving existing flows and addressing technical debt after the core work in Iteration 2.

| Area | Delivered |
| :--- | :--- |
| Reading and profiles | Resume an active session, save page progress across reloads, improve streak counting and update the profile display. |
| Groups and chat | Invite readers after creating a group, scroll through chat history, identify message senders, and edit or delete your own messages. |
| Challenge leaderboards | Count eligible reading after members join and expand a member’s entry to see the books, scores and covers available to the group. |
| Library and Explore | Improve manual book entry, add fuzzy Library search, simplify Explore search, update trending order, and reduce flash during navigation. |
| Technical work | Remove unused database schema, repair end-to-end tests, update design documentation, and add before-and-after screenshots to the review workflow. |

**Open at sprint close.** Seven original stories remained open (#179–#181, #185, #190, #199 and #200). The automatic session timeout (#228) was added during the sprint and also remained open. See the retrospective for follow-up.

**Effort.** The draft retrospective estimate is **92 points** (79 story points and 13 for technical work). The team still needs to confirm the sizes.

## Required permalinks

Use links that work on tag `iter-3`. If something does not exist yet, write `none yet` — do not paste a link that 404s.

| What | Link |
| :--- | :--- |
| MVP | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/docs/iterations/0/mvp.md> |
| Vision | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/docs/iterations/0/Vision.md> |
| Definition of Done | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/docs/iterations/0/DefenitionOfDone.md> |
| This tag (`iter-3`) | <https://github.com/MESW-LES-2627/les-project-group-6/releases/tag/iter-3> |
| Latest version | [`v0.29.0`](https://github.com/MESW-LES-2627/les-project-group-6/tree/v0.29.0) |
| Production | <https://bookmarked-les.onrender.com/> |
| Staging | <https://bookmarked-les-stg.onrender.com/> |
| CI/CD Pipeline | See the [pipelines table](#cicd-pipelines) below |
| Stories in this increment | <https://github.com/orgs/MESW-LES-2627/projects/23/views/11> |
| Design report (OOP) | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/docs/design.md> |
| OOP assets index | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/docs/oop_assets/iteration_3.md> |
| Retrospective | <https://github.com/MESW-LES-2627/les-project-group-6/blob/main/docs/iterations/3/retrospective.md> |
| Iteration log | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/docs/iterations/3/log.md> |
| AI log | <https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/docs/iterations/3/LLM_LOG.md> |

## CI/CD pipelines

All runs: <https://github.com/MESW-LES-2627/les-project-group-6/actions>

| Pipeline | Runs | What it does |
| :--- | :--- | :--- |
| [Backend CI](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/backend-ci.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/.github/workflows/backend-ci.yml)) | PR to `main` touching the backend | Lints, type-checks and tests the backend. |
| [Frontend CI](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/frontend-ci.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/.github/workflows/frontend-ci.yml)) | PR to `main` touching the frontend | Lints, type-checks, tests and builds the frontend. |
| [E2E](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/e2e.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/.github/workflows/e2e.yml)) | Push to `main`, or manual | Runs the Playwright end-to-end tests against the app. |
| [Mutation tests](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/mutation.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/.github/workflows/mutation.yml)) | Mondays 03:00 UTC, or manual | Runs mutation testing on the backend and frontend. |
| [Commit messages](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/commitlint.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/.github/workflows/commitlint.yml)) | Every PR to `main` | Checks every commit follows Conventional Commits, so releases can be versioned automatically. |
| [Backend CD (stg)](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/backend-cd-stg.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/.github/workflows/backend-cd-stg.yml)) | Manual, any branch | Deploys the chosen branch of the backend to the staging Render service and checks `/health`. |
| [Frontend CD (stg)](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/frontend-cd-stg.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/.github/workflows/frontend-cd-stg.yml)) | Manual, any branch | Deploys the chosen branch of the frontend to the staging Render site and checks it answers. |
| [Backend CD (prod)](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/backend-cd-prod.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/.github/workflows/backend-cd-prod.yml)) | Merge to `main` touching the backend | Runs backend CI, migrates the prod database, deploys to Render and checks `/health`. |
| [Frontend CD (prod)](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/frontend-cd-prod.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/.github/workflows/frontend-cd-prod.yml)) | Merge to `main` touching the frontend | Runs frontend CI, deploys the static site to Render and checks it answers. |
| [Release](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/release.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/.github/workflows/release.yml)) | After a successful prod CD | Tags the version (`vX.Y.Z`) with semantic-release. |
| [Iteration release](https://github.com/MESW-LES-2627/les-project-group-6/actions/workflows/iteration-release.yml) ([file](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/.github/workflows/iteration-release.yml)) | Manual, end of sprint | Creates the `iter-N` GitHub Release for the sprint. |
