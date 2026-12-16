// @req F-GRP-04 F-GRP-03 F-BOOK-02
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
} from '../../src/features/groups/challenge/challenge-group.js';
import {
  BooksFinishedScore,
  PagesReadScore,
  StandingsQuery,
  createScoreStrategies,
} from '../../src/features/groups/challenge/standings-query.js';
import type { ReadingActivityQuery } from '../../src/features/reading/session/reading-activity-query.js';
import { GroupId, GroupName } from '../../src/features/groups/group/group.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';
import { drizzleReadingSources, drizzleStandingsQuery } from '../helpers/reading-queries.js';

const ANA = 'a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const BEN = 'b2eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
const DUNE_COVER = 'https://covers.example.com/dune.jpg';
const TABLES = ['users', 'books', 'reading_sessions', 'reading_status', 'groups'];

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
    dune = Book.create({ title: 'Dune', pageCount: 688, coverUrl: DUNE_COVER });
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

    const standings = await drizzleStandingsQuery(db).forGroup(challenge('minutes'));

    assert.deepStrictEqual(
      standings.map((s) => [s.username, s.score, s.books]),
      [
        ['ana', 20, [{ bookId: dune.id.value, title: 'Dune', coverUrl: DUNE_COVER, minutes: 20 }]],
        ['ben', 20, [{ bookId: emma.id.value, title: 'Emma', coverUrl: null, minutes: 20 }]],
      ],
    );
  });

  test('the factory builds strategies that read only through the reading ports they get', async () => {
    // No sessions in the database: every minute comes from the fake port.
    const activity: ReadingActivityQuery = {
      countedMinutes: async () => [{ userId: ANA, bookId: dune.id.value, minutes: 42 }],
      pagesRead: async () => [{ userId: BEN, bookId: emma.id.value, pages: 7 }],
      topBooks: async () => [],
    };
    const strategies = createScoreStrategies(db, {
      activity,
      progress: drizzleReadingSources(db).progress,
    });
    const query = new StandingsQuery(db, strategies);

    const minutes = await query.forGroup(challenge('minutes'));
    const pages = await query.forGroup(challenge('pages'));

    assert.deepStrictEqual(Object.keys(strategies).sort(), ['books', 'minutes', 'pages']);
    assert.deepStrictEqual(
      minutes.map((s) => [s.username, s.score]),
      [
        ['ana', 42],
        ['ben', 0],
      ],
    );
    assert.deepStrictEqual(
      pages.map((s) => [s.username, s.score]),
      [
        ['ben', 7],
        ['ana', 0],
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
    const byBook = await new PagesReadScore(db, drizzleReadingSources(db).activity).byBook(group);
    const standings = await drizzleStandingsQuery(db).forGroup(group);

    assert.deepStrictEqual(byBook.get(ANA), [
      { bookId: dune.id.value, title: 'Dune', coverUrl: DUNE_COVER, minutes: 40 },
      { bookId: emma.id.value, title: 'Emma', coverUrl: null, minutes: 15 },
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
    const byBook = await new BooksFinishedScore(db, drizzleReadingSources(db).progress).byBook(
      group,
    );
    const standings = await drizzleStandingsQuery(db).forGroup(group);

    assert.deepStrictEqual(byBook.get(BEN), [
      { bookId: dune.id.value, title: 'Dune', coverUrl: DUNE_COVER, minutes: 1 },
    ]);
    assert.deepStrictEqual(
      standings.map((s) => [s.username, s.score]),
      [
        ['ana', 2],
        ['ben', 1],
      ],
    );
  });

  test('a member with nothing counted scores 0 with an empty breakdown', async () => {
    const standings = await drizzleStandingsQuery(db).forGroup(challenge('books'));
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

    const standings = await drizzleStandingsQuery(db).forGroup(late);

    assert.deepStrictEqual(
      standings.map((s) => [s.username, s.score, s.books]),
      [['ana', 0, []]],
    );
  });

  /** Ana (admin) and Ben as stored members of the challenge, so requests can point at them. */
  const storeMembers = async (group: ChallengeGroup): Promise<void> => {
    await pool.query(
      "INSERT INTO groups (id, name, description, kind, admin_id) VALUES ($1, 'November', '', 'challenge', $2)",
      [group.id.value, ANA],
    );
    await pool.query(
      "INSERT INTO member (group_id, user_id, role) VALUES ($1, $2, 'admin'), ($1, $3, 'member')",
      [group.id.value, ANA, BEN],
    );
  };

  const request = (group: ChallengeGroup, book: Book, status: string, answeredAt?: string) =>
    pool.query(
      `INSERT INTO group_books (group_id, book_id, requested_by, status, answered_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [group.id.value, book.id.value, ANA, status, answeredAt ?? null],
    );

  test('a reader-added book counts only for its approved requester, from the approval on (#178)', async () => {
    const books = new DrizzleBookRepository(db);
    const notebook = Book.create({
      title: 'The Lost Notebook',
      isCommunityAdded: true,
      coverUrl: 'https://covers.example.com/private-notebook.jpg',
    });
    const diary = Book.create({ title: 'My Diary', isCommunityAdded: true });
    await books.save(notebook);
    await books.save(diary);
    await session(ANA, notebook, '2026-11-06T10:00:00Z', 20); // before the approval
    await session(ANA, notebook, '2026-11-09T10:00:00Z', 15); // after it
    await session(ANA, diary, '2026-11-07T10:00:00Z', 10);
    await session(ANA, dune, '2026-11-08T10:00:00Z', 5);
    await session(BEN, notebook, '2026-11-08T10:00:00Z', 40);
    const group = challenge('minutes');
    await storeMembers(group);
    const scores = async () =>
      (await drizzleStandingsQuery(db).forGroup(group)).map((s) => [s.username, s.score, s.books]);
    const catalogueOnly = [
      ['ana', 5, [{ bookId: dune.id.value, title: 'Dune', coverUrl: DUNE_COVER, minutes: 5 }]],
      ['ben', 0, []],
    ];

    // Not asked for, or asked for and not answered: only the catalogue book counts.
    const before = await scores();
    assert.deepStrictEqual(before, catalogueOnly);
    assert.ok(!JSON.stringify(before).includes('Notebook'));
    await request(group, notebook, 'requested');
    assert.deepStrictEqual(await scores(), catalogueOnly);

    // Approved on 7 November: Ana's reading from then on counts, with the title shown to the
    // group (the book page stays private). Ben's reading in it never counts.
    await pool.query(
      "UPDATE group_books SET status = 'approved', answered_at = '2026-11-07T00:00:00Z'",
    );
    assert.deepStrictEqual(await scores(), [
      [
        'ana',
        20,
        [
          { bookId: notebook.id.value, title: 'The Lost Notebook', coverUrl: null, minutes: 15 },
          { bookId: dune.id.value, title: 'Dune', coverUrl: DUNE_COVER, minutes: 5 },
        ],
      ],
      ['ben', 0, []],
    ]);

    // Rejected: left out again.
    await pool.query("UPDATE group_books SET status = 'rejected'");
    assert.deepStrictEqual(await scores(), catalogueOnly);
  });

  test('a finished reader-added book counts once approved, if finished after the approval day (#178)', async () => {
    const books = new DrizzleBookRepository(db);
    const notebook = Book.create({ title: 'The Lost Notebook', isCommunityAdded: true });
    const diary = Book.create({ title: 'My Diary', isCommunityAdded: true });
    const letters = Book.create({ title: 'Old Letters', isCommunityAdded: true });
    for (const book of [notebook, diary, letters]) await books.save(book);
    await finished(ANA, notebook, '2026-11-08');
    await finished(ANA, diary, '2026-11-08'); // never approved
    await finished(ANA, letters, '2026-11-06'); // finished before its approval
    await finished(ANA, dune, '2026-11-09');
    const group = challenge('books');
    await storeMembers(group);
    await request(group, notebook, 'approved', '2026-11-07T12:00:00Z');
    await request(group, letters, 'approved', '2026-11-07T12:00:00Z');

    const standings = await drizzleStandingsQuery(db).forGroup(group);

    assert.deepStrictEqual(standings[0]!.score, 2);
    assert.deepStrictEqual(
      standings[0]!.books.map((b) => b.title),
      ['Dune', 'The Lost Notebook'],
    );
  });
});
