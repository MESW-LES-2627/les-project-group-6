# Iteration 3 log

A running record of what the team did and decided in iteration 3. The [release notes](release_notes.md) are the summary written at the end; this file is the day-to-day history. Newest entries go at the bottom. Earlier iterations are in their own logs ([iteration 1](../1/log.md), [iteration 2](../2/log.md)).

**Traceability chain:** requirement ID (`F-XXX-NN`) → GitHub issue (milestone `Iteration 3`) → PR → release notes.

## Status

| Area | State |
|---|---|
| Clickable cards | People, books and groups open from anywhere on their card (Explore readers, books and trending, groups list and cards, Home groups and friend requests, library, leaderboard), with a hover tint or cover lift, pointer cursor and Enter on the focused link. Not committed yet; 602 frontend tests pass |

## Next steps

- Commit the clickable cards change and run the new e2e test once the e2e fixtures are set up.
- Link Home's "Reading now" and "From your circle" to profiles when they move from mock data to the API.

## Log

### 2026-12-01: Clickable cards for people, books and groups

- User story: click anywhere on a person, book or group card to open it, with a hover effect and keyboard access, replacing buttons like "View profile". No requirement ID was given, so the tests sit in the specs of the features they touch (F-SOC-02, F-EXP-01, F-EXP-04, F-GRP-01, F-GRP-03, F-HOME-01).
- **Decision: one real link per card, stretched over it.** The name or title is the only link; its `::after` covers the card (`.clickable-card`, `.card-link` in [`main.css`](../../../apps/frontend/src/assets/styles/main.css)). Buttons inside a card (Rematch, Accept, Decline) use `.card-action` and sit above it. Enter, middle-click, "open in new tab" and screen readers work because it is a native link, and screen readers hear one link instead of three. *Rejected:* `@click` and `tabindex` on the card (it rebuilds the link behaviour by hand and breaks opening in a new tab).
- **Hover follows the "no boxed cards" rule:** rows get a light `--color-surface-hover` tint, covers lift 4 px, and the name turns burgundy; keyboard focus outlines the whole card. Reduced motion turns the lift off.
- Changed: Explore reader rows (the **View profile** button is gone), book search rows (**View** gone; add mode is unchanged), trending cards (**View book** gone), [`GroupCard`](../../../apps/frontend/src/components/groups/GroupCard.vue) (**Open** button and the extra cover link gone), the groups list on Home, and [`LibraryBookCard`](../../../apps/frontend/src/components/library/LibraryBookCard.vue) (the progress line now opens the book too).
- **Gaps fixed:** leaderboard readers open their profile (your own row opens `/profile`); friend requests on Home open the requester's profile (`HomeFriendRequest` now carries `username`); the profile's `href="#"` links now go to the library, the book page and the reading session. Home's "Reading now" and "From your circle" are still mock data with no usernames, so they stay unlinked.
- **Tests.** New [`GroupLeaderboard.spec.ts`](../../../apps/frontend/src/components/groups/__tests__/GroupLeaderboard.spec.ts); whole-card tests added to `UserSearchResults`, `GroupCard`, `HomeView` and `home` specs (`UserSearchResults.spec.ts` also got its missing `@req` tag). A new e2e test in [`explore.spec.ts`](../../../apps/frontend/e2e/explore.spec.ts) clicks a search row away from its title and presses Enter on the link (not run: e2e fixtures are missing locally). Frontend: 602 tests pass; typecheck, ESLint and Prettier pass. Hover, focus and a click on the avatar were checked in Chrome on a temporary harness page.
