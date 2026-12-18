import type { ImageBucket } from '../../src/features/image-upload/image.js';
import type { IReadingGoalRepository } from '../../src/features/reading/goal/reading-goal-repository.js';
import {
  GoalTakenError,
  type GoalMetric,
  type GoalYear,
  type ReadingGoal,
  type ReadingGoalId,
} from '../../src/features/reading/goal/reading-goal.js';
import { foldTitle, titleSimilarity } from '../../src/features/book/moderation/title-similarity.js';
import type { ModerationStatusType } from '../../src/features/book/moderation/moderation-state.js';
import type { ImageStorage, UploadTicket } from '../../src/features/image-upload/image-storage.js';
import { BusinessRuleViolationError } from '../../src/utils/errors.js';
import { ReadingStreak } from '../../src/features/statistics/reading-streak.js';
import type { IStreakRepository } from '../../src/features/statistics/streak-repository.js';
import { Isbn13, type Book, type BookId } from '../../src/features/book/book.js';
import type { IBookRepository } from '../../src/features/book/book-repository.js';
import type {
  ReadingStatus,
  ReadingStatusId,
} from '../../src/features/reading/status/reading-status.js';
import type { IReadingStatusRepository } from '../../src/features/reading/status/reading-status-repository.js';
import type {
  ReadingSession,
  ReadingSessionId,
} from '../../src/features/reading/session/reading-session.js';
import type {
  CompletedSessionActivity,
  IReadingSessionRepository,
  ReadingStats,
} from '../../src/features/reading/session/reading-session-repository.js';
import type { ChallengeGroup } from '../../src/features/groups/challenge/challenge-group.js';
import {
  GroupRoster,
  type GroupId,
  type MemberRole,
  type Membership,
} from '../../src/features/groups/group/group.js';
import type { IGroupRosterRepository } from '../../src/features/groups/group/group-roster-repository.js';
import type { BookClub } from '../../src/features/groups/book-club/book-club.js';
import type { IBookClubRepository } from '../../src/features/groups/book-club/book-club-repository.js';
import type { BookPoll } from '../../src/features/groups/book-club/book-poll.js';
import type { IBookPollRepository } from '../../src/features/groups/book-club/book-poll-repository.js';
import type {
  FriendView,
  IFriendRepository,
} from '../../src/features/social/friend/friend-repository.js';
import type { Friendship, FriendshipId } from '../../src/features/social/friend/friend.js';
import type { GroupInvite, InviteId } from '../../src/features/groups/invite/group-invite.js';
import type {
  IGroupInviteRepository,
  PendingInvite,
} from '../../src/features/groups/invite/group-invite-repository.js';
import { ChatMessage, type MessageId } from '../../src/features/groups/chat/chat-message.js';
import type {
  IChatMessageRepository,
  MessageCursor,
} from '../../src/features/groups/chat/chat-message-repository.js';
import type { GroupMembership } from '../../src/features/groups/chat/group-membership-query.js';
import type { SystemMessages } from '../../src/features/groups/chat/chat-service.js';
import type {
  GroupEvent,
  GroupEventListener,
} from '../../src/features/groups/group/group-events.js';
import type { IChallengeGroupRepository } from '../../src/features/groups/challenge/challenge-group-repository.js';
import type { IUserRepository } from '../../src/features/user/user-repository.js';
import type { Review } from '../../src/features/review/review.js';
import type { IReviewRepository } from '../../src/features/review/review-repository.js';
import type {
  BookReviewsView,
  ProfileReviewView,
  ReviewQuery,
} from '../../src/features/review/review-query.js';
import type {
  FolderView,
  IFolderRepository,
} from '../../src/features/library/folders/folder-repository.js';
import type { Folder, FolderId, FolderName } from '../../src/features/library/folders/folder.js';
import type { ITagRepository, TagView } from '../../src/features/library/tags/tag-repository.js';
import type { Tag, TagId, TagName } from '../../src/features/library/tags/tag.js';
import {
  UsernameTakenError,
  type User,
  type UserId,
  type Username,
} from '../../src/features/user/user.js';

// Test doubles that honour the repository contracts without a database.
export class InMemoryBookRepository implements IBookRepository {
  private readonly books = new Map<string, Book>();

  async findById(id: BookId): Promise<Book | null> {
    return this.books.get(id.value) ?? null;
  }

  async findVisibleTo(id: BookId, viewer: UserId): Promise<Book | null> {
    const book = this.books.get(id.value);
    if (!book) return null;
    return book.isPublic || this.shelvedBy?.hasEntry(viewer, id) ? book : null;
  }

  // Not fuzzy and title-only: the integration tests cover real (author) matching.
  async search(query: string, limit: number): Promise<Book[]> {
    const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const text = fold(query.trim());
    if (!text || limit <= 0) return [];
    const isbn = Isbn13.prefixFrom(query.trim());
    // Like the SQL: under 3 characters only title prefixes match.
    const prefixOnly = text.length < 3;
    const rank = (book: Book): number => {
      const title = fold(book.title.value);
      if (isbn && book.isbn13?.value.startsWith(isbn)) return 0;
      if (title.startsWith(text)) return 1;
      return !prefixOnly && title.includes(text) ? 2 : -1;
    };
    // Reader-added books are private (#178) and never match.
    return [...this.books.values()]
      .filter((book) => book.isPublic)
      .map((book) => ({ book, rank: rank(book) }))
      .filter((r) => r.rank >= 0)
      .sort((a, b) => a.rank - b.rank || a.book.title.value.localeCompare(b.book.title.value))
      .slice(0, limit)
      .map((r) => r.book);
  }

  async findByIds(ids: readonly BookId[]): Promise<Book[]> {
    return ids.flatMap((id) => this.books.get(id.value) ?? []);
  }

  async findByIsbn(isbn: Isbn13): Promise<Book | null> {
    return [...this.books.values()].find((b) => b.isbn13?.equals(isbn)) ?? null;
  }

  async findByIsbns(isbns: readonly Isbn13[]): Promise<Book[]> {
    return [...this.books.values()].filter(
      (b) => b.isbn13 && isbns.some((i) => i.equals(b.isbn13!)),
    );
  }

  // The book already carries its authors; search here stays title-only.
  async saveWithAuthors(book: Book): Promise<Book> {
    const existing = book.isbn13 ? await this.findByIsbn(book.isbn13) : null;
    if (existing) return existing;
    await this.save(book);
    return book;
  }

  async updateModeration(book: Book, expected: ModerationStatusType): Promise<boolean> {
    const stored = this.books.get(book.id.value);
    if (stored?.moderation?.type !== expected) return false;
    this.books.set(book.id.value, book);
    return true;
  }

  /** Same rule as the Drizzle repository, with the in-memory title similarity. */
  async findSimilarPublic(book: Book): Promise<Book | null> {
    const names = new Set(book.authors.map(foldTitle));
    return (
      [...this.books.values()].find(
        (other) =>
          other.isPublic &&
          !other.id.equals(book.id) &&
          titleSimilarity(other.title.value, book.title.value) >= 0.5 &&
          (names.size === 0
            ? foldTitle(other.title.value) === foldTitle(book.title.value)
            : other.authors.some((name) => names.has(foldTitle(name)))),
      ) ?? null
    );
  }

  async random(limit: number): Promise<Book[]> {
    return [...this.books.values()]
      .filter((book) => book.isPublic)
      .map((book) => ({ book, key: Math.random() }))
      .sort((a, b) => a.key - b.key)
      .slice(0, Math.max(limit, 0))
      .map(({ book }) => book);
  }

  async save(book: Book): Promise<void> {
    this.books.set(book.id.value, book);
  }

  async delete(id: BookId): Promise<boolean> {
    return this.books.delete(id.value);
  }

  /** Readers' libraries, so a reader-added book is only deleted once no one has it (#178). */
  shelvedBy?: InMemoryReadingStatusRepository;

  async deleteIfUnshelvedCommunityBook(id: BookId): Promise<boolean> {
    const book = this.books.get(id.value);
    if (!book || book.isPublic || this.shelvedBy?.hasBook(id)) return false;
    return this.books.delete(id.value);
  }
}

export class InMemoryReadingStatusRepository implements IReadingStatusRepository {
  private readonly entries = new Map<string, ReadingStatus>();

  async findById(id: ReadingStatusId): Promise<ReadingStatus | null> {
    return [...this.entries.values()].find((e) => e.id.equals(id)) ?? null;
  }

  async findByUserAndBook(userId: UserId, bookId: BookId): Promise<ReadingStatus | null> {
    return this.entries.get(`${userId.value}:${bookId.value}`) ?? null;
  }

  async save(entry: ReadingStatus): Promise<void> {
    this.entries.set(`${entry.userId.value}:${entry.bookId.value}`, entry);
  }

  async delete(userId: UserId, bookId: BookId): Promise<boolean> {
    return this.entries.delete(`${userId.value}:${bookId.value}`);
  }

  async deleteById(id: ReadingStatusId): Promise<boolean> {
    const entry = [...this.entries.entries()].find(([, s]) => s.id.equals(id));
    if (!entry) return false;
    return this.entries.delete(entry[0]);
  }

  hasBook(bookId: BookId): boolean {
    return [...this.entries.values()].some((e) => e.bookId.equals(bookId));
  }

  hasEntry(userId: UserId, bookId: BookId): boolean {
    return this.entries.has(`${userId.value}:${bookId.value}`);
  }
}

export class InMemoryReadingSessionRepository implements IReadingSessionRepository {
  private readonly sessions = new Map<string, ReadingSession>();

  async findById(id: ReadingSessionId): Promise<ReadingSession | null> {
    return this.sessions.get(id.value) ?? null;
  }

  async findActiveByUser(userId: UserId): Promise<ReadingSession | null> {
    return [...this.sessions.values()].find((s) => s.userId.equals(userId) && s.isActive) ?? null;
  }

  async findCompletedSessions(userId: UserId, since?: Date): Promise<CompletedSessionActivity[]> {
    return [...this.sessions.values()]
      .filter(
        (s) => s.userId.equals(userId) && s.endedAt !== null && (!since || s.endedAt >= since),
      )
      .map((s) => ({
        endedAt: s.endedAt!,
        countedMinutes: s.countedMinutes,
        pagesRead: s.pagesRead,
      }))
      .sort((a, b) => b.endedAt.getTime() - a.endedAt.getTime());
  }

  async statsForUser(userId: UserId): Promise<ReadingStats> {
    const finished = [...this.sessions.values()].filter(
      (s) => s.userId.equals(userId) && !s.isActive,
    );
    return {
      totalMinutes: finished.reduce((sum, s) => sum + s.countedMinutes, 0),
      sessionsCount: finished.length,
    };
  }

  async save(session: ReadingSession): Promise<void> {
    this.sessions.set(session.id.value, session);
  }

  async delete(id: ReadingSessionId): Promise<void> {
    this.sessions.delete(id.value);
  }

  // Readers are served one at a time here, so there is nothing to lock.
  async withReaderLock<T>(
    _userId: UserId,
    work: (sessions: IReadingSessionRepository) => Promise<T>,
  ): Promise<T> {
    return work(this);
  }
}

export class InMemoryUserRepository implements IUserRepository {
  private readonly users = new Map<string, User>();

  async findById(id: UserId): Promise<User | null> {
    return this.users.get(id.value) ?? null;
  }

  async findByUsername(username: Username): Promise<User | null> {
    const wanted = username.value.toLowerCase();
    return [...this.users.values()].find((u) => u.username.value.toLowerCase() === wanted) ?? null;
  }

  async findByIds(ids: UserId[]): Promise<User[]> {
    return ids.map((id) => this.users.get(id.value)).filter((u): u is User => u !== undefined);
  }

  async search(query: string, limit: number): Promise<User[]> {
    const trimmed = query.trim().replace(/^@/, '').toLowerCase();
    if (!trimmed) return [];
    return [...this.users.values()]
      .filter(
        (u) =>
          u.username.value.toLowerCase().includes(trimmed) ||
          u.displayName.toLowerCase().includes(trimmed),
      )
      .slice(0, limit);
  }

  async add(user: User): Promise<void> {
    if (this.users.has(user.id.value)) {
      throw new BusinessRuleViolationError('Your profile already exists');
    }
    if ([...this.users.values()].some((u) => u.email.equals(user.email))) {
      throw new BusinessRuleViolationError('This email is already registered');
    }
    await this.save(user);
  }

  async save(user: User): Promise<void> {
    const holder = await this.findByUsername(user.username);
    if (holder && !holder.id.equals(user.id)) throw new UsernameTakenError();
    this.users.set(user.id.value, user);
  }
}

export class InMemoryStreakRepository implements IStreakRepository {
  private readonly streaks = new Map<string, ReadingStreak>();

  async findByUser(userId: UserId): Promise<ReadingStreak> {
    const stored = this.streaks.get(userId.value);
    // A copy, as a database would give, so unsaved changes never leak.
    return stored
      ? ReadingStreak.reconstitute({ ...stateOf(stored) })
      : ReadingStreak.startFor(userId);
  }

  async save(streak: ReadingStreak): Promise<void> {
    this.streaks.set(streak.userId.value, ReadingStreak.reconstitute(stateOf(streak)));
  }
}

const stateOf = (streak: ReadingStreak) => ({
  userId: streak.userId,
  streakType: streak.streakType,
  currentStreak: streak.currentStreak,
  longestStreak: streak.longestStreak,
  lastReadDate: streak.lastReadDate,
});

export class InMemoryChallengeGroupRepository implements IChallengeGroupRepository {
  private readonly groups = new Map<string, ChallengeGroup>();

  async findById(id: GroupId): Promise<ChallengeGroup | null> {
    return this.groups.get(id.value) ?? null;
  }

  async findByMember(userId: UserId): Promise<ChallengeGroup[]> {
    return [...this.groups.values()].filter((g) => g.isMember(userId));
  }

  async findDiscoverable(readerId: UserId, search: string): Promise<ChallengeGroup[]> {
    const term = search.trim().toLowerCase();
    return [...this.groups.values()].filter(
      (g) =>
        g.privacy.isPublic &&
        !g.isMember(readerId) &&
        (term === '' || g.name.value.toLowerCase().includes(term)),
    );
  }

  async add(group: ChallengeGroup): Promise<void> {
    this.groups.set(group.id.value, group);
  }
}

export class InMemoryGroupRosterRepository implements IGroupRosterRepository {
  private readonly rosters = new Map<string, GroupRoster>();

  /** Registers a group, as creating a challenge or a club would. */
  put(roster: GroupRoster): void {
    this.rosters.set(roster.groupId.value, roster);
  }

  async findById(id: GroupId): Promise<GroupRoster | null> {
    return this.rosters.get(id.value) ?? null;
  }

  async addMember(groupId: GroupId, membership: Membership): Promise<void> {
    const r = this.rosters.get(groupId.value);
    if (!r) return;
    this.put(
      new GroupRoster(r.groupId, r.name, r.kind, r.adminId, [...r.members, membership], r.privacy),
    );
  }

  async removeMember(groupId: GroupId, userId: UserId): Promise<void> {
    const r = this.rosters.get(groupId.value);
    if (!r) return;
    const rest = r.members.filter((m) => !m.userId.equals(userId));
    this.put(new GroupRoster(r.groupId, r.name, r.kind, r.adminId, rest, r.privacy));
  }

  /** Cover URL by group id (#217). */
  readonly covers = new Map<string, string | null>();

  async setCover(groupId: GroupId, coverUrl: string | null): Promise<void> {
    this.covers.set(groupId.value, coverUrl);
  }
}

export class InMemoryFriendRepository implements IFriendRepository {
  private readonly pairs = new Set<string>();
  private readonly friendships = new Map<string, Friendship>();

  async createRequest(
    friendship: Friendship,
  ): Promise<{ friendship: Friendship; created: boolean }> {
    const existing = await this.findBetween(friendship.requesterId, friendship.addresseeId);
    if (existing?.isOpen) {
      return { friendship: existing, created: false };
    }
    await this.save(friendship);
    return { friendship, created: true };
  }

  befriend(a: UserId, b: UserId): void {
    this.pairs.add(`${a.value}:${b.value}`);
    this.pairs.add(`${b.value}:${a.value}`);
  }

  async areFriends(a: UserId, b: UserId): Promise<boolean> {
    return this.pairs.has(`${a.value}:${b.value}`);
  }

  async friendsOf(userId: UserId): Promise<FriendView[]> {
    return [...this.pairs]
      .filter((p) => p.startsWith(`${userId.value}:`))
      .map((p) => ({ userId: p.split(':')[1]!, displayName: '', username: '', photoUrl: null }));
  }

  async findById(id: FriendshipId): Promise<Friendship | null> {
    return this.friendships.get(id.value) ?? null;
  }

  async findBetween(a: UserId, b: UserId): Promise<Friendship | null> {
    return (
      [...this.friendships.values()].find(
        (f) =>
          (f.requesterId.equals(a) && f.addresseeId.equals(b)) ||
          (f.requesterId.equals(b) && f.addresseeId.equals(a)),
      ) ?? null
    );
  }

  async pendingFor(addresseeId: UserId): Promise<Friendship[]> {
    return [...this.friendships.values()].filter(
      (f) => f.addresseeId.equals(addresseeId) && f.status === 'pending',
    );
  }

  async save(friendship: Friendship): Promise<void> {
    this.friendships.set(friendship.id.value, friendship);
    if (friendship.status === 'accepted') {
      this.befriend(friendship.requesterId, friendship.addresseeId);
    } else {
      this.pairs.delete(`${friendship.requesterId.value}:${friendship.addresseeId.value}`);
      this.pairs.delete(`${friendship.addresseeId.value}:${friendship.requesterId.value}`);
    }
  }

  async delete(id: FriendshipId): Promise<void> {
    const f = this.friendships.get(id.value);
    if (f) {
      this.pairs.delete(`${f.requesterId.value}:${f.addresseeId.value}`);
      this.pairs.delete(`${f.addresseeId.value}:${f.requesterId.value}`);
    }
    this.friendships.delete(id.value);
  }
}

export class InMemoryGroupInviteRepository implements IGroupInviteRepository {
  private readonly invites = new Map<string, GroupInvite>();

  async createInvite(invite: GroupInvite): Promise<void> {
    await this.save(invite);
  }

  async findById(id: InviteId): Promise<GroupInvite | null> {
    return this.invites.get(id.value) ?? null;
  }

  async hasPending(groupId: GroupId, inviteeId: UserId): Promise<boolean> {
    return [...this.invites.values()].some(
      (i) => i.groupId.equals(groupId) && i.inviteeId.equals(inviteeId) && i.status === 'pending',
    );
  }

  async pendingFor(inviteeId: UserId): Promise<PendingInvite[]> {
    return [...this.invites.values()]
      .filter((i) => i.inviteeId.equals(inviteeId) && i.status === 'pending')
      .map((invite) => ({ invite, groupName: '', groupKind: 'book-club', inviterName: '' }));
  }

  async pendingForGroup(groupId: GroupId): Promise<GroupInvite[]> {
    return [...this.invites.values()].filter(
      (i) => i.groupId.equals(groupId) && i.status === 'pending',
    );
  }

  async save(invite: GroupInvite): Promise<void> {
    this.invites.set(invite.id.value, invite);
  }
}

export class InMemoryBookClubRepository implements IBookClubRepository {
  private readonly clubs = new Map<string, BookClub>();

  async findById(id: GroupId): Promise<BookClub | null> {
    return this.clubs.get(id.value) ?? null;
  }

  async findByMember(userId: UserId): Promise<BookClub[]> {
    return [...this.clubs.values()].filter((c) => c.isMember(userId));
  }

  async findDiscoverable(readerId: UserId, search: string): Promise<BookClub[]> {
    const term = search.trim().toLowerCase();
    return [...this.clubs.values()].filter(
      (c) =>
        c.privacy.isPublic &&
        !c.isMember(readerId) &&
        (term === '' || c.name.value.toLowerCase().includes(term)),
    );
  }

  async save(club: BookClub): Promise<void> {
    this.clubs.set(club.id.value, club);
  }
}

export class InMemoryBookPollRepository implements IBookPollRepository {
  private readonly polls: BookPoll[] = [];

  async findCurrent(groupId: GroupId): Promise<BookPoll | null> {
    return (
      [...this.polls].reverse().find((p) => p.groupId.equals(groupId) && p.closedAt === null) ??
      null
    );
  }

  async save(poll: BookPoll): Promise<void> {
    if (!this.polls.includes(poll)) this.polls.push(poll);
  }
}

export class InMemoryChatMessageRepository implements IChatMessageRepository {
  private readonly messages: ChatMessage[] = [];
  private nextSeq = 1;

  async append(message: ChatMessage): Promise<{ message: ChatMessage; created: boolean }> {
    const existing = this.messages.find(
      (m) =>
        message.clientId !== null &&
        m.clientId?.equals(message.clientId) &&
        m.authorId?.equals(message.authorId!),
    );
    if (existing) return { message: existing, created: false };
    const stored = ChatMessage.reconstitute({
      id: message.id,
      seq: this.nextSeq++,
      groupId: message.groupId,
      authorId: message.authorId,
      clientId: message.clientId,
      kind: message.kind,
      body: message.body,
      imagePath: message.imagePath,
      createdAt: message.createdAt,
      editedAt: message.editedAt,
      deletedAt: message.deletedAt,
    });
    this.messages.push(stored);
    return { message: stored, created: true };
  }

  async findById(groupId: GroupId, id: MessageId): Promise<ChatMessage | null> {
    return this.messages.find((m) => m.groupId.equals(groupId) && m.id.equals(id)) ?? null;
  }

  async page(groupId: GroupId, cursor: MessageCursor, limit: number): Promise<ChatMessage[]> {
    const inGroup = this.messages.filter((m) => m.groupId.equals(groupId));
    if (cursor.after !== undefined) {
      return inGroup.filter((m) => m.seq! > cursor.after!).slice(0, limit);
    }
    const older =
      cursor.before !== undefined ? inGroup.filter((m) => m.seq! < cursor.before!) : inGroup;
    return older.slice(-limit);
  }

  async markEdited(message: ChatMessage): Promise<void> {
    const i = this.messages.findIndex((m) => m.id.equals(message.id));
    this.messages[i] = message;
  }

  async markDeleted(message: ChatMessage): Promise<void> {
    const i = this.messages.findIndex((m) => m.id.equals(message.id));
    this.messages[i] = message;
  }
}

export class InMemoryGroupMembership implements GroupMembership {
  private readonly roles = new Map<string, MemberRole>();

  add(groupId: GroupId, userId: UserId, role: MemberRole = 'member'): void {
    this.roles.set(`${groupId.value}:${userId.value}`, role);
  }

  async roleOf(groupId: GroupId, userId: UserId): Promise<MemberRole | null> {
    return this.roles.get(`${groupId.value}:${userId.value}`) ?? null;
  }
}

export class InMemoryFolderRepository implements IFolderRepository {
  private readonly folders = new Map<string, Folder>();
  private readonly members = new Map<string, Set<string>>();

  async listForUser(userId: UserId): Promise<FolderView[]> {
    return [...this.folders.values()]
      .filter((folder) => folder.userId.equals(userId))
      .sort((a, b) => a.name.value.localeCompare(b.name.value))
      .map((folder) => ({
        id: folder.id.value,
        name: folder.name.value,
        count: this.members.get(folder.id.value)?.size ?? 0,
        createdAt: folder.createdAt.toISOString(),
      }));
  }

  async findById(id: FolderId): Promise<Folder | null> {
    return this.folders.get(id.value) ?? null;
  }

  async findByName(userId: UserId, name: FolderName): Promise<Folder | null> {
    return (
      [...this.folders.values()].find(
        (folder) => folder.userId.equals(userId) && folder.name.matches(name),
      ) ?? null
    );
  }

  async save(folder: Folder): Promise<void> {
    this.folders.set(folder.id.value, folder);
  }

  async delete(id: FolderId): Promise<boolean> {
    this.members.delete(id.value);
    return this.folders.delete(id.value);
  }

  async addBook(folderId: FolderId, bookId: BookId): Promise<boolean> {
    const books = this.members.get(folderId.value) ?? new Set<string>();
    if (books.has(bookId.value)) return false;
    books.add(bookId.value);
    this.members.set(folderId.value, books);
    return true;
  }

  async removeBook(folderId: FolderId, bookId: BookId): Promise<boolean> {
    return this.members.get(folderId.value)?.delete(bookId.value) ?? false;
  }

  async countBooks(folderId: FolderId): Promise<number> {
    return this.members.get(folderId.value)?.size ?? 0;
  }
}

export class InMemoryTagRepository implements ITagRepository {
  private readonly tags = new Map<string, Tag>();
  private readonly books = new Map<string, Set<string>>();

  async listForUser(userId: UserId): Promise<TagView[]> {
    return [...this.tags.values()]
      .filter((tag) => tag.userId.equals(userId))
      .sort((a, b) => a.name.value.localeCompare(b.name.value))
      .map((tag) => ({
        id: tag.id.value,
        name: tag.name.value,
        count: this.books.get(tag.id.value)?.size ?? 0,
      }));
  }

  async findById(id: TagId): Promise<Tag | null> {
    return this.tags.get(id.value) ?? null;
  }

  async findByName(userId: UserId, name: TagName): Promise<Tag | null> {
    return (
      [...this.tags.values()].find((tag) => tag.userId.equals(userId) && tag.name.equals(name)) ??
      null
    );
  }

  async saveOrFind(tag: Tag): Promise<Tag> {
    const existing = await this.findByName(tag.userId, tag.name);
    if (existing) return existing;
    this.tags.set(tag.id.value, tag);
    return tag;
  }

  async delete(id: TagId): Promise<void> {
    this.tags.delete(id.value);
    this.books.delete(id.value);
  }

  async addBook(tagId: TagId, bookId: BookId): Promise<void> {
    const books = this.books.get(tagId.value) ?? new Set<string>();
    books.add(bookId.value);
    this.books.set(tagId.value, books);
  }

  async removeBook(tagId: TagId, bookId: BookId): Promise<boolean> {
    return this.books.get(tagId.value)?.delete(bookId.value) ?? false;
  }

  async countBooks(tagId: TagId): Promise<number> {
    return this.books.get(tagId.value)?.size ?? 0;
  }
}

/** Records the system messages other features post, instead of a chat. */
export class RecordingSystemMessages implements SystemMessages {
  readonly posts: { groupId: GroupId; text: string }[] = [];

  async postSystem(groupId: GroupId, text: string): Promise<void> {
    this.posts.push({ groupId, text });
  }

  get texts(): string[] {
    return this.posts.map((p) => p.text);
  }
}

/** Records the group events a use case publishes, instead of reacting to them. */
export class RecordingGroupEvents implements GroupEventListener {
  readonly events: GroupEvent[] = [];

  async groupChanged(event: GroupEvent): Promise<void> {
    this.events.push(event);
  }

  get kinds(): GroupEvent['kind'][] {
    return this.events.map((e) => e.kind);
  }
}

export class InMemoryReviewRepository implements IReviewRepository {
  private readonly reviews = new Map<string, Review>();

  async findByUserAndBook(userId: UserId, bookId: BookId): Promise<Review | null> {
    return this.reviews.get(`${userId.value}:${bookId.value}`) ?? null;
  }

  async save(review: Review): Promise<void> {
    this.reviews.set(`${review.userId.value}:${review.bookId.value}`, review);
  }

  async delete(userId: UserId, bookId: BookId): Promise<boolean> {
    return this.reviews.delete(`${userId.value}:${bookId.value}`);
  }
}

/** Records the calls; the visibility rules are covered by the integration tests. */
export class InMemoryReviewQuery implements ReviewQuery {
  readonly profileCalls: string[] = [];

  async forBook(): Promise<BookReviewsView> {
    return { mine: null, friends: [], publicReviews: [], publicAverage: null, publicCount: 0 };
  }

  async forUser(userId: UserId): Promise<ProfileReviewView[]> {
    this.profileCalls.push(userId.value);
    return [];
  }
}

/** Object store kept in memory (#217): `upload` stands in for the browser's direct upload. */
export class InMemoryImageStorage implements ImageStorage {
  readonly objects = new Set<string>();

  upload(bucket: ImageBucket, path: string): void {
    this.objects.add(`${bucket}/${path}`);
  }

  async signUpload(bucket: ImageBucket, path: string): Promise<UploadTicket> {
    return { bucket, path, token: `token-for-${path}` };
  }

  async exists(bucket: ImageBucket, path: string): Promise<boolean> {
    return this.objects.has(`${bucket}/${path}`);
  }

  publicUrl(bucket: ImageBucket, path: string): string {
    return `https://storage.test/public/${bucket}/${path}`;
  }

  async signedUrls(bucket: ImageBucket, paths: string[], seconds: number) {
    return new Map(
      paths.map((p) => [p, `https://storage.test/sign/${bucket}/${p}?ttl=${seconds}`]),
    );
  }
}

export class InMemoryReadingGoalRepository implements IReadingGoalRepository {
  private readonly goals = new Map<string, ReadingGoal>();

  async findById(id: ReadingGoalId): Promise<ReadingGoal | null> {
    return this.goals.get(id.value) ?? null;
  }

  async findForUser(userId: UserId, year?: GoalYear): Promise<ReadingGoal[]> {
    return [...this.goals.values()]
      .filter((g) => g.isOwnedBy(userId) && (!year || g.year.value === year.value))
      .sort((a, b) => b.year.value - a.year.value || a.metric.localeCompare(b.metric));
  }

  async findFor(userId: UserId, year: GoalYear, metric: GoalMetric): Promise<ReadingGoal | null> {
    return (
      [...this.goals.values()].find((g) => g.isOwnedBy(userId) && g.covers(year, metric)) ?? null
    );
  }

  async add(goal: ReadingGoal): Promise<void> {
    this.ensureFree(goal);
    this.goals.set(goal.id.value, goal);
  }

  async save(goal: ReadingGoal): Promise<void> {
    this.ensureFree(goal);
    this.goals.set(goal.id.value, goal);
  }

  async delete(id: ReadingGoalId): Promise<void> {
    this.goals.delete(id.value);
  }

  private ensureFree(goal: ReadingGoal): void {
    const taken = [...this.goals.values()].some(
      (g) => !g.id.equals(goal.id) && g.isOwnedBy(goal.userId) && g.covers(goal.year, goal.metric),
    );
    if (taken) throw new GoalTakenError(goal.year, goal.metric);
  }
}
