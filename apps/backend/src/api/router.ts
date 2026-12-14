import { Router } from 'express';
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
import { FriendsReadingNowService } from '../features/social/friend/friends-reading-now.js';
import { friendsReadingNowRoutes } from '../features/social/friend/friends-reading-now-routes.js';
import type { IGroupInviteRepository } from '../features/groups/invite/group-invite-repository.js';
import { groupInviteRoutes } from '../features/groups/invite/group-invite-routes.js';
import { groupMembershipRoutes } from '../features/groups/group/group-membership-routes.js';
import { GroupMembershipService } from '../features/groups/group/group-membership-service.js';
import { GroupInviteService } from '../features/groups/invite/group-invite-service.js';
import type { IGroupBookRepository } from '../features/groups/book-requests/group-book-repository.js';
import { groupBookRoutes } from '../features/groups/book-requests/group-book-routes.js';
import { GroupBookService } from '../features/groups/book-requests/group-book-service.js';
import type { IGroupRosterRepository } from '../features/groups/group/group-roster-repository.js';
import type { MemberJoinedListener } from '../features/groups/group/group.js';
import type { IChatMessageRepository } from '../features/groups/chat/chat-message-repository.js';
import type { ChatNotifier } from '../features/groups/chat/chat-notifier.js';
import { NoopChatNotifier } from '../features/groups/chat/chat-notifier.js';
import { chatRoutes } from '../features/groups/chat/chat-routes.js';
import { ChatService } from '../features/groups/chat/chat-service.js';
import type { GroupMembership } from '../features/groups/chat/group-membership-query.js';
import { JoinAnnouncer } from '../features/groups/chat/join-announcer.js';
import { DenyAllAuthProvider, type AuthProvider } from '../features/auth/auth-provider.js';
import { meRoutes } from '../features/user/me-routes.js';
import type { IStreakRepository } from '../features/statistics/streak-repository.js';
import { StreakService } from '../features/statistics/streak-service.js';
import { UserService } from '../features/user/user-service.js';
import { authenticate, requireUser } from '../middleware/auth.js';
import { healthRoutes } from './health-routes.js';
import type { ImageStorage } from '../features/image-upload/image-storage.js';
import { ImageUploads } from '../features/image-upload/image-uploads.js';
import { GroupCoverService } from '../features/groups/group/group-cover-service.js';
import { ProfilePhotoService } from '../features/user/profile-photo-service.js';
import { profilePhotoRoutes } from '../features/user/profile-photo-routes.js';
import { groupCoverRoutes } from '../features/groups/group/group-cover-routes.js';
import type { NotificationRepository } from '../features/social/notifications/notification-repository.js';
import { notificationRoutes } from '../features/social/notifications/notification-routes.js';

export interface ApiDependencies {
  notificationRepository?: NotificationRepository;
  /** Verifies session tokens; without it every protected route answers 401. */
  authProvider?: AuthProvider;
  healthCheck?: DatabaseHealthCheck;
  bookRepository?: IBookRepository;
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
  reviewRepository?: IReviewRepository;
  reviewQuery?: ReviewQuery;
  /** Friends' activity feed on the home page (F-SOC-03). */
  activityQuery?: ActivityQuery;
  userRepository?: IUserRepository;
  /** The readers' reading streaks (F-READ-04); without it every streak shows 0. */
  streakRepository?: IStreakRepository;
  challengeGroupRepository?: IChallengeGroupRepository;
  standingsQuery?: StandingsQuery;
  groupRosterRepository?: IGroupRosterRepository;
  friendRepository?: IFriendRepository;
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
}

// Wires each feature's service to its dependencies by hand (no DI container) and
// mounts the routes whose dependencies were provided. Only /health and the username
// availability check are public; every other route needs a token and a users row.
export function apiRouter(deps: ApiDependencies = {}): Router {
  const router = Router();
  const {
    authProvider = new DenyAllAuthProvider(),
    healthCheck,
    bookRepository,
    bookCatalog,
    subjectStore,
    readerTasteQuery,
    bookFeatureQuery,
    readingStatusRepository,
    libraryQuery,
    folderRepository,
    tagRepository,
    readingSessionRepository,
    readingActivityQuery,
    readingProgressQuery,
    reviewRepository,
    reviewQuery,
    activityQuery,
    userRepository,
    streakRepository,
    challengeGroupRepository,
    standingsQuery,
    groupRosterRepository,
    friendRepository,
    groupInviteRepository,
    groupBookRepository,
    bookClubRepository,
    bookPollRepository,
    clubProgressQuery,
    chatMessageRepository,
    groupMembership,
    chatNotifier = new NoopChatNotifier(),
    onChatService,
    imageStorage,
  } = deps;
  const images = imageStorage ? new ImageUploads(imageStorage) : undefined;

  router.use(healthRoutes(healthCheck));

  const streakService =
    userRepository && streakRepository
      ? new StreakService(userRepository, streakRepository, readingSessionRepository)
      : undefined;

  const authenticated = authenticate(authProvider);
  const withUser = requireUser(userRepository);
  if (userRepository) {
    router.use(
      meRoutes(
        new UserService(
          userRepository,
          friendRepository,
          readingSessionRepository,
          undefined,
          streakService,
          libraryQuery,
        ),
        authenticated,
        withUser,
        streakService,
      ),
    );
  }

  // Everything mounted below is protected (401 without a token, 403 PROFILE_REQUIRED without a profile).
  router.use(authenticated, withUser);
  if (deps.notificationRepository) router.use(notificationRoutes(deps.notificationRepository));

  if (userRepository && images) {
    router.use(profilePhotoRoutes(new ProfilePhotoService(userRepository, images)));
  }

  if (bookRepository) {
    router.use(
      bookRoutes(
        new BookService(bookRepository, bookCatalog, readingStatusRepository, images, subjectStore),
      ),
    );
  }

  const readingStatuses =
    bookRepository && readingStatusRepository
      ? new ReadingStatusService(readingStatusRepository, bookRepository, streakService)
      : undefined;

  if (readingStatuses) {
    router.use(readingStatusRoutes(readingStatuses));
  }

  if (
    bookRepository &&
    readingStatusRepository &&
    userRepository &&
    friendRepository &&
    reviewRepository &&
    reviewQuery
  ) {
    router.use(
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

  if (bookRepository && readingSessionRepository) {
    router.use(
      readingSessionRoutes(
        new ReadingSessionService(
          readingSessionRepository,
          bookRepository,
          undefined,
          readingStatuses,
          streakService,
        ),
      ),
    );
  }

  const chat =
    chatMessageRepository && groupMembership
      ? new ChatService(chatMessageRepository, groupMembership, chatNotifier, undefined, images)
      : undefined;
  if (chat) {
    onChatService?.(chat);
    router.use(chatRoutes(chat));
  }

  if (userRepository && challengeGroupRepository && standingsQuery) {
    router.use(
      challengeGroupRoutes(
        new ChallengeGroupService(challengeGroupRepository, userRepository, undefined, chat),
        standingsQuery,
      ),
    );
  }

  // Who reacts when a reader accepts an invite (Observer): the chat announces them and
  // a book club adds its round book to their library.
  const joinListeners: MemberJoinedListener[] = [];

  if (userRepository && chat) {
    joinListeners.push(new JoinAnnouncer(chat, userRepository));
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
      chat,
    );
    joinListeners.push(clubs);
    const polls = new BookPollService(
      bookPollRepository,
      bookClubRepository,
      bookRepository,
      undefined,
      chat,
    );
    router.use(bookClubRoutes(clubs, polls, clubProgressQuery));
  }

  if (friendRepository && userRepository) {
    router.use(friendRoutes(new FriendService(friendRepository, userRepository)));
  }

  if (friendRepository && activityQuery) {
    router.use(activityRoutes(new ActivityService(friendRepository, activityQuery)));
  }
  if (friendRepository && readingSessionRepository && bookRepository) {
    router.use(
      friendsReadingNowRoutes(
        new FriendsReadingNowService(friendRepository, readingSessionRepository, bookRepository),
      ),
    );
  }

  if (userRepository && groupRosterRepository && friendRepository && groupInviteRepository) {
    router.use(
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
    router.use(groupBookRoutes(new GroupBookService(groupBookRepository, groupRosterRepository)));
  }

  if (groupRosterRepository) {
    router.use(
      groupMembershipRoutes(
        new GroupMembershipService(
          groupRosterRepository,
          joinListeners,
          undefined,
          (reader, group) => chatNotifier.leave(reader.value, group.value),
        ),
      ),
    );
  }

  if (groupRosterRepository && images) {
    router.use(groupCoverRoutes(new GroupCoverService(groupRosterRepository, images)));
  }

  if (libraryQuery) {
    router.use(libraryRoutes(libraryQuery));
  }

  if (tagRepository && readingStatusRepository) {
    router.use(
      libraryTagRoutes(
        new LibraryTagService(
          tagRepository,
          new ReadingStatusLibraryMembership(readingStatusRepository),
        ),
      ),
    );
  }

  if (folderRepository && readingStatusRepository) {
    router.use(
      libraryFolderRoutes(
        new LibraryFolderService(
          folderRepository,
          new ReadingStatusLibraryMembership(readingStatusRepository),
        ),
      ),
    );
  }

  if (bookRepository && readingActivityQuery && readingProgressQuery) {
    const explore = new ExploreService(readingActivityQuery, readingProgressQuery, bookRepository);
    const recommendations =
      readerTasteQuery && bookFeatureQuery
        ? new RecommendationService(readerTasteQuery, bookFeatureQuery, bookRepository, explore)
        : undefined;
    router.use(exploreRoutes(explore, recommendations));
  }

  return router;
}
