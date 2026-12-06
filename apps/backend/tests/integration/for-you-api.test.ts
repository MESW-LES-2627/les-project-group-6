// @req F-EXP-06 F-BOOK-02
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Book } from '../../src/features/book/book.js';
import { DrizzleSubjectRepository } from '../../src/features/book/subject-repository.js';
import { DrizzleBookFeatureQuery } from '../../src/features/explore/recommendation/book-feature-query.js';
import { DrizzleReaderTasteQuery } from '../../src/features/explore/recommendation/reader-taste-query.js';
import { DrizzleReadingActivityQuery } from '../../src/features/reading-session/reading-activity-query.js';
import { DrizzleReadingProgressQuery } from '../../src/features/reading-status/reading-progress-query.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const USER_ID = 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a42';
const TABLES = ['users', 'books', 'authors', 'subjects', 'reading_status', 'reviews'];

interface ForYouBody {
  source: string;
  items: {
    book: { id: string; title: string; genres: string[] };
    score: number;
    reasons: { kind: string; label: string }[];
  }[];
}

describe('For you API', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const books = new DrizzleBookRepository(db);
  const subjects = new DrizzleSubjectRepository(db);
  const users = new DrizzleUserRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    userRepository: users,
    bookRepository: books,
    readingActivityQuery: new DrizzleReadingActivityQuery(db),
    readingProgressQuery: new DrizzleReadingProgressQuery(db),
    readerTasteQuery: new DrizzleReaderTasteQuery(db),
    bookFeatureQuery: new DrizzleBookFeatureQuery(db),
  });

  async function book(
    title: string,
    raw: string[],
    options: { community?: boolean; author?: string } = {},
  ) {
    const created = Book.create({ title, isCommunityAdded: options.community ?? false });
    const saved = await books.saveWithAuthors(created, options.author ? [options.author] : []);
    await subjects.linkSubjects(saved.id.value, raw);
    return saved;
  }

  async function shelve(b: Book, status: string, rating?: number) {
    await pool.query(
      `INSERT INTO reading_status (user_id, book_id, status, created_at)
       VALUES ($1, $2, $3, now() - interval '1 minute')`,
      [USER_ID, b.id.value, status],
    );
    if (rating) {
      await pool.query('INSERT INTO reviews (user_id, book_id, rating) VALUES ($1, $2, $3)', [
        USER_ID,
        b.id.value,
        rating,
      ]);
    }
  }

  async function forYou(): Promise<ForYouBody> {
    let body: ForYouBody | undefined;
    await withApp(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/explore/for-you`, { headers: authHeader(USER_ID) });
      assert.equal(response.status, 200);
      body = (await response.json()) as ForYouBody;
    });
    return body!;
  }

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    await users.save(
      User.register({
        id: UserId.of(USER_ID),
        email: Email.of('foryou@example.com'),
        username: Username.of('foryou'),
        displayName: 'For You',
      }),
    );
  });

  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('needs a session', async () => {
    await withApp(app, async (baseUrl) => {
      assert.equal((await fetch(`${baseUrl}/explore/for-you`)).status, 401);
    });
  });

  test('falls back to trending books below 3 liked books', async () => {
    const liked = await book('Liked', ['Dragons']);
    await shelve(liked, 'finished', 5);
    await book('Other', ['Dragons']);

    const body = await forYou();

    assert.equal(body.source, 'fallback');
  });

  test('recommends unread catalogue books, the closest match first', async () => {
    for (const title of ['L1', 'L2', 'L3']) {
      await shelve(await book(title, ['Fantasy fiction', 'Dragons']), 'finished', 5);
    }
    const owned = await book('Owned dragons', ['Fantasy fiction', 'Dragons']);
    await shelve(owned, 'not-started');
    const dragons = await book('Dragon book', ['Fantasy fiction', 'Dragons']);
    const fantasy = await book('Fantasy only', ['Juvenile fantasy', 'Elves']);
    await book('Private dragons', ['Fantasy fiction', 'Dragons'], { community: true });
    await book('Romance', ['Love stories']);
    await book('Unrelated', ['Cooking']);
    await subjects.recomputeIdf();

    const body = await forYou();

    assert.equal(body.source, 'personal');
    assert.deepEqual(
      body.items.map((i) => i.book.id),
      [dragons.id.value, fantasy.id.value],
    );
    assert.deepEqual(body.items[0]!.book.genres, ['Fantasy']);
    assert.deepEqual(body.items[0]!.reasons[0], { kind: 'theme', label: 'dragons' });
    assert.ok(body.items[0]!.score > body.items[1]!.score);
    assert.ok(body.items[0]!.score <= 1);
  });
});
