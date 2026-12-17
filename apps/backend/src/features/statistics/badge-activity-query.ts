import { and, eq, isNotNull, max, sum } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  bookClubRounds,
  member,
  readingSessions,
  readingStatus,
  users,
} from '../../database/schema.js';
import type { UserId } from '../user/user.js';
import { finishedClubBook, type BadgeActivity } from './badge-rules.js';

export async function readBadgeActivity(
  db: NodePgDatabase,
  userId: UserId,
): Promise<BadgeActivity> {
  const reader = userId.value;
  const books = await db
    .select({
      bookId: readingStatus.bookId,
      finishedOn: readingStatus.finishedOn,
      updatedAt: readingStatus.updatedAt,
    })
    .from(readingStatus)
    .where(and(eq(readingStatus.userId, reader), eq(readingStatus.status, 'finished')));
  const [streak] = await db
    .select({ days: users.longestStreak })
    .from(users)
    .where(eq(users.id, reader));
  const [sessions] = await db
    .select({
      total: sum(readingSessions.countedMinutes).mapWith(Number),
      longest: max(readingSessions.countedMinutes),
    })
    .from(readingSessions)
    .where(and(eq(readingSessions.userId, reader), isNotNull(readingSessions.endedAt)));
  const rounds = await db
    .select({
      bookId: bookClubRounds.bookId,
      start: bookClubRounds.start,
      deadline: bookClubRounds.deadline,
      joinedAt: member.joinedAt,
    })
    .from(member)
    .innerJoin(bookClubRounds, eq(bookClubRounds.bookClubId, member.groupId))
    .where(eq(member.userId, reader));

  return {
    booksFinished: books.length,
    streakDays: streak?.days ?? 0,
    countedMinutes: sessions?.total ?? 0,
    longestSession: sessions?.longest ?? 0,
    clubBooksFinished: Number(finishedClubBook(books, rounds)),
  };
}
