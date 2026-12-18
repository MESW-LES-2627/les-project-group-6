import { Router, type RequestHandler } from 'express';
import type { ActivityQuery } from '../features/social/activity/activity-query.js';
import { activityRoutes } from '../features/social/activity/activity-routes.js';
import { ActivityService } from '../features/social/activity/activity-service.js';
import type { DatabaseHealthCheck } from '../database/health-check.js';
import type { BookCatalog } from '../features/book/book-catalog.js';
import type { IBookRepository } from '../features/book/book-repository.js';
import { bookRoutes } from '../features/book/book-routes.js';
import { exploreRoutes } from '../features/explore/explore-routes.js';
import { ExploreService } from '../features/explore/explore-service.js';
import type { BookFeatureQuery } from '../features/explore/recommendation/book-feature-query.js';
import type { ReaderTasteQuery } from '../features/explore/recommendation/reader-taste-query.js';
import { RecommendationService } from '../features/explore/recommendation/recommendation-service.js';
import type { SubjectStore } from '../features/book/subject-repository.js';
import { BookService } from '../features/book/book-service.js';
import { DuplicateTitleCheck } from '../features/book/moderation/duplicate-title-check.js';
import { IsbnCatalogCheck } from '../features/book/moderation/isbn-catalog-check.js';
import { PreModerationListener } from '../features/book/moderation/pre-moderation-listener.js';
import type { ModerationQueueQuery } from '../features/book/moderation/moderation-queue-query.js';
import { moderationRoutes } from '../features/book/moderation/moderation-routes.js';
import { ModerationService } from '../features/book/moderation/moderation-service.js';
import type { LibraryQuery } from '../features/library/library-query.js';
import { libraryRoutes } from '../features/library/library-routes.js';
import type { IFolderRepository } from '../features/library/folders/folder-repository.js';
import { LibraryFolderService } from '../features/library/folders/library-folder-service.js';
import { libraryFolderRoutes } from '../features/library/folders/library-folder-routes.js';
import { ReadingStatusLibraryMembership } from '../features/library/folders/library-membership.js';
import { LibraryTagService } from '../features/library/tags/library-tag-service.js';
import { libraryTagRoutes } from '../features/library/tags/library-tag-routes.js';
import type { ITagRepository } from '../features/library/tags/tag-repository.js';
import type { IReadingStatusRepository } from '../features/reading/status/reading-status-repository.js';
import type { ReadingActivityQuery } from '../features/reading/session/reading-activity-query.js';
import type { IReadingSessionRepository } from '../features/reading/session/reading-session-repository.js';
import type { ReadingProgressQuery } from '../features/reading/status/reading-progress-query.js';
import { readingSessionRoutes } from '../features/reading/session/reading-session-routes.js';
import { ReadingSessionService } from '../features/reading/session/reading-session-service.js';
import type { IReviewRepository } from '../features/review/review-repository.js';
import type { ReviewQuery } from '../features/review/review-query.js';
import { reviewRoutes } from '../features/review/review-routes.js';
import { ReviewService } from '../features/review/review-service.js';
import { ReadingGoalProgress } from '../features/reading/goal/goal-progress.js';
import type { IReadingGoalRepository } from '../features/reading/goal/reading-goal-repository.js';
import { readingGoalRoutes } from '../features/reading/goal/reading-goal-routes.js';
import { ReadingGoalService } from '../features/reading/goal/reading-goal-service.js';
import { readingStatusRoutes } from '../features/reading/status/reading-status-routes.js';
import { ReadingStatusService } from '../features/reading/status/reading-status-service.js';
import type { IChallengeGroupRepository } from '../features/groups/challenge/challenge-group-repository.js';
import { challengeGroupRoutes } from '../features/groups/challenge/challenge-group-routes.js';
import { ChallengeGroupService } from '../features/groups/challenge/challenge-group-service.js';
import type { StandingsQuery } from '../features/groups/challenge/standings-query.js';
import type { IUserRepository } from '../features/user/user-repository.js';
import type { IBookClubRepository } from '../features/groups/book-club/book-club-repository.js';
import { bookClubRoutes } from '../features/groups/book-club/book-club-routes.js';
import { BookClubService } from '../features/groups/book-club/book-club-service.js';
import type { IBookPollRepository } from '../features/groups/book-club/book-poll-repository.js';
import { BookPollService } from '../features/groups/book-club/book-poll-service.js';
import type { ClubProgressQuery } from '../features/groups/book-club/club-progress-query.js';
import type { IFriendRepository } from '../features/social/friend/friend-repository.js';
import { friendRoutes } from '../features/social/friend/friend-routes.js';
import { FriendService } from '../features/social/friend/friend-service.js';
import type { NotificationRepository } from '../features/social/notifications/notification-repository.js';
import { notificationRoutes } from '../features/social/notifications/notification-routes.js';
import { FriendsReadingNowService } from '../features/social/friend/friends-reading-now.js';
import { friendsReadingNowRoutes } from '../features/social/friend/friends-reading-now-routes.js';
import type { IGroupInviteRepository } from '../features/groups/invite/group-invite-repository.js';
import { groupInviteRoutes } from '../features/groups/invite/group-invite-routes.js';
import { groupMembershipRoutes } from '../features/groups/group/group-membership-routes.js';
import { GroupMembershipService } from '../features/groups/group/group-membership-service.js';
import { groupDiscoveryRoutes } from '../features/groups/group/group-discovery-routes.js';
import { GroupDiscoveryService } from '../features/groups/group/group-discovery-service.js';
import { GroupInviteService } from '../features/groups/invite/group-invite-service.js';
import type { IGroupBookRepository } from '../features/groups/book-requests/group-book-repository.js';
import { groupBookRoutes } from '../features/groups/book-requests/group-book-routes.js';
import { GroupBookService } from '../features/groups/book-requests/group-book-service.js';
import type { IGroupRosterRepository } from '../features/groups/group/group-roster-repository.js';
import type { MemberJoinedListener } from '../features/groups/group/group.js';
import type { GroupEventListener } from '../features/groups/group/group-events.js';
import type { IChatMessageRepository } from '../features/groups/chat/chat-message-repository.js';
import type { ChatNotifier } from '../features/groups/chat/chat-notifier.js';
import { NoopChatNotifier } from '../features/groups/chat/chat-notifier.js';
import { chatRoutes } from '../features/groups/chat/chat-routes.js';
import { ChatService } from '../features/groups/chat/chat-service.js';
import type { GroupMembership } from '../features/groups/chat/group-membership-query.js';
import { JoinAnnouncer } from '../features/groups/chat/join-announcer.js';
import { GroupAnnouncer } from '../features/groups/chat/group-announcer.js';
import { DenyAllAuthProvider, type AuthProvider } from '../features/auth/auth-provider.js';
import { meRoutes } from '../features/user/me-routes.js';
import type { BadgeQuery } from '../features/statistics/badge-query.js';
import { badgeRoutes } from '../features/statistics/badge-routes.js';
import type { IStreakRepository } from '../features/statistics/streak-repository.js';
import { StreakService } from '../features/statistics/streak-service.js';
import { ChallengeResultsQuery } from '../features/groups/challenge/challenge-results-query.js';
import type { EarnedBadges } from '../features/statistics/recap/recap-ports.js';
import type { RecapQuery } from '../features/statistics/recap/recap-query.js';
import { recapRoutes } from '../features/statistics/recap/recap-routes.js';
import { RecapService } from '../features/statistics/recap/recap-service.js';
import { UserService } from '../features/user/user-service.js';
import { authenticate, requireUser } from '../middleware/auth.js';
import { healthRoutes } from './health-routes.js';
import type { ImageStorage } from '../features/image-upload/image-storage.js';
import { ImageUploads } from '../features/image-upload/image-uploads.js';
import { GroupCoverService } from '../features/groups/group/group-cover-service.js';
import { ProfilePhotoService } from '../features/user/profile-photo-service.js';
import { profilePhotoRoutes } from '../features/user/profile-photo-routes.js';
import { groupCoverRoutes } from '../features/groups/group/group-cover-routes.js';

export interface ApiDependencies {
  /** Verifies session tokens; without it every protected route answers 401. */
  authProvider?: AuthProvider;
  healthCheck?: DatabaseHealthCheck;
  bookRepository?: IBookRepository;
  /** With bookRepository, serves the platform admins' moderation queue (#180). */
  moderationQueueQuery?: ModerationQueueQuery;
  /** Outside catalogue asked when a search finds few local books; local only without it. */
  bookCatalog?: BookCatalog;
  /** Stores the subjects (genres, themes) of imported catalogue books (F-EXP-06). */
  subjectStore?: SubjectStore;
  /** With bookFeatureQuery, serves the For you row (F-EXP-06). */
  readerTasteQuery?: ReaderTasteQuery;
  bookFeatureQuery?: BookFeatureQuery;
  readingStatusRepository?: IReadingStatusRepository;
  libraryQuery?: LibraryQuery;
  folderRepository?: IFolderRepository;
  tagRepository?: ITagRepository;
  readingSessionRepository?: IReadingSessionRepository;
  readingActivityQuery?: ReadingActivityQuery;
  readingProgressQuery?: ReadingProgressQuery;
  /** The reader's yearly goals (#263, F-READ-05). */
  readingGoalRepository?: IReadingGoalRepository;
  reviewRepository?: IReviewRepository;
  reviewQuery?: ReviewQuery;
  /** Friends' activity feed on the home page (F-SOC-03). */
  activityQuery?: ActivityQuery;
  userRepository?: IUserRepository;
  /** The readers' reading streaks (F-READ-04); without it every streak shows 0. */
  streakRepository?: IStreakRepository;
  badgeQuery?: BadgeQuery;
  challengeGroupRepository?: IChallengeGroupRepository;
  standingsQuery?: StandingsQuery;
  groupRosterRepository?: IGroupRosterRepository;
  friendRepository?: IFriendRepository;
  notificationRepository?: NotificationRepository;
  groupInviteRepository?: IGroupInviteRepository;
  /** Members' requests for their reader-added books to count in a challenge (#178). */
  groupBookRepository?: IGroupBookRepository;
  bookClubRepository?: IBookClubRepository;
  bookPollRepository?: IBookPollRepository;
  clubProgressQuery?: ClubProgressQuery;
  chatMessageRepository?: IChatMessageRepository;
  groupMembership?: GroupMembership;
  /** Pushes chat events to sockets; defaults to no push (REST still works). */
  chatNotifier?: ChatNotifier;
  /** Receives the chat service once built, e.g. so the socket server can check membership. */
  onChatService?: (chat: ChatService) => void;
  /** Object store for uploaded images (#217); without it the upload routes refuse. */
  imageStorage?: ImageStorage;
  /** The reader's monthly recaps (F-RET-01); without it the recap routes are left out. */
  recapQuery?: RecapQuery;
  /** Badges earned per period for the recaps (F-GAM-01, #219); none without it. */
  earnedBadges?: EarnedBadges;
}

// Builder: assembles the API router one bounded context at a time. The parts that
// several contexts share (the streak, the chat, image uploads) are built once in the
// constructor; each `with...()` step mounts the routes of one context whose
// dependencies were provided, so a missing repository leaves its routes out.
// `build()` puts the public routes in front of the authentication guard and every
// other route behind it. Wiring is by hand (no DI container).
export class ApiBuilder {
  private readonly publicRoutes = Router();
  private readonly protectedRoutes = Router();
  private readonly images?: ImageUploads;
  private readonly streaks?: StreakService;
  private readonly chat?: ChatService;
  private readonly authenticated: RequestHandler;
  private readonly withUser: RequestHandler;

  constructor(private readonly deps: ApiDependencies = {}) {
    const {
      imageStorage,
      userRepository,
      streakRepository,
      readingSessionRepository,
      chatMessageRepository,
      groupMembership,
      chatNotifier = new NoopChatNotifier(),
      onChatService,
      authProvider = new DenyAllAuthProvider(),
    } = deps;
    this.authenticated = authenticate(authProvider);
    this.withUser = requireUser(userRepository);
    this.images = imageStorage ? new ImageUploads(imageStorage) : undefined;
    this.streaks =
      userRepository && streakRepository
        ? new StreakService(userRepository, streakRepository, readingSessionRepository)
        : undefined;
    this.chat =
      chatMessageRepository && groupMembership
        ? new ChatService(
            chatMessageRepository,
            groupMembership,
            chatNotifier,
            undefined,
            this.images,
          )
        : undefined;
    if (this.chat) onChatService?.(this.chat);
  }

  /** Public: `/health`. */
  withHealth(): this {
    this.publicRoutes.use(healthRoutes(this.deps.healthCheck));
    return this;
  }

  /**
   * The reader's account: `/me` and the public username check (each route guards
   * itself), then the profile photo behind the guard.
   */
  withAccount(): this {
    const { userRepository, friendRepository, readingSessionRepository, libraryQuery, badgeQuery } =
      this.deps;
    if (!userRepository) return this;
    const users = new UserService(
      userRepository,
      friendRepository,
      readingSessionRepository,
      undefined,
      this.streaks,
      libraryQuery,
      badgeQuery,
    );
    this.publicRoutes.use(meRoutes(users, this.authenticated, this.withUser, this.streaks));
    if (badgeQuery) this.protectedRoutes.use(badgeRoutes(badgeQuery, this.streaks));
    if (this.images) {
      this.protectedRoutes.use(
        profilePhotoRoutes(new ProfilePhotoService(userRepository, this.images)),
      );
    }
    return this;
  }

  /** Catalog: books and their reviews. */
  withBooks(): this {
    const {
      bookRepository,
      bookCatalog,
      subjectStore,
      readingStatusRepository,
      userRepository,
      friendRepository,
      reviewRepository,
      reviewQuery,
    } = this.deps;
    if (!bookRepository) return this;
    // #181, ADR-0007: Chain of Responsibility, the cheap local check first; the ISBN check
    // needs the outside catalogue and is left out without one.
    const checks = new DuplicateTitleCheck(bookRepository);
    if (bookCatalog) checks.setNext(new IsbnCatalogCheck(bookCatalog));
    const preModeration = new PreModerationListener(bookRepository, checks);
    this.protectedRoutes.use(
      bookRoutes(
        new BookService(
          bookRepository,
          bookCatalog,
          readingStatusRepository,
          this.images,
          subjectStore,
          [preModeration],
        ),
      ),
    );
    const { moderationQueueQuery } = this.deps;
    if (moderationQueueQuery) {
      this.protectedRoutes.use(
        moderationRoutes(new ModerationService(bookRepository, moderationQueueQuery)),
      );
    }
    if (
      readingStatusRepository &&
      userRepository &&
      friendRepository &&
      reviewRepository &&
      reviewQuery
    ) {
      this.protectedRoutes.use(
        reviewRoutes(
          new ReviewService(
            reviewRepository,
            readingStatusRepository,
            bookRepository,
            userRepository,
            friendRepository,
            reviewQuery,
          ),
        ),
      );
    }
    return this;
  }

  /** Reading: library entries (status and progress) and timed sessions; both feed the streak. */
  withReading(): this {
    const {
      bookRepository,
      readingStatusRepository,
      readingSessionRepository,
      readingGoalRepository,
      readingActivityQuery,
      readingProgressQuery,
    } = this.deps;
    // Yearly goals: progress comes from the Reading context's read ports (#263).
    if (readingGoalRepository && readingActivityQuery && readingProgressQuery) {
      this.protectedRoutes.use(
        readingGoalRoutes(
          new ReadingGoalService(
            readingGoalRepository,
            new ReadingGoalProgress(readingActivityQuery, readingProgressQuery),
          ),
        ),
      );
    }
    if (!bookRepository) return this;
    const streakListeners = this.streaks ? [this.streaks] : [];
    const statuses = readingStatusRepository
      ? new ReadingStatusService(readingStatusRepository, bookRepository, streakListeners)
      : undefined;
    if (statuses) this.protectedRoutes.use(readingStatusRoutes(statuses));
    if (readingSessionRepository) {
      this.protectedRoutes.use(
        readingSessionRoutes(
          new ReadingSessionService(
            readingSessionRepository,
            bookRepository,
            undefined,
            statuses,
            // The library page first, then the streak: the order the finish had before.
            statuses ? [statuses, ...streakListeners] : streakListeners,
          ),
        ),
      );
    }
    return this;
  }

  /** The group chat (REST side; the socket server gets the service through `onChatService`). */
  withChat(): this {
    if (this.chat) this.protectedRoutes.use(chatRoutes(this.chat));
    return this;
  }

  /** Groups: challenges, book clubs, invites, book requests, membership and covers. */
  withGroups(): this {
    const {
      userRepository,
      bookRepository,
      readingStatusRepository,
      friendRepository,
      challengeGroupRepository,
      standingsQuery,
      groupRosterRepository,
      groupInviteRepository,
      groupBookRepository,
      bookClubRepository,
      bookPollRepository,
      clubProgressQuery,
      chatNotifier,
    } = this.deps;

    // Who reacts when an admin creates a group, starts a round or opens a vote
    // (Observer): the chat posts the system message.
    const groupListeners: GroupEventListener[] = [];
    if (userRepository && this.chat) {
      groupListeners.push(new GroupAnnouncer(this.chat, userRepository));
    }

    if (userRepository && challengeGroupRepository && standingsQuery) {
      this.protectedRoutes.use(
        challengeGroupRoutes(
          new ChallengeGroupService(
            challengeGroupRepository,
            userRepository,
            undefined,
            groupListeners,
          ),
          standingsQuery,
        ),
      );
    }

    // Who reacts when a reader accepts an invite (Observer): the chat announces them and
    // a book club adds its round book to their library.
    const joinListeners: MemberJoinedListener[] = [];
    if (userRepository && this.chat) {
      joinListeners.push(new JoinAnnouncer(this.chat, userRepository));
    }

    if (
      userRepository &&
      bookRepository &&
      readingStatusRepository &&
      bookClubRepository &&
      bookPollRepository &&
      clubProgressQuery
    ) {
      const clubs = new BookClubService(
        bookClubRepository,
        userRepository,
        bookRepository,
        readingStatusRepository,
        bookPollRepository,
        undefined,
        groupListeners,
      );
      joinListeners.push(clubs);
      const polls = new BookPollService(
        bookPollRepository,
        bookClubRepository,
        bookRepository,
        undefined,
        groupListeners,
      );
      this.protectedRoutes.use(bookClubRoutes(clubs, polls, clubProgressQuery));
    }

    if (userRepository && groupRosterRepository && friendRepository && groupInviteRepository) {
      this.protectedRoutes.use(
        groupInviteRoutes(
          new GroupInviteService(
            groupInviteRepository,
            groupRosterRepository,
            friendRepository,
            userRepository,
            joinListeners,
          ),
        ),
      );
    }

    if (groupRosterRepository && groupBookRepository) {
      this.protectedRoutes.use(
        groupBookRoutes(new GroupBookService(groupBookRepository, groupRosterRepository)),
      );
    }
    if (groupRosterRepository) {
      this.protectedRoutes.use(
        groupMembershipRoutes(
          new GroupMembershipService(
            groupRosterRepository,
            joinListeners,
            undefined,
            (reader, group) => chatNotifier?.leave(reader.value, group.value),
          ),
        ),
      );
    }
    if (challengeGroupRepository && bookClubRepository) {
      this.protectedRoutes.use(
        groupDiscoveryRoutes(
          new GroupDiscoveryService(challengeGroupRepository, bookClubRepository),
        ),
      );
    }
    if (groupRosterRepository && this.images) {
      this.protectedRoutes.use(
        groupCoverRoutes(new GroupCoverService(groupRosterRepository, this.images)),
      );
    }
    return this;
  }

  /** Social: notifications, friends, their activity feed and what they are reading now. */
  withSocial(): this {
    const {
      friendRepository,
      userRepository,
      activityQuery,
      readingSessionRepository,
      bookRepository,
      notificationRepository,
    } = this.deps;
    if (notificationRepository)
      this.protectedRoutes.use(notificationRoutes(notificationRepository));
    if (!friendRepository) return this;
    if (userRepository) {
      this.protectedRoutes.use(friendRoutes(new FriendService(friendRepository, userRepository)));
    }
    // Both lists respect each friend's privacy settings (#287), so they need the users.
    if (activityQuery && userRepository) {
      this.protectedRoutes.use(
        activityRoutes(new ActivityService(friendRepository, activityQuery, userRepository)),
      );
    }
    if (readingSessionRepository && bookRepository && userRepository) {
      this.protectedRoutes.use(
        friendsReadingNowRoutes(
          new FriendsReadingNowService(
            friendRepository,
            readingSessionRepository,
            bookRepository,
            userRepository,
          ),
        ),
      );
    }
    return this;
  }

  /** Library: the shelf, tags and folders (tags and folders only hold books on the shelf). */
  withLibrary(): this {
    const { libraryQuery, tagRepository, folderRepository, readingStatusRepository } = this.deps;
    if (libraryQuery) this.protectedRoutes.use(libraryRoutes(libraryQuery));
    if (!readingStatusRepository) return this;
    const onShelf = new ReadingStatusLibraryMembership(readingStatusRepository);
    if (tagRepository) {
      this.protectedRoutes.use(libraryTagRoutes(new LibraryTagService(tagRepository, onShelf)));
    }
    if (folderRepository) {
      this.protectedRoutes.use(
        libraryFolderRoutes(new LibraryFolderService(folderRepository, onShelf)),
      );
    }
    return this;
  }

  /** Explore: rankings, and the For you row when the taste queries are given. */
  withExplore(): this {
    const {
      bookRepository,
      readingActivityQuery,
      readingProgressQuery,
      readerTasteQuery,
      bookFeatureQuery,
    } = this.deps;
    if (!bookRepository || !readingActivityQuery || !readingProgressQuery) return this;
    const explore = new ExploreService(readingActivityQuery, readingProgressQuery, bookRepository);
    const recommendations =
      readerTasteQuery && bookFeatureQuery
        ? new RecommendationService(readerTasteQuery, bookFeatureQuery, bookRepository, explore)
        : undefined;
    this.protectedRoutes.use(exploreRoutes(explore, recommendations));
    return this;
  }

  /**
   * Recaps: the reader's monthly and yearly recaps (F-RET-01). Challenges come from the
   * challenge groups when they are wired; without them every recap shows none.
   */
  withRecaps(): this {
    const { recapQuery, challengeGroupRepository, standingsQuery, earnedBadges } = this.deps;
    if (!recapQuery) return this;
    const challengeResults =
      challengeGroupRepository && standingsQuery
        ? new ChallengeResultsQuery(challengeGroupRepository, standingsQuery)
        : undefined;
    this.protectedRoutes.use(
      recapRoutes(new RecapService(recapQuery, challengeResults, earnedBadges)),
    );
    return this;
  }

  /**
   * The finished router: public routes first, then the guard (401 without a token,
   * 403 PROFILE_REQUIRED without a profile) in front of every other route.
   */
  build(): Router {
    const router = Router();
    router.use(this.publicRoutes);
    router.use(this.authenticated, this.withUser, this.protectedRoutes);
    return router;
  }
}
