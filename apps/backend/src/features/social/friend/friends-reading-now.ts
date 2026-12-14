import type { IBookRepository } from '../../book/book-repository.js';
import type { IReadingSessionRepository } from '../../reading/session/reading-session-repository.js';
import { UserId } from '../../user/user.js';
import type { IFriendRepository } from './friend-repository.js';

/** A friend with a running reading session, as Home shows them (F-SOC-04). */
export interface FriendReadingNow {
  userId: string;
  displayName: string;
  username: string;
  /** Profile picture; null shows the initials. */
  photoUrl: string | null;
  book: { id: string; title: string; coverUrl: string | null };
  startedAt: Date;
}

/**
 * Which of a reader's friends are reading right now (F-SOC-04). "Reading now" is a
 * session that started and has not stopped. Only accepted friends are asked, so a
 * stranger's session can never show up.
 */
export class FriendsReadingNowService {
  constructor(
    private readonly friends: IFriendRepository,
    private readonly sessions: IReadingSessionRepository,
    private readonly books: IBookRepository,
  ) {}

  /** The reader's friends with a running session, the most recently started first. */
  async readingNowFor(userId: unknown): Promise<FriendReadingNow[]> {
    const friends = await this.friends.friendsOf(UserId.of(userId));
    const running = await Promise.all(
      friends.map(async (friend) => ({
        friend,
        session: await this.sessions.findActiveByUser(UserId.of(friend.userId)),
      })),
    );
    const active = running.filter((r) => r.session !== null);
    if (active.length === 0) return [];

    const books = await this.books.findByIds(active.map((r) => r.session!.bookId));
    const byId = new Map(books.map((b) => [b.id.value, b]));

    const result: FriendReadingNow[] = [];
    for (const { friend, session } of active) {
      const book = byId.get(session!.bookId.value);
      if (!book) continue;
      result.push({
        userId: friend.userId,
        displayName: friend.displayName,
        username: friend.username,
        photoUrl: friend.photoUrl,
        book: { id: book.id.value, title: book.title.value, coverUrl: book.coverUrl },
        startedAt: session!.startedAt,
      });
    }
    return result.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  }
}

export interface FriendReadingNowDto {
  userId: string;
  displayName: string;
  username: string;
  photoUrl: string | null;
  book: { id: string; title: string; coverUrl: string | null };
  startedAt: string;
}

export function toFriendReadingNowDto(r: FriendReadingNow): FriendReadingNowDto {
  return { ...r, book: { ...r.book }, startedAt: r.startedAt.toISOString() };
}
