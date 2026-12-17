// @req F-BOOK-02
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../src/app.js';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { BookId } from '../../src/features/book/book.js';
import { DrizzleModerationQueueQuery } from '../../src/features/book/moderation/moderation-queue-query.js';
import { DrizzleReadingStatusRepository } from '../../src/features/reading/status/reading-status-repository.js';
import { DrizzleUserRepository } from '../../src/features/user/user-repository.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import { authHeader, FakeAuthProvider } from '../helpers/auth.js';
import { withApp } from '../helpers/http.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

// #180, #181: the platform admins' moderation queue.
const ADMIN = 'f2eebc99-9c0b-4ef8-bb6d-6bb9bd380c01';
const READER = 'f2eebc99-9c0b-4ef8-bb6d-6bb9bd380c02';
const TABLES = ['users', 'books', 'authors'];

interface QueueItem {
  id: string;
  title: string;
  authors: string[];
  status: string;
  reason: string | null;
  addedBy: { username: string; displayName: string } | null;
}

describe('Moderation queue API', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const userRepository = new DrizzleUserRepository(db);
  const bookRepository = new DrizzleBookRepository(db);
  const app = createApp({
    authProvider: new FakeAuthProvider(),
    userRepository,
    bookRepository,
    moderationQueueQuery: new DrizzleModerationQueueQuery(db),
    readingStatusRepository: new DrizzleReadingStatusRepository(db),
  });

  const call = (baseUrl: string, as: string, method: string, path: string, body?: object) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...authHeader(as), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  /** Adds a book as READER and waits for its automatic checks to settle. */
  async function add(baseUrl: string, body: object): Promise<string> {
    const created = await call(baseUrl, READER, 'POST', '/book', body);
    assert.equal(created.status, 201);
    const id = ((await created.json()) as { id: string }).id;
    for (let i = 0; i < 50; i += 1) {
      const book = await bookRepository.findById(BookId.of(id));
      if (book?.moderation?.type !== 'pending-review') break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return id;
  }

  const queue = async (baseUrl: string) =>
    (await (await call(baseUrl, ADMIN, 'GET', '/admin/books/moderation')).json()) as QueueItem[];

  beforeEach(async () => {
    await truncateTables(pool, TABLES);
    for (const [id, name] of [
      [ADMIN, 'admin'],
      [READER, 'reader'],
    ] as const) {
      await userRepository.save(
        User.register({
          id: UserId.of(id),
          email: Email.of(`${name}@example.com`),
          username: Username.of(`queue_${name}`),
          displayName: `The ${name}`,
        }),
      );
    }
    await pool.query('UPDATE users SET is_platform_admin = true WHERE id = $1', [ADMIN]);
  });

  after(async () => {
    await truncateTables(pool, TABLES);
    await pool.end();
  });

  test('a regular reader is denied the queue and the decisions', async () => {
    await withApp(app, async (baseUrl) => {
      const id = await add(baseUrl, { title: 'The Lost Notebook' });
      for (const [method, path] of [
        ['GET', '/admin/books/moderation'],
        ['POST', `/admin/books/${id}/approve`],
        ['POST', `/admin/books/${id}/reject`],
      ] as const) {
        const body = method === 'POST' ? { reason: 'x' } : undefined;
        const response = await call(baseUrl, READER, method, path, body);
        assert.equal(response.status, 403, `${method} ${path}`);
        assert.equal(((await response.json()) as { code: string }).code, 'PLATFORM_ADMIN_REQUIRED');
      }
    });
  });

  test('GET /me tells whether the reader is a platform admin', async () => {
    await withApp(app, async (baseUrl) => {
      const admin = await (await call(baseUrl, ADMIN, 'GET', '/me')).json();
      const reader = await (await call(baseUrl, READER, 'GET', '/me')).json();
      assert.equal((admin as { isPlatformAdmin: boolean }).isPlatformAdmin, true);
      assert.equal((reader as { isPlatformAdmin: boolean }).isPlatformAdmin, false);
    });
  });

  test('the queue shows each book with who added it, flagged books first', async () => {
    await withApp(app, async (baseUrl) => {
      // A public book the next one duplicates, so the duplicate check flags it.
      const original = await add(baseUrl, { title: 'Dune', authors: ['Frank Herbert'] });
      await call(baseUrl, ADMIN, 'POST', `/admin/books/${original}/approve`);
      const clean = await add(baseUrl, { title: 'The Lost Notebook', authors: ['Rosa'] });
      const duplicate = await add(baseUrl, { title: 'Dune', authors: ['Frank Herbert'] });

      const items = await queue(baseUrl);
      assert.deepEqual(
        items.map((i) => [i.id, i.status]),
        [
          [duplicate, 'flagged'],
          [clean, 'checks-passed'],
        ],
      );
      assert.equal(items[0]!.reason, 'Looks like a duplicate of "Dune"');
      assert.deepEqual(items[1]!.authors, ['Rosa']);
      assert.deepEqual(items[1]!.addedBy, {
        id: READER,
        username: 'queue_reader',
        displayName: 'The reader',
      });
    });
  });

  test('pending books come after the checked ones, oldest first', async () => {
    await withApp(app, async (baseUrl) => {
      const checked = await add(baseUrl, { title: 'Checked' });
      const older = await add(baseUrl, { title: 'Older pending' });
      const newer = await add(baseUrl, { title: 'Newer pending' });
      await pool.query(
        "UPDATE books SET moderation_status = 'pending-review' WHERE id IN ($1, $2)",
        [older, newer],
      );
      assert.deepEqual(
        (await queue(baseUrl)).map((i) => i.id),
        [checked, older, newer],
      );
    });
  });

  test('approving a book makes it public and takes it out of the queue', async () => {
    await withApp(app, async (baseUrl) => {
      const id = await add(baseUrl, { title: 'The Lost Notebook' });
      const approved = await call(baseUrl, ADMIN, 'POST', `/admin/books/${id}/approve`);
      assert.equal(approved.status, 200);
      assert.deepEqual(await approved.json(), { id, status: 'approved', reason: null });
      assert.deepEqual(await queue(baseUrl), []);
      assert.equal((await call(baseUrl, ADMIN, 'GET', `/book/${id}`)).status, 200);
    });
  });

  test('rejecting a book needs a reason, which its creator then sees', async () => {
    await withApp(app, async (baseUrl) => {
      const id = await add(baseUrl, { title: 'The Lost Notebook' });
      const blank = await call(baseUrl, ADMIN, 'POST', `/admin/books/${id}/reject`, {
        reason: '  ',
      });
      assert.equal(blank.status, 400);

      const rejected = await call(baseUrl, ADMIN, 'POST', `/admin/books/${id}/reject`, {
        reason: 'Not a real book',
      });
      assert.equal(rejected.status, 200);
      assert.deepEqual(await rejected.json(), {
        id,
        status: 'rejected',
        reason: 'Not a real book',
      });
      const mine = (await (await call(baseUrl, READER, 'GET', `/book/${id}`)).json()) as {
        moderationStatus: string;
        moderationReason: string;
      };
      assert.equal(mine.moderationStatus, 'rejected');
      assert.equal(mine.moderationReason, 'Not a real book');
      assert.equal((await call(baseUrl, ADMIN, 'GET', `/book/${id}`)).status, 404);
    });
  });

  test('a decided book cannot be decided again', async () => {
    await withApp(app, async (baseUrl) => {
      const id = await add(baseUrl, { title: 'The Lost Notebook' });
      await call(baseUrl, ADMIN, 'POST', `/admin/books/${id}/approve`);
      const again = await call(baseUrl, ADMIN, 'POST', `/admin/books/${id}/reject`, {
        reason: 'Changed my mind',
      });
      assert.equal(again.status, 409);
      assert.equal(
        ((await again.json()) as { code: string }).code,
        'INVALID_MODERATION_TRANSITION',
      );
    });
  });

  test('an unknown id, a malformed id or a catalogue book answers "not found"', async () => {
    await withApp(app, async (baseUrl) => {
      const original = await add(baseUrl, { title: 'Dune' });
      await call(baseUrl, ADMIN, 'POST', `/admin/books/${original}/approve`);
      await pool.query('UPDATE books SET is_community_added = false, moderation_status = null');
      for (const id of [original, 'f2eebc99-9c0b-4ef8-bb6d-6bb9bd380cff', 'not-a-uuid']) {
        const response = await call(baseUrl, ADMIN, 'POST', `/admin/books/${id}/approve`);
        assert.equal(response.status, 404, id);
      }
    });
  });
});
