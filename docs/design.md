# Design Report — Bookmarked

How Bookmarked is designed, and how that design changed from one iteration to the next. The diagrams are in [`oop_assets/`](oop_assets/). A diagram shows the target architecture for the whole project, so it can include components that are not built yet.

## Contents

1. [Project overview](#1-project-overview)
2. [Domain discovery and modeling](#2-domain-discovery-and-modeling)
   - [2.1. EventStorming results](#21-eventstorming-results)
   - [2.2. Domain model](#22-domain-model)
     - [2.2.1. Iteration 0](#221-iteration-0)
     - [2.2.2. Iteration 1](#222-iteration-1)
     - [2.2.3. Iteration 2](#223-iteration-2)
     - [2.2.4. Iteration 3](#224-iteration-3)
     - [2.2.5. Iteration 4](#225-iteration-4)
3. [High-level architecture](#3-high-level-architecture)
   - [3.1. Iteration 0](#31-iteration-0)
   - [3.2. Iteration 1](#32-iteration-1)
   - [3.3. Iteration 2](#33-iteration-2)
   - [3.4. Iteration 3](#34-iteration-3)
   - [3.5. Iteration 4](#35-iteration-4)
4. [Future change scenarios: coupling, cohesion, and design decisions](#4-future-change-scenarios-coupling-cohesion-and-design-decisions)
   - [4.1. Scenario 1 — Adding book clubs (Iteration 1)](#41-scenario-1--adding-book-clubs-iteration-1)
   - [4.2. Scenario 2 — Adding reader badges (Iteration 2)](#42-scenario-2--adding-reader-badges-iteration-2)
5. [Existing design pattern instances](#5-existing-design-pattern-instances)
   - [5.1. Reading status transitions — State](#51-reading-status-transitions--state)
   - [5.2. Reacting to domain events — Observer](#52-reacting-to-domain-events--observer)
   - [5.3. Finding books outside our database — Adapter (port)](#53-finding-books-outside-our-database--adapter-port)
   - [5.4. Scoring the challenge leaderboard (Strategy)](#54-scoring-the-challenge-leaderboard-strategy)
   - [5.5. Creating the scoring strategies — Factory Method](#55-creating-the-scoring-strategies--factory-method)
   - [5.6. One entry point for the backend API in the frontend — Facade](#56-one-entry-point-for-the-backend-api-in-the-frontend--facade)
   - [5.7. Assembling the API one context at a time — Builder](#57-assembling-the-api-one-context-at-a-time--builder)
   - [5.8. Checking books added by hand — Chain of Responsibility](#58-checking-books-added-by-hand--chain-of-responsibility)
6. [Existing code smells and possible refactorings](#6-existing-code-smells-and-possible-refactorings)
   - [6.1. Shotgun surgery: the streak rules](#61-shotgun-surgery-the-streak-rules)
   - [6.2. Duplicated code: challenge and round periods](#62-duplicated-code-challenge-and-round-periods)
   - [6.3. Duplicated code: group membership](#63-duplicated-code-group-membership)
   - [6.4. Duplicated code: profile visibility (fixed)](#64-duplicated-code-profile-visibility-fixed)
   - [6.5. Feature envy and long method: the profile's friendship status](#65-feature-envy-and-long-method-the-profiles-friendship-status)
   - [6.6. Primitive obsession: typed usernames](#66-primitive-obsession-typed-usernames)

## 1. Project overview

Bookmarked is a web app that helps readers build a lasting reading habit, with friends and groups keeping each other reading. Readers time their reading sessions, keep streaks and a personal library (status, reviews, folders and tags), add friends, and join groups that run reading **challenges** (compete to read the most) and **book clubs** (read the same book together). See the [product vision](iterations/0/Vision.md) and the [requirements](requirements/requirements.md).

Technically it is a Vue single-page app and one Express backend (TypeScript), with Supabase for authentication and the Postgres database. The backend is organised in one module per feature under [`apps/backend/src/features/`](../apps/backend/src/features/).

## 2. Domain discovery and modeling

### 2.1. EventStorming results

![Event storming, iteration 0](oop_assets/eventstorming.png)

The event flow of the app: actors (small yellow), commands (blue), domain events (orange), policies (pink) and external systems (red), split into subdomains (red boxes). The large yellow stickies are the aggregates.

| Subdomain | Aggregates |
|---|---|
| **Authentication** | User Account |
| **Search engine** | Book |
| **Group Sessions** | Book Challenge, Reading Session |
| **Chat** | Chat Message |
| **Library** | Review, Reading Status |
| **Profile** | None yet (streaks and badges come from policies) |

### 2.2. Domain model

#### 2.2.1. Iteration 0

The domain model of the first plan, drawn from the [iteration 0 component diagram](#31-iteration-0). It shows the concepts the product talks about and how they relate, not the code.

![Class diagram, iteration 0](oop_assets/class_diagram_iteration_0.png)

- A **Challenge** is the only kind of group. It holds its members, its chat and a stored **Leaderboard**.
- A **ReadingSession** stores the current page as well as the time, and finishing one triggers a leaderboard recalculation.
- **Streak**, **Achievement** and **Notification** are stored per user and kept up to date as the reader reads.
- **Review**, **Comment** and **Label** are the feedback on a book. A chat message can carry one photo or video.

#### 2.2.2. Iteration 1

The domain model after the first release, following the [iteration 1 component diagram](#32-iteration-1). Classes marked «planned» are part of the design but not built yet.

![Class diagram, iteration 1](oop_assets/class_diagram_iteration_1.png)

##### What changed from iteration 0

- **Group is an abstract class with two subclasses (generalization).** **ChallengeGroup** (competitive: a period, a win metric and a goal) and **BookClub** (cooperative: rounds and polls) both inherit the name, description, members and admin rules from **Group**. Group also owns what both kinds share: the **Membership** list (with a role, admin or member), the **GroupInvite**s and the **ChatMessage**s.
- **Membership** replaces the direct link between User and Challenge, because a member now has a role and a join date.
- **The leaderboard is a derived attribute** (`/standings`), not a stored class. The challenge works it out from its members' reading sessions when it is read, so Leaderboard and LeaderboardEntry are gone. A book club's `/memberProgress` is derived the same way from reading statuses.
- **ReadingStatus (new)** is a reader's entry for one book in their library, with the current page. Its status uses the **State pattern**: the abstract **ReadingState** with the subclasses NotStarted, InProgress, Finished and DidNotFinish, each deciding which changes are allowed. The current page moved here from ReadingSession, which now only stores the time read.
- **BookClub** is composed of **Round**s (each with a book and a deadline) and **BookPoll**s, which are composed of **Proposal**s and **Vote**s.
- **Friendship (new)** links two users, the requester and the addressee. Groups use it to check that invites go only to friends.
- **ChatMessage** now has a kind (text or system), so the group can post messages such as "X joined the group".
- **Streak, Achievement and Notification were removed** from the model: streaks will be worked out from reading sessions when read ([infra.md](architecture/infra.md)), and Badge and Review stay as «planned».

#### 2.2.3. Iteration 2

The domain model at the end of iteration 2 (`iter-2`), following the [iteration 2 component diagram](#33-iteration-2). Classes marked «planned» are part of the design but not built yet.

![Class diagram, iteration 2](oop_assets/class_diagram_iteration_2.png)

##### What changed from iteration 1

- **Library organisation (new).** A reader owns **Folder**s (private, name unique ignoring case, a book can be in several) and **Tag**s (free text, lower case, created on first use and deleted when no book has them). Both can only hold books that are already in the reader's library.
- **Review is built.** It leaves the «planned» list: a **Rating** from 1 to 5 plus an optional **ReviewComment**, one review per reader and book, allowed only when the book's `ReadingState` has `allowsReview` (In progress, Finished, Did not finish).
- **Book has Authors and an outside catalogue.** `Book` is linked to one or more **Author**s (unique ignoring case and accents). The **BookCatalog** interface, with the **OpenLibraryCatalog** adapter, is how books missing from our database are found and imported by ISBN-13.
- **ReadingStatus has dates.** `startedOn` and `finishedOn` are stored, and `setDates` edits them.
- **User has a streak.** `currentStreak`, `longestStreak` and `lastReadDate`, updated by `recordReadingDay`. A finished session of 5+ counted minutes, or 5+ pages of progress on a book in progress, or finishing a book counts as a reading day (the two dashed links from ReadingSession and ReadingStatus to User).
- **Group can be left.** `requireCanLeave` keeps the admin from leaving while others remain. `Group` also stores its `kind` (challenge or book club).
- **Domain events (Observer).** **SessionCompleted** is published when a session finishes and **MemberJoined** when an invite is accepted. SessionCompleted has no listener yet.
- **Badges (planned).** **Badge**, **BadgeAward** and a **BadgeRule** per badge (ThousandMinutes, WeekWarrior and Marathon first) react to SessionCompleted, MemberJoined and the new planned event **StreakExtended**, and publish **BadgeEarned**. This is the decision of the [change analysis](#42-scenario-2--adding-reader-badges-iteration-2).

#### 2.2.4. Iteration 3

The domain model at the end of iteration 3 (`iter-3`), following the [iteration 3 component diagram](#34-iteration-3). It is the [iteration 2 model](#223-iteration-2) plus the behaviour added during the sprint; no new aggregate was needed.

![Class diagram, iteration 3](oop_assets/class_diagram_iteration_3.png)

##### What changed from iteration 2

- **ChatMessage records edits (new).** A text message now stores `editedAt` and exposes `editBy(userId, body, now)`. Only the author may edit, and a system or deleted message cannot be edited; the admin's extra power stays delete, not rewrite. The body is now mutable through the entity, so the rule lives in one place instead of the route or service.
- **GroupRoster is the shared membership read model.** The pending-invite list (`GET /groups/:id/invites`) and the group membership service use the same small view of a group (id, name, kind, admin, members). This keeps invites and membership changes from loading the whole `ChallengeGroup` or `BookClub` aggregate; the chat has its own smaller `GroupMembership` port because it only needs the reader's role. The abstract `Group` in the diagram is still the target shared model; in code membership is duplicated (see [6.3](#63-duplicated-code-group-membership)).
- **The leaderboard Strategy is part of the model.** `ScoreStrategy` with `CountedMinutesScore` makes the win metric an interchangeable algorithm ([5.4](#54-scoring-the-challenge-leaderboard-strategy)); `WinMetric` names the variant.
- **Profile visibility is a Specification.** `CanViewProfile` answers "may this reader see that profile?" for both the profile page and a profile's reviews, replacing the duplicated rule ([6.4](#64-duplicated-code-profile-visibility-fixed)).
- **No new aggregates.** Continuing a reading session, adding a book from the library and listing pending invites are application-service behaviour on the existing `ReadingSession`, `ReadingStatus`, `Book` and `GroupInvite` classes.

#### 2.2.5. Iteration 4

The domain model at the end of iteration 4 ([Mermaid source](oop_assets/class_diagram_iteration_4.md)).

![Class diagram, iteration 4](oop_assets/class_diagram_iteration_4.png)

##### What changed from iteration 3

- **ReadingStreak is its own class.** The streak moved out of `User`. It counts a reading day when it hears that a session finished or that the reader made progress, so the reading code no longer knows the streak rules.
- **Groups share a membership list instead of a base class.** `ChallengeGroup` and `BookClub` both hold a `MembershipList` with the member and admin rules. Groups can now be public or invite only, and have a cover picture.
- **Challenges can be won on minutes, pages or books.** Each one is a scoring strategy. Books a reader added themselves count once the admin approves them (`GroupBookRequest`).
- **Challenge and round dates share one class**, `DatePeriod`.
- **More events.** Finishing a session also moves the book to the page where the reader stopped, and a book is marked finished when the last page is reached. Creating a challenge, starting a round or opening a vote posts a message in the group chat.
- **Users have a bio and a profile photo**, and can make their profile public or private.
- **Books have genres and subjects**, used by the For you recommendations.
- **Pictures** (chat, group covers, book covers, profile photos) are uploaded straight to storage.
- **Moderation of books added by hand (new).** A book a reader adds by hand has a `ModerationState` (pending review, flagged, checks passed, approved, rejected). Saving it publishes `BookAddedManually`, and a `ModerationChain` runs two automatic checks (duplicate title, ISBN against Open Library). Only a platform admin approves or rejects it.
- **Friends' activity feed.** It lists the reviews and finished books of a reader's friends. It is a query over existing data, not a new class with its own table.

## 3. High-level architecture

### 3.1. Iteration 0

![Component diagram, iteration 0](oop_assets/component_diagram_iteration_0.png)

The first design, made in the first week of the project, before any code was written.

| Component | Responsibility |
|---|---|
| **App frontend** | The web app the reader uses. It calls the Authentication service on the login page and the backend services for everything else. |
| **Authentication service** | An external service, Supabase Auth. It creates user accounts, logs users in and authenticates every route that needs a signed-in user. |
| **Database** | One central PostgreSQL database hosted on Supabase. It holds the authentication tables and the application tables. |
| **Books management service** | CRUD for books: get a book from the external book API or the database, create a book when it is not in either (any reader), and update or delete book metadata (admin only). |
| **Search engine service** | Looks up books and user profiles. A result opens the book's details or the user's profile. Book searches go through the Books management service. |
| **Feedback service** | Saves book reviews, comments and labels. |
| **Challenge management service** | Creates reading challenges: friendly competitions where friends see who reads more within a time window. Each challenge has a group chat. |
| **Chat service** | Stores each group's message history. Photos and videos are uploaded to object storage (a bucket), and their link is saved with the message. |
| **Reading session service** | Times a reading session for the book the reader chose. When a session ends, it triggers the leaderboard update. |
| **Leaderboard sync service** | Recalculates the challenge leaderboard: the total minutes each member has read since the challenge started. |
| **Gamification component** | Takes the minutes of each reading session, records the days the reader read, and keeps the streaks, achievements and challenges won. |
| **Notification service** | Sends notifications for every component that needs one: joining a challenge, a leaderboard change, a broken streak or a completed achievement. |

### 3.2. Iteration 1

![Component diagram, iteration 1](oop_assets/component_diagram_iteration_1.png)

The design updated to what was learned while building the first release (`iter-1`).

#### What changed from iteration 0

- **Auth middleware (new).** The backend now has one entry point for authentication. Every HTTP request carries the reader's Supabase token (JWT). The middleware verifies it with Supabase's public keys (JWKS) and loads the reader's profile from the Users management service before the request reaches any other service. The frontend still signs up and logs in directly with Supabase Auth.
- **Users management service (new).** Owns the reader's profile: creating it after sign-up (username, display name, timezone), reading and updating it, and later the reader's stats and badges. Supabase Auth only knows the email and password; everything else about the user lives in our own `users` table, which uses the same id as the Supabase account.
- **Social links service (new).** Owns friendships: friend requests and each reader's list of friends. Groups use it to check that a reader only invites friends.
- **Group management service (new).** Holds what reading challenges and book clubs have in common: members, admins and invites. When an invite is accepted, the new member joins the group, the chat posts "X joined the group", and in a book club the current book is added to the member's library.
- **Book club service (new).** A second kind of group. A challenge is competitive: friends race to read the most. A book club is cooperative: everyone reads the same book. The club works in rounds, each with a book and a deadline, and members choose the next book with a poll (propose a book, then vote). The club page shows each member's progress on the current book.
- **Challenge management → Book challenge service.** Now only handles reading challenges: dates, the win metric, the goal and the leaderboard. Book clubs moved to their own service, and membership and invites moved to Group management.
- **Leaderboard sync service removed.** Nothing is recalculated when a session ends. The Book challenge service works out the leaderboard from the members' reading sessions each time someone opens the challenge, and the Book club service does the same for member progress. There is no stored leaderboard to keep in sync.
- **Search engine service removed.** Book search is part of the Books management service. User search will belong to the Users management service.
- **Books management service** also keeps each reader's library: the reading status of each book (not started, in progress, finished or did not finish) and the current page.
- **Chat service** is shared by both kinds of group. Messages are sent and loaded over HTTP, and new messages are pushed live to members who have the group open (Socket.IO). Group management, Book club and Book challenge post system messages in it, such as "X joined the group".
- **Reading session service** is shared too. It only stores when a session started and ended and how long it lasted, timed on the server so a session survives a closed tab. Book club and Book challenge read these sessions to rank or follow their members.
- **Gamification and Notification** are not in this diagram yet. Following the decision in [infra.md](architecture/infra.md), streaks and stats will be worked out from the reading sessions when they are read, not stored and updated by a background job.

### 3.3. Iteration 2

![Component diagram, iteration 2](oop_assets/component_diagram_iteration_2.png)

The architecture at the end of iteration 2. It keeps the simple style of the [iteration 1 component diagram](#32-iteration-1) and adds the new services, shown in green. All services in the diagram are built.

#### What changed from iteration 1

- **Search engine service (new).** One place to search: it finds books through Books management and users through Users management.
- **Explore service (new).** Trending and most-read books, built from Books management and the reading sessions.
- **Statistics service (new).** Reading stats, streaks, badges and achievements. It reads the reading sessions and saves the results on the user.
- **Library organisation service (new).** Folders and tags to organise the books in a reader's library.
- **Open Library API (new, external).** Books management asks it for books that are not in our database.
- **Every service is reached through the auth middleware.** In iteration 1 only three services had an arrow from it; now every service the frontend calls has one.
- **Feedback depends on Books management, not the other way round.** A review is about a book, so the Feedback service asks Books management for the book and stores the reviews itself. In iteration 1 the arrow pointed from Books management to Feedback.
- **Arrows follow UML 2.** Every link is a dependency: a dashed arrow from the component that uses something to the component it uses.
- The rest of the iteration 1 services and links are unchanged.

#### Why we moved from draw.io to Mermaid

The iteration 0 and 1 component diagrams were drawn in draw.io. From iteration 2 the diagram is written in Mermaid and the PNG is generated from it. Mermaid is text, so it is easier to change, and a change shows up as a normal diff in a pull request, which makes it easier to review. The layout is done automatically, so adding a service does not mean moving boxes by hand.

### 3.4. Iteration 3

![Component diagram, iteration 3](oop_assets/component_diagram_iteration_3.png)

The architecture at the end of iteration 3. It keeps the iteration 2 components and shows the responsibilities added during the sprint in green.

#### What changed from iteration 2

- **Group invite service (shown separately).** Invites were part of Group management in iteration 2; the diagram now shows the invite feature on its own because iteration 3 added the admin's pending-invite list. It sends invites, lists the pending ones for a group, and accepts or declines them. It asks Social links whether the two readers are friends and Users for the invitee's profile, and it publishes `MemberJoined` when an invite is accepted.
- **Group membership service (renamed).** The old Group management service now only covers membership changes that work on any group, such as leaving a group; it uses the shared `GroupRoster`.
- **Chat service (changed).** Besides sending and loading messages, it edits and soft-deletes them, and pushes `message:edited` and `message:deleted` over Socket.IO. The rules stay in `ChatMessage`; the service stores first and then notifies (ADR-0006).
- **Reading session service (changed).** It restores the reader's active session when the timer opens, so a refresh or a second tab continues the same session instead of starting a new one. Starting on the same book resumes; starting on another book while one runs is rejected.
- **Books management service (changed).** It also adds a book from the library page, using the same book and reading-status rules as search.
- **The frontend still reaches every service through the auth middleware.** The new invite list and chat actions use the same protected routes as the rest.

### 3.5. Iteration 4

![Component diagram, iteration 4](oop_assets/component_diagram_iteration_4.png)

The architecture at the end of iteration 4 ([Mermaid source](oop_assets/component_diagram_iteration_4.md)). Each coloured box is a bounded context, the same as the folders of the backend. Every request passes through the auth middleware, so all contexts sit inside it. All links are UML dependencies (dashed arrows); the ones labelled «event» are domain events. Green components are new or changed. Every service stores its data in the database; those arrows are left out to keep the diagram readable.

#### What changed from iteration 3

- **Services are grouped by bounded context**: Book, Reading, Library, Review, Groups, Social, Explore, Statistics, User and Image upload.
- **Reading status is its own service.** It was part of Books management.
- **The streak moved to Statistics.** It listens to the reading events instead of being called by them.
- **The chat announces group events.** Challenges and book clubs publish an event, and the chat writes the message.
- **Book moderation (new).** It listens to `BookAddedManually`, runs the automatic checks and gives platform admins a queue to approve or reject books added by hand.
- **New services:** Image uploads, Friends reading now, Friends' activity feed, For you recommendations and Book requests.
- **Book catalogue.** Open Library results are cached.
- **The Search engine service is removed.** Book search is in Books management and user search in Users management.

## 4. Future change scenarios: coupling, cohesion, and design decisions

### 4.1. Scenario 1 — Adding book clubs (Iteration 1)

Full analysis: [`change_analysis_iteration_1.md`](oop_assets/change_analysis_iteration_1.md).

#### Change scenario and design context

At the start of iteration 1 the only kind of group was the reading challenge, where friends compete to read the most. The product also needed **book clubs**, where members read the same book together in rounds, propose and vote for the next book, and follow each other's progress. The question was how to add them without breaking challenges and without copying code.

#### Coupling and cohesion analysis

Using the Balanced Coupling model (strength, distance, volatility), splitting the old Challenge Management module made the links between modules **weaker**: book clubs share only the small, stable membership classes, the chat is reached through one method (`postSystem`), Reading session no longer triggers the leaderboard, and joining a group became a small `MemberJoined` event. Cohesion went up, because each module now holds one kind of rule. The one weak point was the "which minutes count" rule, repeated in three modules; it was moved back into Reading session with `ReadingActivityQuery.countedMinutes` ([PR #128](https://github.com/MESW-LES-2627/les-project-group-6/pull/128)).

#### Alternatives, decision, and consequences

**Decision:** a small shared `Group` module and one module per kind of group (`ChallengeGroup`, `BookClub`); in the class diagram `Group` is an abstract class with two subclasses. Rejected: copying the challenge code (every membership rule changes twice), one class with a `type` flag (rules of both kinds mixed), and Book club depending on Challenge group (clubs break when challenges change). **Consequence:** a third kind of group is a new module, not an edit to the old ones (open/closed); challenges did not change when clubs were added (PR #112).

### 4.2. Scenario 2 — Adding reader badges (Iteration 2)

Full analysis: [`change_anaysis_iteration_2.md`](oop_assets/change_anaysis_iteration_2.md).

#### Change scenario and design context

Readers will earn **badges** for reading achievements (F-GAM-01), starting with Thousand Minutes (1000 minutes read), Week Warrior (7-day streak) and Marathon (one 3-hour session), and later get a notification and a feed entry when they earn one. To award them, the new code needs information from four existing modules: reading sessions, reading status, the streak (in Users) and groups.

#### Coupling and cohesion analysis

Copying the streak approach (each module calls Badges directly) would make four modules depend on the part that changes most. Letting Badges **listen to events** removes those links: the other modules only publish small events (`SessionCompleted`, `MemberJoined` and a new `StreakExtended`) that rarely change, and everything about badges lives in one cohesive module. What does not improve is the streak itself: Reading session and Reading status still know its rules (see [6.1](#61-shotgun-surgery-the-streak-rules)).

#### Alternatives, decision, and consequences

| Option | Verdict |
|---|---|
| A. Copy the streak approach (direct calls) | Rejected: cheapest today, most expensive as soon as a badge needs a new trigger |
| B. Calculate badges when the profile is opened | Fallback: simple, but no "earned on" moment for notifications and the feed |
| **C. Badges listen to events** | **Chosen**: one new event, reuses the Observer already used for groups |
| D. A message queue | Rejected: a whole new piece of infrastructure for six badges |

**Consequences:** a new badge is one new rule; existing modules do not change; notifications and the feed listen to `BadgeEarned`. The cost is one more module and table, more setup code, and a guard so a badge error never breaks the reader's action. In the [iteration 2 architecture](#33-iteration-2) badges belong to the Statistics service.

## 5. Existing design pattern instances

### 5.1. Reading status transitions — State

#### Problem in context

A book in a reader's library is Not started, In progress, Finished or Did not finish. Each status allows different changes (only an in-progress book tracks pages, only some statuses allow a review), and a chain of `if`/`switch` on a status string would repeat these rules in every method.

#### The pattern: selection and implementation

**Pattern and rationale.** State: each status is a class that decides which transitions and actions it allows, so `ReadingStatus` just delegates to its current state.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Context | [`ReadingStatus`](../apps/backend/src/features/reading/status/reading-status.ts) | Holds the current `state` and delegates `startReading`, `finish`, `abandon`, progress updates to it |
| State | [`ReadingState`](../apps/backend/src/features/reading/status/reading-state.ts) (abstract) | Declares the transitions and the flags `tracksProgress` and `allowsReview` |
| Concrete states | `NotStarted`, `InProgress`, `Finished`, `DidNotFinish` in [`reading-state.ts`](../apps/backend/src/features/reading/status/reading-state.ts) | Each returns the next state or throws `InvalidReadingTransitionError` |

**Second instance (iteration 4): book moderation.** A book added by hand has a [`ModerationState`](../apps/backend/src/features/book/moderation/moderation-state.ts): `PendingReview`, `Flagged`, `ChecksPassed`, `Approved` or `Rejected`. Each state says which changes it allows (only a pending book can be flagged or passed by the checks, only an admin approves or rejects) and whether other readers can see the book (`isPublic`). The base class rejects every change, and each state allows only its own.

**Illustration:** the `ReadingStatus` and `ReadingState` classes in the [iteration 2 class diagram](#223-iteration-2), and `ModerationState` in the [iteration 4 class diagram](#225-iteration-4).

#### Consequences and alternatives

A new status is one new class; invalid transitions are rejected in one place. The cost is more classes than a single enum. A status enum with a transition table was the alternative, simpler but it spreads the per-status flags around.

### 5.2. Reacting to domain events — Observer

#### Problem in context

When a member joins a group, the chat announces them and a book club adds its round book to their library. When an admin creates a group, starts a round or opens a vote, the chat posts a system message, and in-app notifications (F-NOT-01) and the group activity feed (F-SOC-03) are planned to react to the same moments. When a reader adds a book by hand, the automatic moderation checks run. The invite, the group use cases and the session should not know who reacts.

#### The pattern: selection and implementation

**Pattern and rationale.** Observer: the subject keeps a list of listeners and notifies them with a small event; new reactions are added without changing the subject.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Subject | [`GroupInviteService`](../apps/backend/src/features/groups/invite/group-invite-service.ts), [`ChallengeGroupService`](../apps/backend/src/features/groups/challenge/challenge-group-service.ts), [`BookClubService`](../apps/backend/src/features/groups/book-club/book-club-service.ts), [`BookPollService`](../apps/backend/src/features/groups/book-club/book-poll-service.ts), [`ReadingSessionService`](../apps/backend/src/features/reading/session/reading-session-service.ts), [`ReadingStatusService`](../apps/backend/src/features/reading/status/reading-status-service.ts), [`BookService`](../apps/backend/src/features/book/book-service.ts) | Notify every listener after an invite is accepted, a group is created, a round starts, a vote opens, a session finishes, a library entry is saved or a book is added by hand |
| Event | `MemberJoined` in [`group.ts`](../apps/backend/src/features/groups/group/group.ts), `GroupEvent` (`challenge-created`, `club-started`, `round-started`, `voting-opened`) in [`group-events.ts`](../apps/backend/src/features/groups/group/group-events.ts), `SessionCompleted` in [`reading-session-service.ts`](../apps/backend/src/features/reading/session/reading-session-service.ts), `ProgressRecorded` in [`reading-status.ts`](../apps/backend/src/features/reading/status/reading-status.ts), `BookAddedManually` in [`book-events.ts`](../apps/backend/src/features/book/book-events.ts) | Plain values: ids, dates and the entry before and after |
| Observer | `MemberJoinedListener`, `GroupEventListener`, `SessionCompletedListener`, `ProgressRecordedListener`, `BookAddedManuallyListener` | One method each: `memberJoined(event)`, `groupChanged(event)`, `sessionCompleted(event)`, `progressRecorded(event)`, `bookAddedManually(event)` |
| Concrete observers | [`JoinAnnouncer`](../apps/backend/src/features/groups/chat/join-announcer.ts), [`GroupAnnouncer`](../apps/backend/src/features/groups/chat/group-announcer.ts), [`BookClubService`](../apps/backend/src/features/groups/book-club/book-club-service.ts), [`ReadingStatusService`](../apps/backend/src/features/reading/status/reading-status-service.ts), [`StreakService`](../apps/backend/src/features/statistics/streak-service.ts), [`PreModerationListener`](../apps/backend/src/features/book/moderation/pre-moderation-listener.ts) | Post "X joined the group"; post the system message of each group event (iteration 4, the wording moved out of the group services); add the round book to the new member's library; move the library entry to the page a session ended on (`SessionCompleted` now carries `endPage`, iteration 4); count the day for the streak (iteration 4, [6.1](#61-shotgun-surgery-the-streak-rules)); run the moderation checks on a book added by hand (iteration 4, [5.8](#58-checking-books-added-by-hand--chain-of-responsibility)) |
| Wiring | [`ApiBuilder`](../apps/backend/src/api/api-builder.ts) | Builds the listener lists when the app starts |

**Illustration:** the dotted event arrows in the [iteration 2 class diagram](#223-iteration-2).

#### Consequences and alternatives

Subjects do not depend on their observers, which is what makes the badges decision ([4.2](#42-scenario-2--adding-reader-badges-iteration-2)) cheap. Listeners run in the same request, so a failing listener must be guarded, and the wiring is manual. Direct calls were the alternative; the streak used them until iteration 4 ([6.1](#61-shotgun-surgery-the-streak-rules)), and the group services called the chat's `postSystem` with their own sentences until iteration 4 too. With `GroupEvent`, a notification listener for F-NOT-01 is one new class registered in `ApiBuilder.withGroups()`; the group services do not change. The events are a single union with a `kind` so one listener interface covers them; the announcer's `switch` on `kind` is the price, kept in the presentation side.

### 5.3. Finding books outside our database — Adapter (port)

#### Problem in context

When a search finds few local books, the backend asks Open Library. Its JSON format and HTTP details should not leak into the book use cases, and tests should run without the network.

#### The pattern: selection and implementation

**Pattern and rationale.** Adapter behind a port: the book service depends on a small `BookCatalog` interface; an adapter translates Open Library's API to it.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Target (port) | [`BookCatalog`](../apps/backend/src/features/book/book-catalog.ts) | `search(query, limit)` returns `CatalogBook[]` |
| Adapter | [`OpenLibraryCatalog`](../apps/backend/src/features/book/open-library-catalog.ts) | Calls Open Library, maps its documents to `CatalogBook`, 3 s timeout; [`CachedBookCatalog`](../apps/backend/src/features/book/cached-book-catalog.ts) wraps it with a 1 h cache (Decorator) |
| Adaptee | Open Library search API | External HTTP service |
| Client | [`BookService`](../apps/backend/src/features/book/book-service.ts) | Uses the catalogue only when fewer than 5 local results are found; works without one in tests |

**Illustration:** `BookCatalog` and `OpenLibraryCatalog` in the [iteration 2 class diagram](#223-iteration-2).

#### Consequences and alternatives

Another catalogue (for example Google Books) is one new adapter; the service and its tests do not change. Calling Open Library directly from the service was simpler but would tie the use case to one external API.

**Decorator on the same port (iteration 4).** The 1 h cache used to live inside `OpenLibraryCatalog`, mixing HTTP and caching. [`CachedBookCatalog`](../apps/backend/src/features/book/cached-book-catalog.ts) now implements `BookCatalog`, wraps any other catalogue and answers repeated searches and ISBN lookups from the cache. The adapter only talks to Open Library, and a new catalogue gets the cache for free. Empty answers and `unavailable` lookups are not cached, so a catalogue that was down is asked again.

### 5.4. Scoring the challenge leaderboard (Strategy)

#### Problem in context

A challenge can be won on minutes, pages or books (`WIN_METRICS` in [`challenge-group.ts`](../apps/backend/src/features/groups/challenge/challenge-group.ts)). Minutes came first (iteration 3); pages and books followed in iteration 4, and a streak metric was cut to the extras. A single `scoreFor(metric)` method with a `switch` would put every metric's query in one class and force edits there whenever a metric is added.

#### The pattern: selection and implementation

**Pattern and rationale.** Strategy: each win metric is an interchangeable scoring algorithm behind one small interface; `StandingsQuery` picks the strategy for the challenge's metric and does not know how the score is calculated.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Strategy | [`ScoreStrategy`](../apps/backend/src/features/groups/challenge/standings-query.ts) | One method, `byBook(group, memberIds)`, returning each member's per-book score |
| Concrete strategy | [`CountedMinutesScore`, `PagesReadScore`, `BooksFinishedScore`](../apps/backend/src/features/groups/challenge/standings-query.ts) | Counted minutes and pages of sessions through `ReadingActivityQuery`, finished books through `ReadingProgressQuery`; the shared per-member, per-book skeleton is the Template Method `PerBookScore` |
| Context | [`StandingsQuery`](../apps/backend/src/features/groups/challenge/standings-query.ts) | Receives the strategies (built by the factory of [5.5](#55-creating-the-scoring-strategies--factory-method)) and looks up `strategies[winMetric]` |
| Variant key | [`WinMetric`](../apps/backend/src/features/groups/challenge/challenge-group.ts) | `minutes`, `pages`, `books`; validates the metric coming from the API |

**Illustration:** `ScoreStrategy` and `CountedMinutesScore` in the [iteration 3 class diagram](#224-iteration-3).

#### Consequences and alternatives

A new metric is one new class registered in the factory; `StandingsQuery` and the leaderboard view do not change. The cost is one interface and a map, which paid off when pages and books were added. The alternative, a `switch` on the metric inside `StandingsQuery`, is shorter now but becomes the place every metric edits, which is exactly the open/closed problem the State pattern avoids for reading statuses.

### 5.5. Creating the scoring strategies — Factory Method

#### Problem in context

Each scoring strategy of [5.4](#54-scoring-the-challenge-leaderboard-strategy) reads through a Reading port (`ReadingActivityQuery` or `ReadingProgressQuery`). Until iteration 4, `StandingsQuery` built its own strategies and each strategy defaulted to `new DrizzleReadingActivityQuery(db)` (and [`ClubProgressQuery`](../apps/backend/src/features/groups/book-club/club-progress-query.ts) did the same). The Groups context chose Reading's database implementation, `server.ts` built a second copy of the same queries for the Reading routes, and a test could not give a strategy a fake port.

#### The pattern: selection and implementation

**Pattern and rationale.** Factory Method, in its static form ([refactoring.guru](https://refactoring.guru/design-patterns/factory-method)): one creation function owns the knowledge of which strategy serves which metric and what each one needs. The composition root passes in the Reading ports it chose; the Groups classes only see the interfaces.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Creator | [`createScoreStrategies(db, sources)`](../apps/backend/src/features/groups/challenge/standings-query.ts) | Returns a `Record<WinMetricType, ScoreStrategy>`; the `Record` type makes the compiler ask for a strategy for every metric |
| Product | `ScoreStrategy` | The interface `StandingsQuery` uses |
| Concrete products | `CountedMinutesScore`, `PagesReadScore`, `BooksFinishedScore` | Take their port in the constructor; no defaults |
| Inputs | `ReadingSources` (`activity`, `progress`) | The Reading ports, built once in [`server.ts`](../apps/backend/src/server.ts) and shared with the Reading routes and `ClubProgressQuery` |

#### Consequences and alternatives

The Groups context no longer imports any `Drizzle*` class from Reading, only its ports, and an integration test builds the leaderboard with a fake `ReadingActivityQuery` ([`standings-query.test.ts`](../apps/backend/tests/integration/standings-query.test.ts)). Callers must now pass the strategies: tests use the helpers in [`reading-queries.ts`](../apps/backend/tests/helpers/reading-queries.ts). Rejected: an Abstract Factory for the whole Drizzle/in-memory family (the `ApiBuilder` dependencies already let tests swap one piece at a time) and keeping the default parameters (they hid which implementation was used).

### 5.6. One entry point for the backend API in the frontend — Facade

#### Problem in context

Until iteration 4, `apps/frontend/src/services/api.ts` was a single 1,725-line module with 138 exports: the HTTP core (token, timeout, `401` handling, `ApiError`), the endpoints of every feature and the mapping of API answers to screen types. It is imported by 73 files and mocked by 31 test files. A change to how a challenge card reads touched the same file as the authentication headers, and anyone editing it saw every feature at once.

#### The pattern: selection and implementation

**Pattern and rationale.** Facade ([refactoring.guru](https://refactoring.guru/design-patterns/facade)): the subsystem is split by feature, and one simple entry point stays in front of it. Callers keep importing `@/services/api` and do not know how the client is organised.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Facade | [`services/api.ts`](../apps/frontend/src/services/api.ts) | Only re-exports; keeps the export list it had before the split |
| Subsystem classes | [`services/api/`](../apps/frontend/src/services/api/) `account`, `library`, `reading-sessions`, `groups`, `book-clubs`, `chat`, `uploads`, `books`, `reviews`, `social`, `health` | One module per feature: its endpoints, API types and mappers |
| Shared core | [`services/api/http.ts`](../apps/frontend/src/services/api/http.ts) | `apiFetch`, `ensureOk`, `getJson`, `sendJson`; not re-exported by the facade, so views cannot bypass the feature functions |
| Clients | Views, components, the session store | Unchanged imports from `@/services/api` |

#### Consequences and alternatives

A feature's endpoints change in one small file, and the HTTP core changes in one place that the views cannot reach. No caller and no test mock changed, which is the evidence that the facade hides the split. The cost is twelve files instead of one, and a re-export list to keep in step when a feature module is added. Rejected: making views import the feature modules directly (73 imports and 31 mocks to change for no behaviour gain) and one class per feature (the module functions already group them; classes would add `new` calls without state).

### 5.7. Assembling the API one context at a time — Builder

#### Problem in context

`apiRouter()` was one 250-line function. It read 33 optional dependencies and mounted each feature behind an `if` over the repositories it needed. Shared parts (the streak service, the chat, image uploads) were built early and used much later, so moving a block could break another feature or make a route public by mistake.

#### The pattern: selection and implementation

**Pattern and rationale.** Builder ([refactoring.guru](https://refactoring.guru/design-patterns/builder)): the router is built step by step, one step per bounded context, and `build()` returns the finished product.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Builder | [`ApiBuilder`](../apps/backend/src/api/api-builder.ts) | Builds the shared parts once in its constructor; `withHealth`, `withAccount`, `withBooks`, `withReading`, `withChat`, `withGroups`, `withSocial`, `withLibrary`, `withExplore` each mount one context, only if its dependencies were given |
| Product | Express `Router` from `build()` | Public routes first, then the authentication guard in front of every other route |
| Director | [`apiRouter(deps)`](../apps/backend/src/api/router.ts) | Calls every step in order for the full API; tests call only the steps they need |

#### Consequences and alternatives

A new context is one new `with...()` step, and the order of the steps no longer decides what is public. Tests build a small API with only the contexts they check ([`api-builder.test.ts`](../apps/backend/tests/unit/api-builder.test.ts)). The cost is one more class to read before the routes. Rejected: a DI container (a new library for wiring that fits in one class) and keeping the single function (every new feature made it longer).

### 5.8. Checking books added by hand — Chain of Responsibility

#### Problem in context

A reader can add a book that no catalogue knows (F-BOOK-02). Before other readers can see it, a platform admin approves it (#180, #181). Automatic checks help the admin: is it a duplicate of a book we already have, and does its ISBN belong to a different book? The checks must run in a fixed order, cheap ones first, and adding a check should not change the others. See [ADR-0007](architecture/adr/0007-moderation-of-manually-added-books.md).

#### The pattern: selection and implementation

**Pattern and rationale.** Chain of Responsibility ([refactoring.guru](https://refactoring.guru/design-patterns/chain-of-responsibility)): each check is a handler; the chain passes the book along until a check does not pass.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Handler | [`ModerationCheck`](../apps/backend/src/features/book/moderation/moderation-chain.ts) | `check(book)` returns `pass`, `flag` with a reason, or `unknown` when a service is down |
| Concrete handlers | [`DuplicateTitleCheck`](../apps/backend/src/features/book/moderation/duplicate-title-check.ts), [`IsbnCatalogCheck`](../apps/backend/src/features/book/moderation/isbn-catalog-check.ts) | A similar title by the same author already exists; the ISBN belongs to a clearly different book in Open Library |
| Chain | [`ModerationChain`](../apps/backend/src/features/book/moderation/moderation-chain.ts) | Runs the list in order and stops at the first result that is not `pass`; a check that throws counts as `unknown` |
| Client | [`PreModerationListener`](../apps/backend/src/features/book/moderation/pre-moderation-listener.ts) | Runs the chain after `BookAddedManually` (Observer) and moves the book's `ModerationState` to flagged or checks passed |

#### Consequences and alternatives

A new check is one class added to the list in `ApiBuilder.withBooks()`; the other checks do not change. The checks only flag: the final decision stays with an admin, so a wrong flag costs a review, not a lost book. The chain is a list instead of handlers linked to each other, which is simpler to reorder. Rejected: one method with every check in a row (grows with each check), using the chain for the whole "checks then admin" flow (the admin acts later from a queue, not in the same call), and an AI check (no paid AI service in a university project; see the ADR amendment).

## 6. Existing code smells and possible refactorings

### 6.1. Shotgun surgery: the streak rules

**Location and evidence (before).** What counts as a reading day lives in [`streak-rules.ts`](../apps/backend/src/features/statistics/streak-rules.ts), but [`ReadingStatusService`](../apps/backend/src/features/reading/status/reading-status-service.ts) imports `progressCountsForStreak` and calls `StreakService.recordReadToday` directly, and [`ReadingSessionService`](../apps/backend/src/features/reading/session/reading-session-service.ts) calls `StreakService.recordSession` after every finished session. Since iteration 3 (#193) the session rule (5+ counted minutes in a day, summed over sessions) is applied inside `StreakService`, so Reading session no longer knows the rule, only that the streak must hear about each session.

**Design consequences.** A change to the streak (for example the planned "streak freeze") touches Users, Reading session and Reading status. The links are strong, between far-apart modules, and about rules that change often: the unbalanced links in the [change analysis of iteration 2](#42-scenario-2--adding-reader-badges-iteration-2). The Users module also mixes stable profile data with the volatile streak.

**Possible refactoring.** Move the streak into its own module that listens to `SessionCompleted` and a progress event (Observer, as for badges), so Reading session and Reading status no longer know the rules.

**Implementation status (if applicable).** Done in iteration 4, in two steps. First, the streak became its own `ReadingStreak` aggregate in the Statistics context ([`reading-streak.ts`](../apps/backend/src/features/statistics/reading-streak.ts)) with its own [`IStreakRepository`](../apps/backend/src/features/statistics/streak-repository.ts), so `User` holds no streak state and saving a profile can no longer overwrite the streak (the data stays in the streak columns of `users`, so no migration). Second, the direct calls were replaced by the Observer of [5.2](#52-reacting-to-domain-events--observer): `ReadingStatusService` publishes a `ProgressRecorded` event (the entry before and after the change) and `ReadingSessionService` publishes `SessionCompleted`; [`StreakService`](../apps/backend/src/features/statistics/streak-service.ts) implements both listeners and applies `progressCountsForStreak` and the 5-minute rule itself. Reading status and Reading session no longer import anything from Statistics, so a change such as the planned streak freeze touches only `statistics/`. The trade-off: the router must remember to register the streak, and a reader of `ReadingStatusService` no longer sees the streak in the code path. See the [iteration 4 log](iterations/4/log.md#2026-12-14-code-smells-fixed-streak-periods-membership-friendship-usernames).

### 6.2. Duplicated code: challenge and round periods

**Location and evidence (before).** [`ChallengePeriod`](../apps/backend/src/features/groups/challenge/challenge-group.ts) and [`RoundPeriod`](../apps/backend/src/features/groups/book-club/book-club.ts) both parse a start and an end day, reject an end before the start, cap the length at 365 days, and expose `startsAt` and `endsAt` as half-open ranges. The two implementations differ only in the field names (`endDate` vs `deadline`) and the error type.

**Design consequences.** A change to the date rules (for example a timezone, a maximum length or a leap-day rule) has to be made twice. The two aggregates are far apart and the rules change together, so this is duplicated knowledge rather than a deliberate copy.

**Possible refactoring.** Extract a `DatePeriod` value object (start day, end day, `days`, `startsAt`, `endsAt`, validation) and let `ChallengePeriod` and `RoundPeriod` be thin named wrappers or type aliases. The challenge and round code keeps its own error messages by passing the label. Not done in iteration 3; it is a small, low-risk follow-up.

**Implementation status (if applicable).** Done in iteration 4. [`DatePeriod`](../apps/backend/src/utils/date-period.ts) in the shared kernel holds the rules once (valid ISO days, end not before start, a maximum length, `startsAt`, `endsAt`, `daysLeft`), configured by a small `DatePeriodRules` object (maximum days, the words used in messages and the error class). `ChallengePeriod` and `RoundPeriod` extend it and keep only what is their own: `lasting` and `statusAt` for a challenge, `startingOn` and the `deadline` name for a round, and their own error types (`InvalidChallengePeriodError`, `InvalidRoundPeriodError`). Inheritance was chosen over composition here because both are periods in every sense (Liskov holds) and composition would have needed forwarding getters for every property. Callers, repositories and DTOs did not change.

### 6.3. Duplicated code: group membership

**Location and evidence (before).** [`ChallengeGroup`](../apps/backend/src/features/groups/challenge/challenge-group.ts) and [`BookClub`](../apps/backend/src/features/groups/book-club/book-club.ts) each keep a private `_members` array, an `adminId`, a `members` getter and an `isMember` method, and each creates the admin's first `Membership` in its `create` factory. [`GroupRoster`](../apps/backend/src/features/groups/group/group.ts) repeats `isMember`, `isAdmin`, `requireCanLeave` and `requireMember` for the read side. The [iteration 3 class diagram](#224-iteration-3) still shows the target `Group` abstraction, but the code does not implement it.

**Design consequences.** A membership rule (for example "the admin cannot leave while others remain") has to be kept in three places. The two aggregates are separate roots, which is correct, but the membership value is the same concept in both.

**Possible refactoring.** Prefer composition over a new base class: extract a `MembershipList` value object that holds the members, the admin check, `isMember`, `requireCanLeave` and `requireMember`; `ChallengeGroup`, `BookClub` and `GroupRoster` compose it. The aggregates keep their own identity and lifecycle, and the shared rule lives once. This is the refactoring to do before a third kind of group is added.

**Implementation status (if applicable).** Done in iteration 4. [`MembershipList`](../apps/backend/src/features/groups/group/group.ts) is a value object with `foundedBy`, `isMember`, `isAdmin`, `requireMember`, `requireAdmin` and `requireCanLeave`. `ChallengeGroup`, `BookClub` and `GroupRoster` compose it (`membership`) and delegate to it, so their persisted state and constructors did not change. The refactoring also removed a second copy of the admin rule: eight places wrote `if (!group.isAdmin(by)) throw new NotGroupAdminError(...)` (invites, book requests, covers, polls, rounds) and now call `requireAdmin(by, action)`. A third kind of group composes the same list instead of copying the rules.

### 6.4. Duplicated code: profile visibility (fixed)

**Location and evidence (before).** The rule "the owner, anyone for a public profile, or a friend" was written twice: in [`UserService.getProfileByUsername`](../apps/backend/src/features/user/user-service.ts) (`isVisible = isSelf || target.profileVisibility === 'public' || friendshipStatus === 'friends'`) and in [`ReviewService.forProfile`](../apps/backend/src/features/review/review-service.ts) (`allowed = ownerId.equals(viewer) || owner.profileVisibility === 'public' || await friends.areFriends(...)`). The profile page and the profile's reviews could drift apart, for example when a new visibility value is added.

**Design consequences.** The rule is a policy about a `User` and a viewer, not a detail of either service. Keeping it in two application services means the same business rule changes in two places (shotgun surgery) and the services know the internals of `User`.

**Refactoring applied in iteration 3.** A `CanViewProfile` Specification in [`profile-visibility.ts`](../apps/backend/src/features/user/profile-visibility.ts) now owns the rule. `UserService` and `ReviewService` ask the specification, and `needsFriendship` lets the review service skip the friend lookup for the owner and public profiles. The specification has its own unit tests and the existing user and review service tests still pass. See the [iteration 3 log](iterations/3/log.md#2026-12-02-oop-design-assets-for-iteration-3).

**Implementation status (if applicable).** Done. This is the pattern implementation for iteration 3; the other smells above remain possible refactorings.

### 6.5. Feature envy and long method: the profile's friendship status

**Location and evidence (before).** [`UserService.getProfileByUsername`](../apps/backend/src/features/user/user-service.ts) was about 75 lines. It read `friendship.status` and `friendship.requesterId` to work out `friends`, `pending_sent` or `pending_received` itself, then loaded the session stats, the streak and the books in the same method. [`FriendService`](../apps/backend/src/features/social/friend/friend-service.ts) checked the same statuses again (`existing.status === 'pending' || existing.status === 'accepted'`, `existing.status !== 'accepted'`).

**Design consequences.** The service envied the data of `Friendship`: the meaning of each status was decided outside the aggregate that owns it, in two services. A new status (for example a blocked reader) would have to be added to every one of these checks.

**Refactoring applied in iteration 4.** Move Method (tell, don't ask): [`Friendship`](../apps/backend/src/features/social/friend/friend.ts) now answers `relationTo(viewer)`, `isOpen` and `isAccepted`, and both services ask it. Extract Method: `getProfileByUsername` is now a short sequence (`findByUsername`, `relationBetween`, `CanViewProfile`, `visibleContent`), and a hidden profile uses one `HIDDEN_CONTENT` constant instead of four variables set to empty values. The API response did not change.

**Implementation status (if applicable).** Done in iteration 4, with unit tests for `relationTo` in [`friendship.test.ts`](../apps/backend/tests/unit/friendship.test.ts).

### 6.6. Primitive obsession: typed usernames

**Location and evidence (before).** `Username` validated the format, but every caller first cleaned what the reader typed with `.trim().replace(/^@/, '')`: three times in [`UserService`](../apps/backend/src/features/user/user-service.ts) (sign-up, availability check, profile link), once for the user search and once more in [`DrizzleUserRepository.search`](../apps/backend/src/features/user/user-repository.ts).

**Design consequences.** The rule "a username can be typed with an `@`" lived in five places, two of them in different layers. Forgetting it in a new caller would make `@ana` fail validation in one screen and pass in another.

**Refactoring applied in iteration 4.** `Username.parse(raw)` (in [`user.ts`](../apps/backend/src/features/user/user.ts)) reads a username as a reader types it and then validates it with `Username.of`; `withoutHandle` is the same cleaning for search text, which is not a full username. The five copies are gone.

**Implementation status (if applicable).** Done in iteration 4, with a unit test in [`value-objects.test.ts`](../apps/backend/tests/unit/value-objects.test.ts).
