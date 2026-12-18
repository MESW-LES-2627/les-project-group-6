import {
  BusinessRuleViolationError,
  InvalidValueError,
  NotFoundError,
} from '../../utils/errors.js';
import type { AuthIdentity } from '../auth/auth-provider.js';
import type { FriendView, IFriendRepository } from '../social/friend/friend-repository.js';
import type { FriendshipRelation } from '../social/friend/friend.js';
import type { LibraryItemView, LibraryQuery } from '../library/library-query.js';
import type { IReadingSessionRepository } from '../reading/session/reading-session-repository.js';
import type { Clock } from '../../utils/clock.js';
import { CanSeeProfilePart } from './profile-visibility.js';
import type { BadgeQuery, EarnedBadge } from '../statistics/badge-query.js';
import { StreakService, type StreakSummaryDto } from '../statistics/streak-service.js';
import type { IUserRepository } from './user-repository.js';
import { User, UserId, Username, UsernameTakenError, withoutHandle } from './user.js';
import { Visibility, type ProfilePart } from './visibility.js';

export interface CreateProfileInput {
  username: unknown;
  displayName: unknown;
  timezone?: unknown;
}

export interface UpdateProfileInput {
  displayName?: unknown;
  timezone?: unknown;
  bio?: unknown;
  /** `public` or `private` (F-PROF-02): the shortcut that sets every part at once. */
  profileVisibility?: unknown;
  /** #287: some parts and their audience, e.g. `{ reviews: 'only_me' }`. */
  visibility?: unknown;
}

export type FriendshipStatusWithViewer = 'self' | FriendshipRelation;

export interface UserProfileView {
  id: string;
  username: string;
  displayName: string;
  photoUrl: string | null;
  bio: string | null;
  timezone: string;
  profileVisibility: 'public' | 'private';
  createdAt: string;
  isSelf: boolean;
  /**
   * True when the viewer may see at least one part of the profile (#287). False only
   * when every part is hidden from them: then the page shows just the name and picture.
   */
  isVisible: boolean;
  /** #287: the parts of this profile hidden from the viewer; their fields are null or 0. */
  hiddenParts: ProfilePart[];
  friendshipStatus: FriendshipStatusWithViewer;
  friendRequestId: string | null;
  /** The same streak summary as `GET /me/streak`; null when the profile is hidden. */
  streak: StreakSummaryDto | null;
  /**
   * Books in progress and finished (F-PROF-01), without the reader's private folders and
   * tags; null when the profile is hidden.
   */
  books: LibraryItemView[] | null;
  /** #287: the reader's friends (F-SOC-01); null when their friends list is hidden. */
  friends: FriendView[] | null;
  /** Only permanent awards are shown. Null when the reader's stats are hidden (#287). */
  badges: EarnedBadge[] | null;
  totalMinutes: number;
  sessionsCount: number;
}

export interface UserSearchResultDto {
  id: string;
  username: string;
  displayName: string;
  photoUrl: string | null;
  bio: string | null;
  profileVisibility: 'public' | 'private';
}

/** What a profile shows of a library: books being read or finished, folders and tags left out. */
// #178: reader-added books are private until approved (#180), so only the owner sees them.
const shownBooks = (library: LibraryItemView[], isSelf: boolean): LibraryItemView[] =>
  library
    .filter((item) => item.status === 'in-progress' || item.status === 'finished')
    .filter((item) => isSelf || item.book.isPublic)
    .map((item) => ({ ...item, folderIds: [], tagIds: [] }));

/** The part of a profile that only a viewer allowed to see it gets (F-PROF-02). */
type ProfileContent = Pick<
  UserProfileView,
  'streak' | 'books' | 'friends' | 'badges' | 'totalMinutes' | 'sessionsCount'
>;

/** The parts the profile page shows; activity and "reading now" live on Home (#287). */
const PROFILE_PAGE_PARTS: ProfilePart[] = ['books', 'stats', 'reviews', 'friendsList'];

const asText = (raw: unknown, field: string): string => {
  if (typeof raw !== 'string') throw new InvalidValueError(`${field} is required`);
  return raw;
};

// Application service for user profiles and identity (F-AUTH-01, F-PROF-02, F-SOC-02).
export class UserService {
  constructor(
    private readonly users: IUserRepository,
    private readonly friends?: IFriendRepository,
    private readonly sessions?: IReadingSessionRepository,
    private readonly now: Clock = () => new Date(),
    private readonly streaks?: StreakService,
    private readonly library?: Pick<LibraryQuery, 'forUser'>,
    private readonly badges?: Pick<BadgeQuery, 'earnedFor'>,
  ) {}

  /** Creates the `users` row the first time a Supabase account is used. */
  async createProfile(identity: AuthIdentity, input: CreateProfileInput): Promise<User> {
    if (!identity.email) {
      throw new InvalidValueError('Your account has no email address');
    }
    if (await this.users.findById(identity.userId)) {
      throw new BusinessRuleViolationError('Your profile already exists');
    }
    const username = Username.parse(asText(input.username, 'Username'));
    if (await this.users.findByUsername(username)) throw new UsernameTakenError();

    const user = User.register({
      id: identity.userId,
      email: identity.email,
      username,
      displayName: asText(input.displayName, 'Display name'),
      timezone: input.timezone === undefined ? undefined : asText(input.timezone, 'Timezone'),
    });
    // Insert-only: a concurrent request for the same account or username fails with 409.
    await this.users.add(user);
    return user;
  }

  async updateProfile(user: User, input: UpdateProfileInput): Promise<User> {
    if (input.displayName !== undefined) user.rename(asText(input.displayName, 'Display name'));
    if (input.timezone !== undefined) user.moveTo(asText(input.timezone, 'Timezone'));
    if (input.bio !== undefined) user.describe(input.bio);
    if (input.profileVisibility === 'public') user.makeProfilePublic();
    else if (input.profileVisibility === 'private') user.makeProfilePrivate();
    else if (input.profileVisibility !== undefined) {
      throw new InvalidValueError("Profile visibility must be 'public' or 'private'");
    }
    // After the shortcut, so "public, but reviews only me" can be sent at once.
    if (input.visibility !== undefined) {
      user.changeVisibility(Visibility.parseChange(input.visibility));
    }
    await this.users.save(user);
    return user;
  }

  /** Public check used by the sign-up form before the account is created. */
  async isUsernameAvailable(raw: unknown): Promise<boolean> {
    const username = Username.parse(raw);
    return (await this.users.findByUsername(username)) === null;
  }

  /**
   * Returns another user's profile by username, taking into account profile privacy
   * (F-PROF-02) and friendship status with the viewer (F-SOC-02).
   */
  async getProfileByUsername(rawUsername: unknown, viewerId: unknown): Promise<UserProfileView> {
    const viewer = UserId.of(viewerId);
    const target = await this.findByUsername(rawUsername);
    const isSelf = target.id.equals(viewer);
    const relation = await this.relationBetween(viewer, target, isSelf);

    // #287: each part is decided on its own, against the target's settings.
    const rule = new CanSeeProfilePart(target.id, target.visibility);
    const isFriend = relation.status === 'friends';
    const hiddenParts = PROFILE_PAGE_PARTS.filter(
      (part) => !rule.isSatisfiedBy(viewer, isFriend, part),
    );
    const isVisible = hiddenParts.length < PROFILE_PAGE_PARTS.length;
    const content = await this.visibleContent(target, isSelf, {
      books: !hiddenParts.includes('books'),
      stats: !hiddenParts.includes('stats'),
      friendsList: !hiddenParts.includes('friendsList'),
    });

    return {
      id: target.id.value,
      username: target.username.value,
      displayName: target.displayName,
      photoUrl: target.photoUrl,
      // F-PROF-02: a fully hidden profile shows only the name and picture.
      bio: isVisible ? target.bio : null,
      timezone: target.timezone,
      profileVisibility: target.profileVisibility,
      createdAt: target.createdAt.toISOString(),
      isSelf,
      isVisible,
      hiddenParts,
      friendshipStatus: relation.status,
      friendRequestId: relation.requestId,
      ...content,
    };
  }

  /**
   * Searches users by username or display name (F-SOC-02, F-EXP-01).
   * Strips any leading `@` and trims query. Returns empty array if query length < 2.
   */
  async searchUsers(rawQuery: string, limit = 20): Promise<UserSearchResultDto[]> {
    const query = withoutHandle(rawQuery);
    if (query.length < 2) return [];

    const found = await this.users.search(query, limit);
    return found.map((u) => ({
      id: u.id.value,
      username: u.username.value,
      displayName: u.displayName,
      photoUrl: u.photoUrl,
      bio: u.bio,
      profileVisibility: u.profileVisibility,
    }));
  }

  /** A username as typed in a profile link; an invalid one is a profile that does not exist. */
  private async findByUsername(raw: unknown): Promise<User> {
    let username: Username;
    try {
      username = Username.parse(raw);
    } catch {
      throw new NotFoundError('User');
    }
    const user = await this.users.findByUsername(username);
    if (!user) throw new NotFoundError('User');
    return user;
  }

  /** The friendship as the viewer sees it, and the request they can still answer or cancel. */
  private async relationBetween(
    viewer: UserId,
    target: User,
    isSelf: boolean,
  ): Promise<{ status: FriendshipStatusWithViewer; requestId: string | null }> {
    if (isSelf) return { status: 'self', requestId: null };
    const friendship = await this.friends?.findBetween(viewer, target.id);
    const status = friendship?.relationTo(viewer) ?? 'none';
    const pending = status === 'pending_sent' || status === 'pending_received';
    return { status, requestId: pending ? friendship!.id.value : null };
  }

  /**
   * What a profile shows of the parts the viewer may see (#287): stats, streak and badges
   * under `stats`, the shelf under `books`, the friends under `friendsList`. A hidden part
   * is never even loaded.
   */
  private async visibleContent(
    target: User,
    isSelf: boolean,
    shows: { books: boolean; stats: boolean; friendsList: boolean },
  ): Promise<ProfileContent> {
    const stats =
      shows.stats && this.sessions
        ? await this.sessions.statsForUser(target.id)
        : { totalMinutes: 0, sessionsCount: 0 };
    const at = this.now();
    let streak: ProfileContent['streak'] = null;
    if (shows.stats) {
      streak = this.streaks
        ? await this.streaks.summaryFor(target, at)
        : StreakService.emptySummary(target, at);
    }
    let books: ProfileContent['books'] = null;
    if (shows.books) {
      books = this.library ? shownBooks(await this.library.forUser(target.id), isSelf) : [];
    }
    let friends: ProfileContent['friends'] = null;
    if (shows.friendsList) {
      friends = this.friends ? await this.friends.friendsOf(target.id) : [];
    }
    const badges = shows.stats ? ((await this.badges?.earnedFor(target.id)) ?? []) : null;
    return { streak, books, friends, badges, ...stats };
  }
}
