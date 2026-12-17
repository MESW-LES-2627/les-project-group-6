// @req F-SOC-03
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleActivityQuery } from '../../src/features/social/activity/activity-query.js';
import { Book } from '../../src/features/book/book.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { DrizzleFriendRepository } from '../../src/features/social/friend/friend-repository.js';
import { Friendship } from '../../src/features/social/friend/friend.js';
import { DrizzleReadingStatusRepository } from '../../src/features/reading/status/reading-status-repository.js';
import { ReadingStatus } from '../../src/features/reading/status/reading-status.js';
import { DrizzleReviewRepository } from '../../src/features/review/review-repository.js';
import { Rating, Review, ReviewComment } from '../../src/features/review/review.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const READER = 'a7eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const ANA = 'a7eebc99-9c0b-4ef8-bb6d-6bb9bd380a12';
const PUBLIC_STRANGER = 'a7eebc99-9c0b-4ef8-bb6d-6bb9bd380a13';
const TABLES = ['users', 'books', 'reading_status', 'reviews', 'friendships'];

interface FeedBody {
  events: {
    kind: string;
    occurredAt: string;
    rating: number | null;
    actor: { username: string };
    book: { title: string };
  }[];
  nextCursor: string | null;
}

describe('GET /me/activity (database)', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const users = new DrizzleUserRepository(db);
  const books = new DrizzleBookRepository(db);
  const friends = new DrizzleFriendRepository(db);
  const statuses = new DrizzleReadingStatusRepository(db);
  const reviews = new DrizzleReviewRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    userRepository: users,
    friendRepository: friends,
    activityQuery: new DrizzleActivityQuery(db),
  });
  let dune: Book;

  const feed = async (url: string, query = '', as = READER): Promise<FeedBody> => {
    const res = await fetch(`${url}/me/activity${query}`, { headers: authHeader(as) });
    assert.equal(res.status, 200);
    return (await res.json()) as FeedBody;
  };

  const register = async (id: string, name: string, isPublic = false) => {
    const user = User.register({
      id: UserId.of(id),
      email: Email.of(`${name}@example.com`),
      username: Username.of(name),
      displayName: name,
    });
    if (isPublic) user.makeProfilePublic();
    await users.save(user);
  };

  const review = (userId: string, book: Book, stars: number, at: Date) =>
    reviews.save(
      Review.write(UserId.of(userId), book.id, Rating.of(stars), ReviewComment.of(null), at),
    );

  const finish = async (userId: string, book: Book) => {
    const entry = ReadingStatus.create(UserId.of(userId), book.id);
    entry.changeStatus('finished', book.pageCount);
    await statuses.save(entry);
  };

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    await register(READER, 'reader');
    await register(ANA, 'ana'); // private profile, but a friend
    await register(PUBLIC_STRANGER, 'stranger', true);
    const request = Friendship.request(UserId.of(READER), UserId.of(ANA), new Date());
    request.accept(UserId.of(ANA), new Date());
    await friends.save(request);
    dune = Book.create({ title: 'Dune', pageCount: 688 });
    await books.save(dune);
  });

  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('no activity: an empty page', async () => {
    await withApp(app, async (url) => {
      assert.deepEqual(await feed(url), { events: [], nextCursor: null });
    });
  });

  test("a private friend's review (with rating) and finished book show; strangers' do not", async () => {
    await review(ANA, dune, 4, new Date(Date.now() - 60_000));
    await finish(ANA, dune);
    await review(PUBLIC_STRANGER, dune, 5, new Date());
    await finish(PUBLIC_STRANGER, dune);

    await withApp(app, async (url) => {
      const body = await feed(url);
      assert.deepEqual(
        body.events.map((e) => [e.actor.username, e.kind, e.book.title, e.rating]),
        [
          ['ana', 'book-finished', 'Dune', null],
          ['ana', 'review-added', 'Dune', 4],
        ],
      );
    });
  });

  test('reader-added (private) books stay out of the feed', async () => {
    const mine = Book.create({ title: 'Diary', pageCount: 10, isCommunityAdded: true });
    await books.save(mine);
    await review(ANA, mine, 3, new Date());

    await withApp(app, async (url) => {
      assert.equal((await feed(url)).events.length, 0);
    });
  });

  test('30 events: newest first, 10 per page, no repeats, then no cursor', async () => {
    const start = Date.UTC(2026, 0, 1);
    for (let n = 0; n < 30; n++) {
      const book = Book.create({ title: `Book ${n}`, pageCount: 100 });
      await books.save(book);
      await review(ANA, book, 3, new Date(start + n * 1000));
    }

    await withApp(app, async (url) => {
      const titles: string[] = [];
      let query = '';
      for (let page = 0; page < 3; page++) {
        const body = await feed(url, query);
        assert.equal(body.events.length, 10);
        titles.push(...body.events.map((e) => e.book.title));
        if (page < 2) assert.ok(body.nextCursor);
        else assert.equal(body.nextCursor, null);
        query = `?cursor=${body.nextCursor}`;
      }
      assert.deepEqual(
        titles,
        Array.from({ length: 30 }, (_, i) => `Book ${29 - i}`),
      );
    });
  });

  test('after unfriending, the activity disappears', async () => {
    await review(ANA, dune, 4, new Date());
    await withApp(app, async (url) => {
      assert.equal((await feed(url)).events.length, 1);
      await pool.query('delete from friendships');
      assert.equal((await feed(url)).events.length, 0);
    });
  });
});
