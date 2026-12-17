import { Server as SocketServer } from 'socket.io';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { DatabaseHealthCheck } from './database/health-check.js';
import { createPool, createDb } from './database/pool.js';
import { SupabaseAuthProvider } from './features/auth/supabase-auth-provider.js';
import { DrizzleModerationQueueQuery } from './features/book/moderation/moderation-queue-query.js';
import { DrizzleBookRepository } from './features/book/book-repository.js';
import { CachedBookCatalog } from './features/book/cached-book-catalog.js';
import { OpenLibraryCatalog } from './features/book/open-library-catalog.js';
import { DrizzleSubjectRepository } from './features/book/subject-repository.js';
import { DrizzleBookFeatureQuery } from './features/explore/recommendation/book-feature-query.js';
import { DrizzleReaderTasteQuery } from './features/explore/recommendation/reader-taste-query.js';
import { DrizzleChallengeGroupRepository } from './features/groups/challenge/challenge-group-repository.js';
import {
  StandingsQuery,
  createScoreStrategies,
} from './features/groups/challenge/standings-query.js';
import { DrizzleChatMessageRepository } from './features/groups/chat/chat-message-repository.js';
import {
  readersInChat,
  registerChatSocket,
  SocketIoChatNotifier,
} from './features/groups/chat/chat-socket.js';
import { DrizzleGroupMembership } from './features/groups/chat/group-membership-query.js';
import { SupabaseImageStorage } from './features/image-upload/image-storage.js';
import { DrizzleUserRepository } from './features/user/user-repository.js';
import { DrizzleBadgeQuery } from './features/statistics/badge-query.js';
import { DrizzleStreakRepository } from './features/statistics/streak-repository.js';
import { DrizzleRecapQuery } from './features/statistics/recap/recap-query.js';
import { DrizzleBookClubRepository } from './features/groups/book-club/book-club-repository.js';
import { DrizzleBookPollRepository } from './features/groups/book-club/book-poll-repository.js';
import { ClubProgressQuery } from './features/groups/book-club/club-progress-query.js';
import { DrizzleFriendRepository } from './features/social/friend/friend-repository.js';
import { NotificationRepository } from './features/social/notifications/notification-repository.js';
import { NotificationService } from './features/social/notifications/notification-service.js';
import { DrizzleGroupInviteRepository } from './features/groups/invite/group-invite-repository.js';
import { DrizzleGroupBookRepository } from './features/groups/book-requests/group-book-repository.js';
import { DrizzleGroupRosterRepository } from './features/groups/group/group-roster-repository.js';
import { DrizzleLibraryQuery } from './features/library/library-query.js';
import { DrizzleFolderRepository } from './features/library/folders/folder-repository.js';
import { DrizzleTagRepository } from './features/library/tags/tag-repository.js';
import { DrizzleReadingActivityQuery } from './features/reading/session/reading-activity-query.js';
import { DrizzleReadingSessionRepository } from './features/reading/session/reading-session-repository.js';
import { DrizzleReadingGoalRepository } from './features/reading/goal/reading-goal-repository.js';
import { DrizzleReadingProgressQuery } from './features/reading/status/reading-progress-query.js';
import { DrizzleActivityQuery } from './features/social/activity/activity-query.js';
import { DrizzleReviewQuery } from './features/review/review-query.js';
import { DrizzleReviewRepository } from './features/review/review-repository.js';
import { DrizzleReadingStatusRepository } from './features/reading/status/reading-status-repository.js';

if (!env.supabaseUrl) {
  throw new Error('SUPABASE_URL is not set; the API cannot verify sessions (see .env.example).');
}
const authProvider = new SupabaseAuthProvider({
  url: env.supabaseUrl,
  jwtSecret: env.supabaseJwtSecret || undefined,
});

const pool = createPool();
const db = createDb(pool);

// Socket.IO only pushes chat events (ADR-0006); it shares the HTTP server's port.
const subjectStore = new DrizzleSubjectRepository(db);
// F-EXP-06: refresh the subject weights with the books imported since the last start. A
// failure only leaves the old weights, so the server starts anyway.
subjectStore.recomputeIdf().catch((error: unknown) => {
  console.warn(
    'Could not recompute subject weights:',
    error instanceof Error ? error.message : error,
  );
});

// The Reading context's read ports, shared by Reading and the Groups leaderboards.
const readingActivityQuery = new DrizzleReadingActivityQuery(db);
const readingProgressQuery = new DrizzleReadingProgressQuery(db);

const io = new SocketServer({
  cors: { origin: env.corsOrigins.length > 0 ? env.corsOrigins : '*' },
});
const notifications = new NotificationService((groupId) => readersInChat(io, groupId));

const server = createApp({
  trustProxy: env.trustProxy,
  corsOrigins: env.corsOrigins,
  authProvider,
  healthCheck: new DatabaseHealthCheck(pool),
  bookRepository: new DrizzleBookRepository(db),
  moderationQueueQuery: new DrizzleModerationQueueQuery(db),
  bookCatalog: new CachedBookCatalog(new OpenLibraryCatalog({ baseUrl: env.openLibraryUrl })),
  subjectStore,
  readerTasteQuery: new DrizzleReaderTasteQuery(db),
  bookFeatureQuery: new DrizzleBookFeatureQuery(db),
  readingStatusRepository: new DrizzleReadingStatusRepository(db),
  libraryQuery: new DrizzleLibraryQuery(db),
  folderRepository: new DrizzleFolderRepository(db),
  tagRepository: new DrizzleTagRepository(db),
  readingSessionRepository: new DrizzleReadingSessionRepository(db),
  readingActivityQuery,
  readingProgressQuery,
  readingGoalRepository: new DrizzleReadingGoalRepository(db),
  reviewRepository: new DrizzleReviewRepository(db),
  reviewQuery: new DrizzleReviewQuery(db),
  activityQuery: new DrizzleActivityQuery(db),
  userRepository: new DrizzleUserRepository(db),
  streakRepository: new DrizzleStreakRepository(db),
  badgeQuery: new DrizzleBadgeQuery(db),
  recapQuery: new DrizzleRecapQuery(db),
  challengeGroupRepository: new DrizzleChallengeGroupRepository(db),
  standingsQuery: new StandingsQuery(
    db,
    createScoreStrategies(db, { activity: readingActivityQuery, progress: readingProgressQuery }),
  ),
  groupRosterRepository: new DrizzleGroupRosterRepository(db),
  friendRepository: new DrizzleFriendRepository(db, notifications),
  notificationRepository: new NotificationRepository(db),
  groupInviteRepository: new DrizzleGroupInviteRepository(db, notifications),
  groupBookRepository: new DrizzleGroupBookRepository(db),
  bookClubRepository: new DrizzleBookClubRepository(db),
  bookPollRepository: new DrizzleBookPollRepository(db),
  clubProgressQuery: new ClubProgressQuery(db, readingActivityQuery, readingProgressQuery),
  chatMessageRepository: new DrizzleChatMessageRepository(db, notifications),
  groupMembership: new DrizzleGroupMembership(db),
  chatNotifier: new SocketIoChatNotifier(io),
  imageStorage: env.supabaseServiceRoleKey
    ? new SupabaseImageStorage(env.supabaseUrl, env.supabaseServiceRoleKey)
    : undefined,
  onChatService: (chat) =>
    registerChatSocket(io, authProvider, (groupId, userId) => chat.canListen(groupId, userId)),
}).listen(env.port, () => {
  console.log(`Backend listening on http://localhost:${env.port}`);
});

io.attach(server);

const shutdown = async () => {
  console.log('Shutting down server and closing database pool...');
  // Closing Socket.IO also closes the HTTP server it is attached to.
  void io.close(async () => {
    await pool.end();
    process.exit(0);
  });
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
