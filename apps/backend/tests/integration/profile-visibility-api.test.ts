// @req F-PROF-02
import { after, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { Book } from '../../src/features/book/book.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Friendship } from '../../src/features/social/friend/friend.js';
import { DrizzleFriendRepository } from '../../src/features/social/friend/friend-repository.js';
import { DrizzleReadingStatusRepository } from '../../src/features/reading/status/reading-status-repository.js';
import { ReadingStatus } from '../../src/features/reading/status/reading-status.js';
import { DrizzleReviewQuery } from '../../src/features/review/review-query.js';
import { DrizzleReviewRepository } from '../../src/features/review/review-repository.js';
import type { MeDto } from '../../src/features/user/me-routes.js';
import type { UserProfileView } from '../../src/features/user/user-service.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

const OWNER = 'e1eebc99-9c0b-4ef8-bb6d-6bb9bd380a21';
const ANA = 'e1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';
const RUI = 'e1eebc99-9c0b-4ef8-bb6d-6bb9bd380a23';
const TABLES = ['users', 'books', 'reading_status', 'reviews', 'friendships'];

interface BookReviewsBody {
  friends: { author: { username: string } }[];
  publicReviews: { author: { username: string } }[];
}

describe('Public and private profile (F-PROF-02)', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const userRepository = new DrizzleUserRepository(db);
  const bookRepository = new DrizzleBookRepository(db);
  const readingStatusRepository = new DrizzleReadingStatusRepository(db);
  const friendRepository = new DrizzleFriendRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    userRepository,
    bookRepository,
    readingStatusRepository,
    friendRepository,
    reviewRepository: new DrizzleReviewRepository(db),
    reviewQuery: new DrizzleReviewQuery(db),
  });
  let dune: Book;

  const call = (url: string, method: string, path: string, as: string, body?: object) =>
    fetch(`${url}${path}`, {
      method,
      headers: { ...authHeader(as), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  const register = async (id: string, name: string) => {
    const user = User.register({
      id: UserId.of(id),
      email: Email.of(`${name}@example.com`),
      username: Username.of(name),
      displayName: name,
    });
    await userRepository.save(user);
  };

  const setVisibility = (url: string, profileVisibility: string) =>
    call(url, 'PATCH', '/me', OWNER, { profileVisibility });

  const profileAs = async (url: string, as: string) =>
    (await (await call(url, 'GET', '/users/owner', as)).json()) as UserProfileView;

  const bookReviewAuthors = async (url: string, as: string) => {
    const body = (await (
      await call(url, 'GET', `/book/${dune.id.value}/reviews`, as)
    ).json()) as BookReviewsBody;
    return [...body.friends, ...body.publicReviews].map((r) => r.author.username);
  };

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    await register(OWNER, 'owner');
    await register(ANA, 'ana');
    await register(RUI, 'rui');
    const friendship = Friendship.request(UserId.of(OWNER), UserId.of(ANA), new Date());
    friendship.accept(UserId.of(ANA), new Date());
    await friendRepository.save(friendship);

    dune = Book.create({ title: 'Dune', pageCount: 688 });
    await bookRepository.save(dune);
    const entry = ReadingStatus.create(UserId.of(OWNER), dune.id);
    entry.changeStatus('finished', dune.pageCount);
    await readingStatusRepository.save(entry);
    await withApp(app, async (url) => {
      await call(url, 'PUT', `/book/${dune.id.value}/review`, OWNER, {
        rating: 5,
        comment: 'Great',
      });
    });
  });

  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('a new profile is private by default', async () => {
    const owner = await userRepository.findById(UserId.of(OWNER));
    assert.equal(owner?.profileVisibility, 'private');
  });

  test('PATCH /me switches the profile to public and back to private', async () => {
    await withApp(app, async (url) => {
      const toPublic = await setVisibility(url, 'public');
      assert.equal(toPublic.status, 200);
      assert.equal(((await toPublic.json()) as MeDto).profileVisibility, 'public');
      assert.equal((await userRepository.findById(UserId.of(OWNER)))?.profileVisibility, 'public');

      const toPrivate = await setVisibility(url, 'private');
      assert.equal(((await toPrivate.json()) as MeDto).profileVisibility, 'private');
    });
  });

  test('PATCH /me rejects an unknown visibility with 400', async () => {
    await withApp(app, async (url) => {
      const res = await setVisibility(url, 'friends-of-friends');
      assert.equal(res.status, 400);
      assert.equal((await userRepository.findById(UserId.of(OWNER)))?.profileVisibility, 'private');
    });
  });

  test('a public profile shows the profile and reviews to a stranger', async () => {
    await withApp(app, async (url) => {
      await setVisibility(url, 'public');

      const profile = await profileAs(url, RUI);
      assert.equal(profile.isVisible, true);
      const reviews = await call(url, 'GET', `/users/${OWNER}/reviews`, RUI);
      assert.equal(reviews.status, 200);
      assert.equal(((await reviews.json()) as unknown[]).length, 1);
      assert.deepEqual(await bookReviewAuthors(url, RUI), ['owner']);
    });
  });

  test('a private profile is seen in full by a friend', async () => {
    await withApp(app, async (url) => {
      const profile = await profileAs(url, ANA);
      assert.equal(profile.isVisible, true);
      assert.equal((await call(url, 'GET', `/users/${OWNER}/reviews`, ANA)).status, 200);
      assert.deepEqual(await bookReviewAuthors(url, ANA), ['owner']);
    });
  });

  test('a private profile shows a stranger only the name and picture', async () => {
    await withApp(app, async (url) => {
      const profile = await profileAs(url, RUI);
      assert.equal(profile.isVisible, false);
      assert.equal(profile.displayName, 'owner');
      assert.equal(profile.friendshipStatus, 'none');
      assert.equal(profile.bio, null);
      assert.equal(profile.books, null);
      assert.equal(profile.streak, null);
      assert.equal(profile.totalMinutes, 0);

      // Asking for the reviews by id directly is refused (no IDOR).
      assert.equal((await call(url, 'GET', `/users/${OWNER}/reviews`, RUI)).status, 403);
      assert.deepEqual(await bookReviewAuthors(url, RUI), []);
    });
  });

  test('switching back to private hides the reviews from strangers again', async () => {
    await withApp(app, async (url) => {
      await setVisibility(url, 'public');
      assert.deepEqual(await bookReviewAuthors(url, RUI), ['owner']);

      await setVisibility(url, 'private');
      assert.deepEqual(await bookReviewAuthors(url, RUI), []);
      assert.equal((await call(url, 'GET', `/users/${OWNER}/reviews`, RUI)).status, 403);
    });
  });
});
