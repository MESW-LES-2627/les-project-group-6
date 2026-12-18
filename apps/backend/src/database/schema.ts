import {
  pgTable,
  unique,
  uuid,
  varchar,
  text,
  timestamp,
  integer,
  jsonb,
  smallint,
  real,
  boolean,
  foreignKey,
  check,
  date,
  primaryKey,
  bigserial,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

/** Who can see one part of a reader's profile (#287, F-PROF-02). */
export type Audience = 'only_me' | 'friends' | 'everyone';

/** One audience per part of the profile; a missing part counts as `friends`. */
export type VisibilitySettings = Partial<
  Record<'books' | 'stats' | 'reviews' | 'activity' | 'readingNow' | 'friendsList', Audience>
>;

export const users = pgTable(
  'users',
  {
    id: uuid().primaryKey().notNull(),
    email: varchar({ length: 255 }).notNull(),
    username: varchar({ length: 50 }).notNull(),
    displayName: varchar('display_name', { length: 255 }).notNull(),
    photoUrl: text('photo_url'),
    bio: text(),
    timezone: varchar({ length: 100 }).default('Europe/Lisbon').notNull(),
    profileVisibility: varchar('profile_visibility', { length: 20 }).default('private').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    streakType: varchar('streak_type', { length: 20 }).default('daily').notNull(),
    currentStreak: integer('current_streak').default(0).notNull(),
    longestStreak: integer('longest_streak').default(0).notNull(),
    // Last day (in the user's timezone) that counted for the streak (F-READ-04).
    lastReadDate: date('last_read_date', { mode: 'string' }),
    // #180: may open the moderation queue. Granted with SQL only, never written by the app.
    isPlatformAdmin: boolean('is_platform_admin').default(false).notNull(),
    // #287: who can see each part of the profile. Every part starts at `friends`, the
    // same as a private profile today.
    visibility: jsonb()
      .$type<VisibilitySettings>()
      .default(
        sql`'{"books":"friends","stats":"friends","reviews":"friends","activity":"friends","readingNow":"friends","friendsList":"friends"}'::jsonb`,
      )
      .notNull(),
  },
  (table) => [
    unique('users_email_key').on(table.email),
    unique('users_username_key').on(table.username),
    // Usernames are unique ignoring case (F-AUTH-01).
    uniqueIndex('users_username_lower_key').using('btree', sql`lower(${table.username})`),
    // #252: a profile is either private (the default, friends only) or public (F-PROF-02).
    check(
      'users_profile_visibility_check',
      sql`${table.profileVisibility} IN ('private', 'public')`,
    ),
    // #287: an object whose every value is one of the three audiences; activity and
    // "reading now" never reach strangers, so they stop at friends.
    check(
      'users_visibility_check',
      sql`jsonb_typeof(${table.visibility}) = 'object' AND NOT jsonb_path_exists(${table.visibility}, '$.* ? (@.type() != "string" || (@ != "only_me" && @ != "friends" && @ != "everyone"))') AND coalesce(${table.visibility}->>'activity', '') <> 'everyone' AND coalesce(${table.visibility}->>'readingNow', '') <> 'everyone'`,
    ),
  ],
);

export const badgeAwards = pgTable(
  'badge_awards',
  {
    userId: uuid('user_id').notNull(),
    badgeId: text('badge_id').notNull(),
    earnedAt: timestamp('earned_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.badgeId], name: 'badge_awards_pkey' }),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'badge_awards_user_id_fkey',
    }).onDelete('cascade'),
  ],
).enableRLS();

// #263 (F-READ-05): a reader's goal for one calendar year, in books or in minutes. At most
// one goal per metric and year, so two a year. Progress is not stored: it comes from the
// books finished and the sessions of that year.
export const readingGoals = pgTable(
  'reading_goals',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    userId: uuid('user_id').notNull(),
    year: integer().notNull(),
    metric: varchar({ length: 10 }).notNull(),
    target: integer().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'reading_goals_user_id_fkey',
    }).onDelete('cascade'),
    unique('reading_goals_user_year_metric_key').on(table.userId, table.year, table.metric),
    check('reading_goals_year_check', sql`${table.year} BETWEEN 2000 AND 2100`),
    check('reading_goals_metric_check', sql`${table.metric} IN ('books', 'minutes')`),
    check('reading_goals_target_check', sql`${table.target} > 0`),
  ],
);

export const friendships = pgTable(
  'friendships',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    requesterId: uuid('requester_id').notNull(),
    addresseeId: uuid('addressee_id').notNull(),
    status: varchar({ length: 20 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    respondedAt: timestamp('responded_at', { withTimezone: true, mode: 'string' }),
  },
  (table) => [
    foreignKey({
      columns: [table.requesterId],
      foreignColumns: [users.id],
      name: 'friendships_requester_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.addresseeId],
      foreignColumns: [users.id],
      name: 'friendships_addressee_id_fkey',
    }).onDelete('cascade'),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid().defaultRandom().primaryKey(),
    recipientId: uuid('recipient_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    kind: varchar({ length: 20 })
      .$type<'friend-request' | 'group-invite' | 'chat-message'>()
      .notNull(),
    sourceId: uuid('source_id').notNull(),
    groupId: uuid('group_id').references(() => groups.id, { onDelete: 'set null' }),
    groupName: text('group_name'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull(),
    readAt: timestamp('read_at', { withTimezone: true, mode: 'string' }),
  },
  (table) => [
    unique('notifications_recipient_event_key').on(table.recipientId, table.kind, table.sourceId),
    index('notifications_recipient_created_idx').on(
      table.recipientId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index('notifications_recipient_unread_idx')
      .on(table.recipientId)
      .where(sql`${table.readAt} IS NULL`),
    check(
      'notifications_kind_check',
      sql`${table.kind} IN ('friend-request', 'group-invite', 'chat-message')`,
    ),
  ],
).enableRLS();

export const books = pgTable(
  'books',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    title: text().notNull(),
    description: text(),
    isbn13: varchar({ length: 13 }),
    pageCount: integer('page_count'),
    coverUrl: text('cover_url'),
    // Year of first publication (Open Library's first_publish_year); breaks trending ties (#197).
    publishedYear: smallint('published_year'),
    isCommunityAdded: boolean('is_community_added').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    // #180, #181: moderation of a reader-added book; null for catalogue books.
    moderationStatus: varchar('moderation_status', { length: 20 }),
    moderationReason: text('moderation_reason'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => [
    unique('books_isbn13_key').on(table.isbn13),
    check(
      'books_moderation_status_check',
      sql`${table.moderationStatus} IN ('pending-review', 'flagged', 'checks-passed', 'approved', 'rejected')`,
    ),
    // F-EXP-01: fuzzy title search (pg_trgm), accent- and case-insensitive. Created in 0009.
    index('books_title_trgm_idx').using('gin', sql`f_unaccent(lower(${table.title})) gin_trgm_ops`),
  ],
);

export const authors = pgTable(
  'authors',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    name: text().notNull(),
  },
  // F-EXP-01: fuzzy author search (pg_trgm). Created in 0009.
  (table) => [
    index('authors_name_trgm_idx').using('gin', sql`f_unaccent(lower(${table.name})) gin_trgm_ops`),
    // One row per author name, ignoring case and accents. Created in 0014 (#143).
    uniqueIndex('authors_name_normalized_key').using(
      'btree',
      sql`f_unaccent(lower(${table.name}))`,
    ),
  ],
);

export const readingStatus = pgTable(
  'reading_status',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    userId: uuid('user_id').notNull(),
    bookId: uuid('book_id').notNull(),
    status: varchar({ length: 20 }).notNull(),
    currentPage: integer('current_page').default(0).notNull(),
    startedOn: date('started_on'),
    finishedOn: date('finished_on'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'reading_status_user_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.bookId],
      foreignColumns: [books.id],
      name: 'reading_status_book_id_fkey',
    }).onDelete('cascade'),
    unique('reading_status_user_id_book_id_key').on(table.userId, table.bookId),
  ],
);

export const groups = pgTable(
  'groups',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    name: text().notNull(),
    description: text().notNull(),
    /** 'challenge' or 'book-club', owned by the group kernel (see GROUP_KINDS). */
    kind: varchar({ length: 20 }).notNull(),
    // Public groups let any signed-in reader join; invite-only groups (the default,
    // including every group created before this option) only accept invitations.
    privacy: varchar({ length: 12 }).default('invite-only').notNull(),
    adminId: uuid('admin_id').notNull(),
    // #217: public URL in the group-covers bucket; null shows the default cover.
    coverUrl: text('cover_url'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.adminId],
      foreignColumns: [users.id],
      name: 'groups_admin_id_fkey',
    }).onDelete('restrict'),
    check('groups_privacy_check', sql`${table.privacy} IN ('public', 'invite-only')`),
  ],
);

export const reviews = pgTable(
  'reviews',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    userId: uuid('user_id').notNull(),
    bookId: uuid('book_id').notNull(),
    rating: integer().notNull(),
    comment: text(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'reviews_user_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.bookId],
      foreignColumns: [books.id],
      name: 'reviews_book_id_fkey',
    }).onDelete('cascade'),
    check('reviews_rating_check', sql`(rating >= 1) AND (rating <= 5)`),
    // F-LIB-02: one review per reader per book; saving again replaces it.
    unique('reviews_user_id_book_id_key').on(table.userId, table.bookId),
    index('reviews_book_id_created_at_idx').on(table.bookId, table.createdAt.desc()),
  ],
);

export const lists = pgTable(
  'lists',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    userId: uuid('user_id').notNull(),
    name: text().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'lists_user_id_fkey',
    }).onDelete('cascade'),
    // F-LIB-03: a reader's folder names are unique ignoring case.
    uniqueIndex('lists_user_name_unique').on(table.userId, sql`lower(${table.name})`),
  ],
);

export const bookClubs = pgTable(
  'book_clubs',
  {
    groupId: uuid('group_id').primaryKey().notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.groupId],
      foreignColumns: [groups.id],
      name: 'book_clubs_group_id_fkey',
    }).onDelete('cascade'),
  ],
);

export const bookClubRounds = pgTable(
  'book_club_rounds',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    bookClubId: uuid('book_club_id').notNull(),
    roundNumber: integer('round_number').notNull(),
    start: date().notNull(),
    deadline: date().notNull(),
    status: varchar({ length: 20 }).default('pending').notNull(),
    bookId: uuid('book_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.bookClubId],
      foreignColumns: [bookClubs.groupId],
      name: 'book_club_rounds_book_club_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.bookId],
      foreignColumns: [books.id],
      name: 'book_club_rounds_book_id_fkey',
    }).onDelete('restrict'),
    unique('book_club_rounds_club_number_key').on(table.bookClubId, table.roundNumber),
  ],
);

export const challenges = pgTable(
  'challenges',
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity({
      name: 'challenges_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      maxValue: 2147483647,
      cache: 1,
    }),
    groupId: uuid('group_id').notNull(),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    winMetric: varchar('win_metric', { length: 20 }).notNull(),
    metricGoal: integer('metric_goal').notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.groupId],
      foreignColumns: [groups.id],
      name: 'challenges_group_id_fkey',
    }).onDelete('cascade'),
  ],
);

export const readingSessions = pgTable(
  'reading_sessions',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    userId: uuid('user_id').notNull(),
    bookId: uuid('book_id').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'string' }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true, mode: 'string' }),
    durationSeconds: integer('duration_seconds').default(0).notNull(),
    countedMinutes: integer('counted_minutes').default(0).notNull(),
    pagesRead: integer('pages_read').default(0).notNull(),
    startPage: integer('start_page'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'reading_sessions_user_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.bookId],
      foreignColumns: [books.id],
      name: 'reading_sessions_book_id_fkey',
    }).onDelete('cascade'),
    index('reading_sessions_reader_end_idx')
      .on(table.userId, table.endedAt.desc())
      .where(sql`${table.endedAt} IS NOT NULL`),
  ],
);

export const bookAuthors = pgTable(
  'book_authors',
  {
    bookId: uuid('book_id').notNull(),
    authorId: uuid('author_id').notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.bookId],
      foreignColumns: [books.id],
      name: 'book_authors_book_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [authors.id],
      name: 'book_authors_author_id_fkey',
    }).onDelete('cascade'),
    primaryKey({ columns: [table.bookId, table.authorId], name: 'book_authors_pkey' }),
  ],
);

// F-EXP-06 (#218): Open Library subjects of catalogue books. A subject maps to one of the fixed
// genres (genre-map.ts) or is a theme (genre NULL); noise subjects are kept but never used.
export const subjects = pgTable('subjects', {
  id: uuid().defaultRandom().primaryKey().notNull(),
  name: text().notNull().unique('subjects_name_key'),
  genre: text(),
  isNoise: boolean('is_noise').default(false).notNull(),
  // ln(catalogue books / books with this subject); recomputed by recomputeIdf().
  idf: real().default(0).notNull(),
});

export const bookSubjects = pgTable(
  'book_subjects',
  {
    bookId: uuid('book_id').notNull(),
    subjectId: uuid('subject_id').notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.bookId],
      foreignColumns: [books.id],
      name: 'book_subjects_book_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.subjectId],
      foreignColumns: [subjects.id],
      name: 'book_subjects_subject_id_fkey',
    }).onDelete('cascade'),
    primaryKey({ columns: [table.bookId, table.subjectId], name: 'book_subjects_pkey' }),
    index('book_subjects_subject_id_idx').using('btree', table.subjectId),
  ],
);

export const listBooks = pgTable(
  'list_books',
  {
    listId: uuid('list_id').notNull(),
    bookId: uuid('book_id').notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.listId],
      foreignColumns: [lists.id],
      name: 'list_books_list_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.bookId],
      foreignColumns: [books.id],
      name: 'list_books_book_id_fkey',
    }).onDelete('cascade'),
    primaryKey({ columns: [table.listId, table.bookId], name: 'list_books_pkey' }),
  ],
);

export const member = pgTable(
  'member',
  {
    groupId: uuid('group_id').notNull(),
    userId: uuid('user_id').notNull(),
    role: varchar({ length: 20 }).default('member').notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.groupId],
      foreignColumns: [groups.id],
      name: 'member_group_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'member_user_id_fkey',
    }).onDelete('cascade'),
    primaryKey({ columns: [table.groupId, table.userId], name: 'member_pkey' }),
  ],
);

// #178 (F-BOOK-02): a reader-added book is private to the readers who shelve it; a member
// asks the group admin to share it with one group. The request points at the requester's
// membership, so it goes away when they leave the group (or the group or user is deleted).
export const groupBooks = pgTable(
  'group_books',
  {
    groupId: uuid('group_id').notNull(),
    bookId: uuid('book_id').notNull(),
    requestedBy: uuid('requested_by').notNull(),
    status: varchar({ length: 20 }).default('requested').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    // When the admin answered; reading in an approved book counts from then on (#178).
    answeredAt: timestamp('answered_at', { withTimezone: true, mode: 'string' }),
  },
  (table) => [
    foreignKey({
      columns: [table.groupId],
      foreignColumns: [groups.id],
      name: 'group_books_group_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.bookId],
      foreignColumns: [books.id],
      name: 'group_books_book_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.groupId, table.requestedBy],
      foreignColumns: [member.groupId, member.userId],
      name: 'group_books_requested_by_fkey',
    }).onDelete('cascade'),
    primaryKey({ columns: [table.groupId, table.bookId], name: 'group_books_pkey' }),
    check(
      'group_books_status_check',
      sql`${table.status} IN ('requested', 'approved', 'rejected')`,
    ),
  ],
);

// Group chat (ADR-0006). `seq` orders messages and is the catch-up cursor;
// (author_id, client_id) makes a retried send idempotent.
export const groupMessages = pgTable(
  'group_messages',
  {
    id: uuid().primaryKey().notNull(),
    seq: bigserial({ mode: 'number' }).notNull(),
    groupId: uuid('group_id').notNull(),
    authorId: uuid('author_id'),
    clientId: uuid('client_id'),
    kind: varchar({ length: 10 }).notNull(),
    body: text().notNull(),
    // #217: object path in the private chat-media bucket; the body may then be empty.
    imagePath: text('image_path'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    editedAt: timestamp('edited_at', { withTimezone: true, mode: 'string' }),
    deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'string' }),
  },
  (table) => [
    foreignKey({
      columns: [table.groupId],
      foreignColumns: [groups.id],
      name: 'group_messages_group_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [users.id],
      name: 'group_messages_author_id_fkey',
    }).onDelete('cascade'),
    unique('group_messages_seq_key').on(table.seq),
    unique('group_messages_author_id_client_id_key').on(table.authorId, table.clientId),
    index('group_messages_group_id_seq_idx').on(table.groupId, table.seq),
    check('group_messages_kind_check', sql`${table.kind} IN ('text', 'system')`),
    check(
      'group_messages_author_check',
      sql`(${table.kind} = 'system') = (${table.authorId} IS NULL AND ${table.clientId} IS NULL)`,
    ),
  ],
);

export const groupInvites = pgTable(
  'group_invites',
  {
    id: uuid().primaryKey().notNull(),
    groupId: uuid('group_id').notNull(),
    inviteeId: uuid('invitee_id').notNull(),
    inviterId: uuid('inviter_id').notNull(),
    status: varchar({ length: 20 }).default('pending').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    respondedAt: timestamp('responded_at', { withTimezone: true, mode: 'string' }),
  },
  (table) => [
    foreignKey({
      columns: [table.groupId],
      foreignColumns: [groups.id],
      name: 'group_invites_group_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.inviteeId],
      foreignColumns: [users.id],
      name: 'group_invites_invitee_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.inviterId],
      foreignColumns: [users.id],
      name: 'group_invites_inviter_id_fkey',
    }).onDelete('cascade'),
    uniqueIndex('group_invites_one_pending_idx')
      .on(table.groupId, table.inviteeId)
      .where(sql`status = 'pending'`),
  ],
);

export const bookClubPolls = pgTable(
  'book_club_polls',
  {
    id: uuid().primaryKey().notNull(),
    groupId: uuid('group_id').notNull(),
    closesAt: timestamp('closes_at', { withTimezone: true, mode: 'string' }).notNull(),
    anonymous: boolean().default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true, mode: 'string' }),
  },
  (table) => [
    foreignKey({
      columns: [table.groupId],
      foreignColumns: [bookClubs.groupId],
      name: 'book_club_polls_group_id_fkey',
    }).onDelete('cascade'),
  ],
);

export const bookClubProposals = pgTable(
  'book_club_proposals',
  {
    id: uuid().primaryKey().notNull(),
    pollId: uuid('poll_id').notNull(),
    bookId: uuid('book_id').notNull(),
    proposedBy: uuid('proposed_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.pollId],
      foreignColumns: [bookClubPolls.id],
      name: 'book_club_proposals_poll_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.bookId],
      foreignColumns: [books.id],
      name: 'book_club_proposals_book_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.proposedBy],
      foreignColumns: [users.id],
      name: 'book_club_proposals_proposed_by_fkey',
    }).onDelete('cascade'),
    unique('book_club_proposals_poll_book_key').on(table.pollId, table.bookId),
  ],
);

export const bookClubVotes = pgTable(
  'book_club_votes',
  {
    pollId: uuid('poll_id').notNull(),
    userId: uuid('user_id').notNull(),
    proposalId: uuid('proposal_id').notNull(),
    castAt: timestamp('cast_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.pollId],
      foreignColumns: [bookClubPolls.id],
      name: 'book_club_votes_poll_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'book_club_votes_user_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.proposalId],
      foreignColumns: [bookClubProposals.id],
      name: 'book_club_votes_proposal_id_fkey',
    }).onDelete('cascade'),
    primaryKey({ columns: [table.pollId, table.userId], name: 'book_club_votes_pkey' }),
  ],
);

// F-LIB-04: a reader's free tags ("borrowed", "audiobook"). Names are stored in
// lower case, so one reader cannot have the same tag twice.
export const userTags = pgTable(
  'user_tags',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    userId: uuid('user_id').notNull(),
    name: varchar({ length: 40 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'user_tags_user_id_fkey',
    }).onDelete('cascade'),
    unique('user_tags_user_name_key').on(table.userId, table.name),
  ],
);

export const bookTags = pgTable(
  'book_tags',
  {
    tagId: uuid('tag_id').notNull(),
    bookId: uuid('book_id').notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.tagId],
      foreignColumns: [userTags.id],
      name: 'book_tags_tag_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.bookId],
      foreignColumns: [books.id],
      name: 'book_tags_book_id_fkey',
    }).onDelete('cascade'),
    primaryKey({ columns: [table.tagId, table.bookId], name: 'book_tags_pkey' }),
    index('book_tags_book_id_idx').on(table.bookId),
  ],
);
