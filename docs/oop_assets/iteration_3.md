# Iteration 3 OOP assets

Deliverables for the end of iteration 3 (2026-12-04). The full analysis is in the design report; this page is the index for the OOP folder.

| Requirement | Where |
|---|---|
| Domain model (updated) | [design.md §2.2.4](../design.md#224-iteration-3) · [class diagram](class_diagram_iteration_3.png) ([Mermaid source](class_diagram_iteration_3.md)) |
| Component diagram (updated) | [design.md §3.4](../design.md#34-iteration-3) · [component diagram](component_diagram_iteration_3.png) ([Mermaid source](component_diagram_iteration_3.md)) |
| 2–4 existing patterns | [design.md §5](../design.md#5-existing-design-pattern-instances): [State](../design.md#511-reading-status-transitions--state), [Observer](../design.md#512-reacting-to-domain-events--observer), [Adapter](../design.md#513-finding-books-outside-our-database--adapter-port) and [Strategy](../design.md#514-scoring-the-challenge-leaderboard--strategy) |
| 2–4 existing code smells and refactorings | [design.md §6](../design.md#6-existing-code-smells-and-possible-refactorings): [streak rules](../design.md#611-shotgun-surgery-the-streak-rules), [challenge and round periods](../design.md#612-duplicated-code-challenge-and-round-periods), [group membership](../design.md#613-duplicated-code-group-membership) and [profile visibility](../design.md#614-duplicated-code-profile-visibility-fixed) |
| Pattern implementation | `CanViewProfile` Specification in [`profile-visibility.ts`](../../apps/backend/src/features/user/profile-visibility.ts), used by `UserService` and `ReviewService`; see [6.1.4](../design.md#614-duplicated-code-profile-visibility-fixed) and the [iteration 3 log](../iterations/3/log.md#2026-12-02-oop-design-assets-for-iteration-3) |

## How the four patterns map to the code

| Pattern | Where it lives | What it solves |
|---|---|---|
| **State** | `ReadingState` and its four subclasses in `features/reading/status/` | Each reading status decides which transitions it allows |
| **Observer** | `MemberJoined` and `SessionCompleted` listeners, wired in `api/router.ts` | The invite and the reading session do not know who reacts |
| **Adapter** | `BookCatalog` port and `OpenLibraryCatalog` adapter | Open Library's JSON and HTTP details stay outside the book use cases |
| **Strategy** | `ScoreStrategy` and `CountedMinutesScore` in `features/groups/challenge/standings-query.ts` | The challenge win metric is an interchangeable scoring algorithm |

## How the four smells map to the refactorings

| Smell | Evidence | Refactoring |
|---|---|---|
| Shotgun surgery: streak rules | `user/streak-rules.ts` imported by reading session and reading status | Move the streak to a module that listens to events |
| Duplicated code: date periods | `ChallengePeriod` and `RoundPeriod` repeat parsing, validation and the 365-day cap | Extract a `DatePeriod` value object |
| Duplicated code: group membership | `ChallengeGroup`, `BookClub` and `GroupRoster` repeat member rules | Extract a `MembershipList` value object (composition) |
| Duplicated code: profile visibility | `UserService` and `ReviewService` repeated the owner/public/friend rule | **Done:** `CanViewProfile` Specification |
