// @req F-GRP-04 F-GRP-03
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Book } from '../../src/features/book/book.js';
import {
  ChallengeGroup,
  ChallengePeriod,
  type ChallengeGroupState,
  MetricGoal,
  WinMetric,
  type WinMetricType,
} from '../../src/features/challenge-group/challenge-group.js';
import {
  BooksFinishedScore,
  PagesReadScore,
  StandingsQuery,
} from '../../src/features/challenge-group/standings-query.js';
import { GroupId, GroupName } from '../../src/features/group/group.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const ANA = 'a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const BEN = 'b2eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
const TABLES = ['users', 'books', 'reading_sessions', 'reading_status'];

/**
 * A challenge from 5 to 11 November. Ana (admin) joined on 3 November, before the
 * start; Ben joined on 6 November at noon, during the challenge.
 */
const challenge = (metric: WinMetricType): ChallengeGroup =>
  ChallengeGroup.reconstitute(challengeState(metric));

const challengeState = (metric: WinMetricType): ChallengeGroupState => ({
  id: GroupId.generate(),
  name: GroupName.of('November'),
  description: '',
  adminId: UserId.of(ANA),
  members: [
    { userId: UserId.of(ANA), role: 'admin', joinedAt: new Date('2026-11-03T09:00:00Z') },
    { userId: UserId.of(BEN), role: 'member', joinedAt: new Date('2026-11-06T12:00:00Z') },
  ],
  challenge: {
    period: ChallengePeriod.of('2026-11-05', '2026-11-11'),
    winMetric: WinMetric.of(metric),
    metricGoal: MetricGoal.none(),
  },
  createdAt: new Date('2026-11-03T09:00:00Z'),
});

describe('Challenge standings per member window Integration', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  let dune: Book;
  let emma: Book;

  const session = async (
    userId: string,
    book: Book,
    endedAt: string,
    minutes: number,
    pages = 0,
  ): Promise<void> => {
    await pool.query(
      `INSERT INTO reading_sessions (user_id, book_id, started_at, ended_at, counted_minutes, pages_read)
       VALUES ($1, $2, $3, $3, $4, $5)`,
      [userId, book.id.value, endedAt, minutes, pages],
    );
  };

  const finished = async (userId: string, book: Book, finishedOn: string): Promise<void> => {
    await pool.query(
      `INSERT INTO reading_status (user_id, book_id, status, finished_on)
       VALUES ($1, $2, 'finished', $3)`,
      [userId, book.id.value, finishedOn],
    );
  };

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    const users = new DrizzleUserRepository(db);
    const readers: [string, string][] = [
      [ANA, 'ana'],
      [BEN, 'ben'],
    ];
    for (const [id, name] of readers) {
      await users.save(
        User.register({
          id: UserId.of(id),
          email: Email.of(`${name}@example.com`),
          username: Username.of(name),
          displayName: name,
        }),
      );
    }
    dune = Book.create({ title: 'Dune', pageCount: 688 });
    emma = Book.create({ title: 'Emma', pageCount: 474 });
    const books = new DrizzleBookRepository(db);
    await books.save(dune);
    await books.save(emma);
  });

  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('minutes: a newcomer starts at 0 and only reading after joining and the start counts', async () => {
    await session(ANA, dune, '2026-11-04T10:00:00Z', 30); // after joining, before the start
    await session(ANA, dune, '2026-11-06T10:00:00Z', 20);
    await session(BEN, dune, '2026-11-06T08:00:00Z', 300); // before Ben joined
    await session(BEN, emma, '2026-11-07T10:00:00Z', 20);

    const standings = await new StandingsQuery(db).forGroup(challenge('minutes'));

    assert.deepStrictEqual(
      standings.map((s) => [s.username, s.score, s.books]),
      [
        ['ana', 20, [{ bookId: dune.id.value, title: 'Dune', minutes: 20 }]],
        ['ben', 20, [{ bookId: emma.id.value, title: 'Emma', minutes: 20 }]],
      ],
    );
  });

  test('pages: scores the pages of sessions after joining, per book', async () => {
    await session(ANA, dune, '2026-11-05T10:00:00Z', 30, 40);
    await session(ANA, emma, '2026-11-06T10:00:00Z', 30, 15);
    await session(ANA, emma, '2026-11-04T10:00:00Z', 30, 99); // before the start
    await session(BEN, dune, '2026-11-06T11:59:00Z', 30, 200); // before Ben joined
    await session(BEN, dune, '2026-11-08T10:00:00Z', 30, 70);

    const group = challenge('pages');
    const byBook = await new PagesReadScore(db).byBook(group);
    const standings = await new StandingsQuery(db).forGroup(group);

    assert.deepStrictEqual(byBook.get(ANA), [
      { bookId: dune.id.value, title: 'Dune', minutes: 40 },
      { bookId: emma.id.value, title: 'Emma', minutes: 15 },
    ]);
    assert.deepStrictEqual(
      standings.map((s) => [s.username, s.score]),
      [
        ['ben', 70],
        ['ana', 55],
      ],
    );
  });

  test('books: one point per book finished from the join day to the end date', async () => {
    await finished(ANA, dune, '2026-11-05');
    await finished(ANA, emma, '2026-11-11');
    await finished(BEN, dune, '2026-11-06'); // the day Ben joined: counts
    await finished(BEN, emma, '2026-11-05'); // before Ben joined

    const group = challenge('books');
    const byBook = await new BooksFinishedScore(db).byBook(group);
    const standings = await new StandingsQuery(db).forGroup(group);

    assert.deepStrictEqual(byBook.get(BEN), [{ bookId: dune.id.value, title: 'Dune', minutes: 1 }]);
    assert.deepStrictEqual(
      standings.map((s) => [s.username, s.score]),
      [
        ['ana', 2],
        ['ben', 1],
      ],
    );
  });

  test('a member with nothing counted scores 0 with an empty breakdown', async () => {
    const standings = await new StandingsQuery(db).forGroup(challenge('books'));
    assert.deepStrictEqual(
      standings.map((s) => [s.username, s.score, s.books]),
      [
        ['ana', 0, []],
        ['ben', 0, []],
      ],
    );
  });

  test('a member who joined after the period ended counts nothing', async () => {
    await session(ANA, dune, '2026-11-06T10:00:00Z', 30, 10);
    await session(ANA, dune, '2026-11-13T10:00:00Z', 30, 10); // after the end, after joining
    const late = ChallengeGroup.reconstitute({
      ...challengeState('minutes'),
      members: [
        { userId: UserId.of(ANA), role: 'admin', joinedAt: new Date('2026-11-12T09:00:00Z') },
      ],
    });

    const standings = await new StandingsQuery(db).forGroup(late);

    assert.deepStrictEqual(
      standings.map((s) => [s.username, s.score, s.books]),
      [['ana', 0, []]],
    );
  });
});
