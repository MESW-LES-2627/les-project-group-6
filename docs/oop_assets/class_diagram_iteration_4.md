# Class diagram (iteration 4)

Mermaid source of [`class_diagram_iteration_4.png`](class_diagram_iteration_4.png). It shows only what is built at the end of iteration 4. The changes from iteration 3 are listed in [`design.md`](../design.md#225-iteration-4).

```mermaid
classDiagram
    class User {
        +id: UUID
        +email: Email
        +username: Username
        +displayName: String
        +bio: String
        +photoUrl: String
        +timezone: String
        +profileVisibility: ProfileVisibility
        +register()$ User
        +rename(displayName: String)
        +describe(bio: String)
        +changePhoto(url: String)
        +moveTo(timezone: String)
        +makeProfilePublic()
        +makeProfilePrivate()
    }
    class Username {
        <<value object>>
        +of(raw)$ Username
        +parse(typed)$ Username
    }
    class ReadingStreak {
        +currentStreak: Integer
        +longestStreak: Integer
        +lastReadDate: Date
        +startFor(user: User)$ ReadingStreak
        +recordReadingDay(day: Date) Boolean
        +on(day: Date) StreakSnapshot
    }
    class Friendship {
        +status: FriendshipStatus
        +createdAt: DateTime
        +respondedAt: DateTime
        +isOpen: Boolean
        +isAccepted: Boolean
        +request()$ Friendship
        +accept(by: User)
        +decline(by: User)
        +relationTo(viewer: User) FriendshipRelation
    }
    class CanViewProfile {
        <<specification>>
        +needsFriendship(viewer: User) Boolean
        +isSatisfiedBy(viewer: User, isFriend: Boolean) Boolean
    }
    class Book {
        +id: UUID
        +title: BookTitle
        +isbn13: Isbn13
        +pageCount: PageCount
        +publishedYear: Integer
        +description: String
        +coverUrl: String
        +isCommunityAdded: Boolean
        +genres: String[*]
        +subjects: String[*]
        +progressAt(page: Integer) PageProgress
    }
    class Author {
        +name: AuthorName
    }
    class BookCatalog {
        <<interface>>
        +search(query: String, limit: Integer) CatalogBook[*]
    }
    class OpenLibraryCatalog {
        +timeout: 3 s
    }
    class CachedBookCatalog {
        <<decorator>>
        +cache: LRU 1 h
    }
    class ModerationState {
        <<abstract>>
        +isPublic: Boolean
        +reason: String
        +flag(reason: String) ModerationState
        +passChecks() ModerationState
        +approve() ModerationState
        +reject(reason: String) ModerationState
    }
    class PendingReview
    class Flagged
    class ChecksPassed
    class Approved
    class Rejected
    class ModerationCheck {
        <<abstract>>
        -next: ModerationCheck
        +setNext(next: ModerationCheck) ModerationCheck
        +handle(book: Book) CheckResult
        #check(book: Book) CheckResult
    }
    class DuplicateTitleCheck
    class IsbnCatalogCheck
    class BookAddedManually {
        <<event>>
        +bookId: UUID
        +addedBy: UUID
        +at: DateTime
    }
    class ReadingStatus {
        +progress: PageProgress
        +startedOn: Date
        +finishedOn: Date
        +updatedAt: DateTime
        +startReading()
        +finish()
        +abandon()
        +moveBackToShelf()
        +logProgress(progress: PageProgress)
        +setDates(startedOn: Date, finishedOn: Date)
        +snapshot() ReadingSnapshot
    }
    class ReadingState {
        <<abstract>>
        +tracksProgress: Boolean
        +allowsReview: Boolean
        +start() ReadingState
        +finish() ReadingState
        +abandon() ReadingState
        +moveBackToShelf() ReadingState
    }
    class NotStarted
    class InProgress
    class Finished
    class DidNotFinish
    class ReadingSession {
        +startedAt: DateTime
        +endedAt: DateTime
        +durationSeconds: Integer
        +countedMinutes: Integer
        +start()$ ReadingSession
        +finish(now: DateTime, endPage: PageProgress)
        +cancel()
        +isActive() Boolean
    }
    class Folder {
        +name: FolderName
        +createdAt: DateTime
        +rename(name: FolderName)
    }
    class Tag {
        +name: TagName
        +createdAt: DateTime
    }
    class Review {
        +rating: Rating
        +comment: ReviewComment
        +createdAt: DateTime
        +updatedAt: DateTime
    }
    class MembershipList {
        <<value object>>
        +members: Membership[*]
        +foundedBy(admin: User)$ MembershipList
        +isMember(user: User) Boolean
        +isAdmin(user: User) Boolean
        +requireMember(user: User, action: String)
        +requireAdmin(user: User, action: String)
        +requireCanLeave(user: User)
    }
    class Membership {
        +role: MemberRole
        +joinedAt: DateTime
    }
    class GroupPrivacy {
        <<value object>>
        +value: PUBLIC or INVITE_ONLY
        +isPublic: Boolean
    }
    class GroupRoster {
        <<read model>>
        +groupId: UUID
        +name: String
        +kind: GroupKind
    }
    class DatePeriod {
        <<abstract>>
        +startDay: Date
        +endDay: Date
        +startsAt: DateTime
        +endsAt: DateTime
        +daysLeft(now: DateTime) Integer
    }
    class ChallengePeriod {
        +lasting(start: Date, days: Integer)$ ChallengePeriod
        +statusAt(now: DateTime) ChallengeStatus
    }
    class RoundPeriod {
        +startingOn(now: DateTime, deadline: Date)$ RoundPeriod
        +deadline: Date
    }
    class ChallengeGroup {
        +name: GroupName
        +description: String
        +coverUrl: String
        +winMetric: WinMetric
        +metricGoal: MetricGoal
        +/standings: Standing[*]
    }
    class ScoreStrategy {
        <<interface>>
        +byBook(group: ChallengeGroup) Map
    }
    class PerBookScore {
        <<abstract>>
        +byBook(group: ChallengeGroup) Map
        #read(windows, group)* BookScore[*]
    }
    class CountedMinutesScore
    class PagesReadScore
    class BooksFinishedScore
    class GroupBookRequest {
        +status: BookRequestStatus
        +answeredAt: DateTime
        +ask(group: GroupRoster, by: User, book: Book)$ GroupBookRequest
        +answer(group: GroupRoster, by: User, approve: Boolean)
    }
    class BookClub {
        +name: GroupName
        +description: String
        +coverUrl: String
        +/currentRound: Round
        +/memberProgress: Progress[*]
        +startNextRound(book: Book, deadline: Date)
    }
    class Round {
        +number: Integer
        +inTime(finishedAt: DateTime) Boolean
        +outcome() RoundOutcome
    }
    class BookPoll {
        +closesAt: DateTime
        +anonymous: Boolean
        +propose(member: User, book: Book) Proposal
        +vote(member: User, proposal: Proposal)
        +close()
    }
    class Proposal {
        +createdAt: DateTime
    }
    class Vote {
        +castAt: DateTime
    }
    class GroupInvite {
        +status: InviteStatus
        +createdAt: DateTime
        +respondedAt: DateTime
        +send()$ GroupInvite
        +accept()
        +decline()
    }
    class ChatMessage {
        +seq: Integer
        +kind: MessageKind
        +body: MessageBody
        +imagePath: String
        +createdAt: DateTime
        +editedAt: DateTime
        +deletedAt: DateTime
        +write()$ ChatMessage
        +system()$ ChatMessage
        +editBy(user: User, body: MessageBody, now: DateTime)
        +deleteBy(user: User, role: MemberRole, now: DateTime) Boolean
    }
    class ImageFile {
        <<value object>>
        +contentType: JPG or PNG or WebP
        +size: max 5 MB
    }
    class ImageStorage {
        <<interface>>
        +signUpload(bucket, path: String) UploadTicket
        +exists(bucket, path: String) Boolean
    }
    class ActivityEventView {
        <<read model>>
        +kind: review-added or book-finished
        +occurredAt: DateTime
        +rating: Integer
    }
    class FeedCursor {
        <<value object>>
        +occurredAt: DateTime
        +eventId: String
    }
    class FeatureVector {
        <<value object>>
        +weights: genre, theme, author
        +cosine(other: FeatureVector) Number
    }
    class SessionCompleted {
        <<event>>
        +sessionId: UUID
        +userId: UUID
        +bookId: UUID
        +countedMinutes: Integer
        +endPage: Integer
    }
    class ProgressRecorded {
        <<event>>
        +userId: UUID
        +bookId: UUID
        +before: ReadingSnapshot
        +after: ReadingSnapshot
    }
    class MemberJoined {
        <<event>>
        +groupId: UUID
        +userId: UUID
        +at: DateTime
    }
    class GroupEvent {
        <<event>>
        +kind: challenge-created, club-started, round-started, voting-opened
        +groupId: UUID
        +by: UUID
        +at: DateTime
    }
    class WinMetric {
        <<enumeration>>
        MINUTES
        PAGES
        BOOKS
    }
    class MemberRole {
        <<enumeration>>
        ADMIN
        MEMBER
    }

    User ..> Username
    User "1" -- "0..1" ReadingStreak : streak
    User "1" -- "0..*" Friendship : requests
    User "1" -- "0..*" Friendship : receives
    User ..> CanViewProfile : visibility checked by
    User ..> ImageFile : profile photo

    Book "0..*" -- "1..*" Author : written by
    BookCatalog <|.. OpenLibraryCatalog
    BookCatalog <|.. CachedBookCatalog
    CachedBookCatalog o-- BookCatalog : wraps
    BookCatalog ..> Book : imports by ISBN-13
    Book ..> FeatureVector : For you
    Book "1" --> "0..1" ModerationState : added by a reader
    ModerationState <|-- PendingReview
    ModerationState <|-- Flagged
    ModerationState <|-- ChecksPassed
    ModerationState <|-- Approved
    ModerationState <|-- Rejected
    Book ..> BookAddedManually : add by hand publishes
    BookAddedManually ..> ModerationCheck : runs the checks
    ModerationCheck o-- "0..1" ModerationCheck : next
    ModerationCheck <|-- DuplicateTitleCheck
    ModerationCheck <|-- IsbnCatalogCheck
    ModerationCheck ..> ModerationState : flags or passes

    User "1" -- "0..*" ReadingStatus : library
    ReadingStatus "0..*" --> "1" Book
    ReadingStatus "1" --> "1" ReadingState : state
    ReadingState <|-- NotStarted
    ReadingState <|-- InProgress
    ReadingState <|-- Finished
    ReadingState <|-- DidNotFinish
    ReadingStatus ..> ProgressRecorded : save publishes

    User "1" -- "0..*" ReadingSession : reads
    ReadingSession "0..*" --> "1" Book
    ReadingSession ..> SessionCompleted : finish publishes
    SessionCompleted ..> ReadingStatus : moves to endPage
    SessionCompleted ..> ReadingStreak : counts a day (5+ min)
    ProgressRecorded ..> ReadingStreak : counts a day (5+ pages or finished)

    User "1" *-- "0..*" Folder : owns
    Folder "0..*" --> "0..*" Book : holds (must be in library)
    User "1" *-- "0..*" Tag : owns
    Tag "0..*" --> "0..*" Book : labels (must be in library)

    User "1" -- "0..*" Review : writes
    Book "1" -- "0..*" Review : receives
    Review ..> ReadingState : only if allowsReview

    ActivityEventView ..> Review : derived from
    ActivityEventView ..> ReadingStatus : derived from (finished)
    ActivityEventView ..> FeedCursor : paged by
    ActivityEventView ..> Friendship : friends only

    ChallengeGroup "1" *-- "1" MembershipList
    BookClub "1" *-- "1" MembershipList
    GroupRoster "1" *-- "1" MembershipList
    MembershipList "1" *-- "1..*" Membership
    Membership "0..*" --> "1" User : member
    Membership ..> MemberRole
    ChallengeGroup *-- GroupPrivacy
    BookClub *-- GroupPrivacy
    GroupRoster *-- GroupPrivacy
    ChallengeGroup ..> ImageFile : cover

    DatePeriod <|-- ChallengePeriod
    DatePeriod <|-- RoundPeriod
    ChallengeGroup *-- ChallengePeriod
    ChallengeGroup ..> WinMetric
    ChallengeGroup ..> ScoreStrategy : leaderboard scored by
    ScoreStrategy <|.. PerBookScore
    PerBookScore <|-- CountedMinutesScore
    PerBookScore <|-- PagesReadScore
    PerBookScore <|-- BooksFinishedScore
    CountedMinutesScore ..> ReadingSession : minutes
    PagesReadScore ..> ReadingSession : pages
    BooksFinishedScore ..> ReadingStatus : finished books
    GroupBookRequest "0..*" --> "1" Book : reader-added book
    GroupBookRequest "0..*" --> "1" User : requested by
    GroupBookRequest ..> GroupRoster : admin answers
    PerBookScore ..> GroupBookRequest : approved books count

    BookClub "1" *-- "1..*" Round
    Round *-- RoundPeriod
    Round "0..*" --> "1" Book
    BookClub "1" *-- "0..*" BookPoll
    BookPoll "1" *-- "0..*" Proposal
    BookPoll "1" *-- "0..*" Vote
    Proposal "0..*" --> "1" Book
    Vote "0..*" --> "1" Proposal
    BookClub ..> ReadingStatus : member progress from

    GroupInvite "0..*" --> "1" User : inviter
    GroupInvite "0..*" --> "1" User : invitee
    GroupInvite ..> GroupRoster : reads
    GroupInvite ..> MemberJoined : accept publishes
    GroupRoster ..> MemberJoined : join a public group publishes
    ChallengeGroup ..> GroupEvent : create publishes
    BookClub ..> GroupEvent : start, next round publish
    BookPoll ..> GroupEvent : voting opened publishes
    MemberJoined ..> ChatMessage : announced in chat
    GroupEvent ..> ChatMessage : announced in chat

    ChatMessage "0..*" --> "0..1" User : author
    ChatMessage ..> ImageFile : picture
    ImageFile ..> ImageStorage : stored through
```
