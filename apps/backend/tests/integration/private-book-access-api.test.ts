// @req F-BOOK-02
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { DrizzleFriendRepository } from '../../src/features/friend/friend-repository.js';
import { DrizzleLibraryQuery } from '../../src/features/library/library-query.js';
import { DrizzleReadingSessionRepository } from '../../src/features/reading-session/reading-session-repository.js';
import { DrizzleReadingStatusRepository } from '../../src/features/reading-status/reading-status-repository.js';
import { DrizzleReviewQuery } from '../../src/features/review/review-query.js';
import { DrizzleReviewRepository } from '../../src/features/review/review-repository.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

// #178: a reader-added book is reachable only by the readers who have it in their library
// and by members of a group it is approved for. For anyone else it does not exist (404).
const CREATOR = 'e1eebc99-9c0b-4ef8-bb6d-6bb9bd380a01';
const STRANGER = 'e1eebc99-9c0b-4ef8-bb6d-6bb9bd380a02';
const MEMBER = 'e1eebc99-9c0b-4ef8-bb6d-6bb9bd380a03';
const TABLES = ['users', 'books', 'groups'];

describe('Access to a private reader-added book', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const userRepository = new DrizzleUserRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    userRepository,
    bookRepository: new DrizzleBookRepository(db),
    readingStatusRepository: new DrizzleReadingStatusRepository(db),
    readingSessionRepository: new DrizzleReadingSessionRepository(db),
    libraryQuery: new DrizzleLibraryQuery(db),
    friendRepository: new DrizzleFriendRepository(db),
    reviewRepository: new DrizzleReviewRepository(db),
    reviewQuery: new DrizzleReviewQuery(db),
  });
  let bookId: string;

  const call = (baseUrl: string, as: string, method: string, path: string, body?: object) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...authHeader(as), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  /** CREATOR and MEMBER share a group; the book is shared with it in `status`. */
  async function shareWithGroup(status: 'requested' | 'approved'): Promise<void> {
    const { rows } = await pool.query<{ id: string }>(
      "INSERT INTO groups (name, description, kind, admin_id) VALUES ('Night Readers', '', 'challenge', $1) RETURNING id",
      [CREATOR],
    );
    const groupId = rows[0]!.id;
    await pool.query(
      "INSERT INTO member (group_id, user_id, role) VALUES ($1, $2, 'admin'), ($1, $3, 'member')",
      [groupId, CREATOR, MEMBER],
    );
    await pool.query(
      'INSERT INTO group_books (group_id, book_id, requested_by, status) VALUES ($1, $2, $3, $4)',
      [groupId, bookId, CREATOR, status],
    );
  }

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    for (const [id, name] of [
      [CREATOR, 'creator'],
      [STRANGER, 'stranger'],
      [MEMBER, 'member'],
    ] as const) {
      await userRepository.save(
        User.register({
          id: UserId.of(id),
          email: Email.of(`${name}@example.com`),
          username: Username.of(`private_${name}`),
          displayName: name,
        }),
      );
    }
    await withApp(app, async (baseUrl) => {
      const created = await call(baseUrl, CREATOR, 'POST', '/book', { title: 'The Lost Notebook' });
      bookId = ((await created.json()) as { id: string }).id;
    });
  });

  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('its creator can open it, read it and see its reviews', async () => {
    await withApp(app, async (baseUrl) => {
      assert.equal((await call(baseUrl, CREATOR, 'GET', `/book/${bookId}`)).status, 200);
      assert.equal((await call(baseUrl, CREATOR, 'GET', `/book/${bookId}/reviews`)).status, 200);
      const session = await call(baseUrl, CREATOR, 'POST', '/reading-sessions', { bookId });
      assert.equal(session.status, 201);
    });
  });

  test('anyone else gets "not found" everywhere a book is reached by its id', async () => {
    await withApp(app, async (baseUrl) => {
      const attempts: [string, string, object?][] = [
        ['GET', `/book/${bookId}`],
        ['GET', `/book/${bookId}/reviews`],
        ['PUT', `/library/${bookId}`, { status: 'not-started' }],
        ['PUT', '/reading-status', { bookId, status: 'in-progress' }],
        ['POST', '/reading-sessions', { bookId }],
        ['PUT', `/book/${bookId}/review`, { rating: 5 }],
      ];
      for (const [method, path, body] of attempts) {
        const response = await call(baseUrl, STRANGER, method, path, body);
        assert.equal(response.status, 404, `${method} ${path}`);
        assert.ok(!(await response.text()).includes('The Lost Notebook'), `${method} ${path}`);
      }
      const library = await call(baseUrl, STRANGER, 'GET', '/me/library');
      assert.deepEqual(await library.json(), []);
    });
  });

  test('a member of a group it is approved for can open it and shelve it', async () => {
    await shareWithGroup('approved');
    await withApp(app, async (baseUrl) => {
      assert.equal((await call(baseUrl, MEMBER, 'GET', `/book/${bookId}`)).status, 200);
      const shelved = await call(baseUrl, MEMBER, 'PUT', `/library/${bookId}`, {
        status: 'not-started',
      });
      assert.equal(shelved.status, 200);
      // Still private to everyone outside the group.
      assert.equal((await call(baseUrl, STRANGER, 'GET', `/book/${bookId}`)).status, 404);
    });
  });

  test('a request the admin has not approved yet opens nothing', async () => {
    await shareWithGroup('requested');
    await withApp(app, async (baseUrl) => {
      assert.equal((await call(baseUrl, MEMBER, 'GET', `/book/${bookId}`)).status, 404);
    });
  });

  test("a friend's profile shelf and reviews leave out the creator's reader-added books", async () => {
    await pool.query(
      "INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1, $2, 'accepted')",
      [CREATOR, STRANGER],
    );
    const dune = (
      await pool.query<{ id: string }>("INSERT INTO books (title) VALUES ('Dune') RETURNING id")
    ).rows[0]!.id;

    await withApp(app, async (baseUrl) => {
      for (const id of [bookId, dune]) {
        await call(baseUrl, CREATOR, 'PUT', `/library/${id}`, { status: 'in-progress' });
        const review = await call(baseUrl, CREATOR, 'PUT', `/book/${id}/review`, { rating: 4 });
        assert.equal(review.status, 200);
      }

      const shelfOf = async (as: string) =>
        (
          (await (await call(baseUrl, as, 'GET', '/users/private_creator')).json()) as {
            books: { book: { title: string } }[];
          }
        ).books.map((b) => b.book.title);
      const reviewsOf = async (as: string) =>
        (
          (await (await call(baseUrl, as, 'GET', `/users/${CREATOR}/reviews`)).json()) as {
            book: { title: string };
          }[]
        ).map((r) => r.book.title);

      assert.deepEqual((await shelfOf(STRANGER)).sort(), ['Dune']);
      assert.deepEqual(await reviewsOf(STRANGER), ['Dune']);
      // The owner still sees everything on their own profile.
      assert.deepEqual((await shelfOf(CREATOR)).sort(), ['Dune', 'The Lost Notebook']);
      assert.deepEqual((await reviewsOf(CREATOR)).sort(), ['Dune', 'The Lost Notebook']);
    });
  });
});
