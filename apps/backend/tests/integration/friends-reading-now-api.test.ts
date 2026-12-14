// @req F-SOC-04
import { after, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Book } from '../../src/features/book/book.js';
import { DrizzleFriendRepository } from '../../src/features/social/friend/friend-repository.js';
import { Friendship } from '../../src/features/social/friend/friend.js';
import { DrizzleReadingSessionRepository } from '../../src/features/reading/session/reading-session-repository.js';
import { ReadingSession } from '../../src/features/reading/session/reading-session.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

describe('GET /me/friends/reading-now', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const friendRepository = new DrizzleFriendRepository(db);
  const userRepository = new DrizzleUserRepository(db);
  const bookRepository = new DrizzleBookRepository(db);
  const readingSessionRepository = new DrizzleReadingSessionRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    friendRepository,
    userRepository,
    bookRepository,
    readingSessionRepository,
  });

  const meId = UserId.of('11111111-1111-4111-8111-111111111111');
  const anaId = UserId.of('22222222-2222-4222-8222-222222222222');
  const ruiId = UserId.of('33333333-3333-4333-8333-333333333333');
  const person = (id: UserId, name: string) =>
    User.register({
      id,
      email: Email.of(`${name}@test.com`),
      username: Username.of(`${name}_r`),
      displayName: name.toUpperCase(),
    });
  let dune: Book;

  const readingNow = async (baseUrl: string) => {
    const res = await fetch(`${baseUrl}/me/friends/reading-now`, {
      headers: authHeader(meId.value),
    });
    assert.equal(res.status, 200);
    return (await res.json()) as { userId: string; displayName: string; book: { title: string } }[];
  };

  beforeEach(async () => {
    await truncateTables(pool, ['reading_sessions', 'friendships', 'books', 'users']);
    for (const [id, name] of [
      [meId, 'me'],
      [anaId, 'ana'],
      [ruiId, 'rui'],
    ] as const) {
      await userRepository.save(person(id, name));
    }
    dune = Book.create({ title: 'Dune', pageCount: 688 });
    await bookRepository.save(dune);
    const friendship = Friendship.request(meId, anaId, new Date());
    friendship.accept(anaId, new Date());
    await friendRepository.save(friendship);
  });

  after(async () => {
    await truncateTables(pool, ['reading_sessions', 'friendships', 'books', 'users']);
    await pool.end();
  });

  test('answers 401 without a token', async () => {
    await withApp(app, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/me/friends/reading-now`);
      assert.equal(res.status, 401);
    });
  });

  test('shows a friend with a running session, never a stranger', async () => {
    await readingSessionRepository.save(ReadingSession.start(anaId, dune.id, new Date()));
    await readingSessionRepository.save(ReadingSession.start(ruiId, dune.id, new Date()));

    await withApp(app, async (baseUrl) => {
      const list = await readingNow(baseUrl);
      assert.equal(list.length, 1);
      assert.equal(list[0]!.userId, anaId.value);
      assert.equal(list[0]!.displayName, 'ANA');
      assert.equal(list[0]!.book.title, 'Dune');
    });
  });

  test('a stopped session disappears, leaving an empty list', async () => {
    const session = ReadingSession.start(anaId, dune.id, new Date(Date.now() - 600_000));
    await readingSessionRepository.save(session);
    session.finish(anaId, new Date());
    await readingSessionRepository.save(session);

    await withApp(app, async (baseUrl) => {
      assert.deepEqual(await readingNow(baseUrl), []);
    });
  });
});
