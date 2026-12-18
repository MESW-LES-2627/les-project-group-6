import { and, desc, eq, isNotNull, isNull, lte, max, ne, sum } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  bookClubRounds,
  member,
  readingSessions,
  readingStatus,
  users,
} from '../../database/schema.js';
import type { UserId } from '../user/user.js';
import {
  finishedClubBook,
  type BadgeActivity,
  type CompletedSessionBadgeActivity,
} from './badge-rules.js';

export async function isActiveBadgeSession(
  db: NodePgDatabase,
  userId: UserId,
  sessionId: string,
): Promise<boolean> {
  const [session] = await db
    .select({ id: readingSessions.id })
    .from(readingSessions)
    .where(
      and(
        eq(readingSessions.id, sessionId),
        eq(readingSessions.userId, userId.value),
        isNull(readingSessions.endedAt),
      ),
    )
    .for('update');
  return session !== undefined;
}

export async function readCompletedSessionBadgeActivity(
  db: NodePgDatabase,
  userId: UserId,
  sessionId: string,
): Promise<CompletedSessionBadgeActivity | null> {
  const [session] = await db
    .select({ endedAt: readingSessions.endedAt, timezone: users.timezone })
    .from(readingSessions)
    .innerJoin(users, eq(users.id, readingSessions.userId))
    .where(and(eq(readingSessions.id, sessionId), eq(readingSessions.userId, userId.value)));
  if (!session?.endedAt) return null;

  const [previous] = await db
    .select({ endedAt: readingSessions.endedAt })
    .from(readingSessions)
    .where(
      and(
        eq(readingSessions.userId, userId.value),
        ne(readingSessions.id, sessionId),
        lte(readingSessions.endedAt, session.endedAt),
      ),
    )
    .orderBy(desc(readingSessions.endedAt))
    .limit(1);
  return {
    endedAt: new Date(session.endedAt),
    timezone: session.timezone,
    previousEnd: previous?.endedAt ? new Date(previous.endedAt) : null,
  };
}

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
