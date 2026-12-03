// @req F-BOOK-02
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

// #178: group_books (migration 0019) ties a request to share a reader-added book with a
// group to the requester's membership, so the database removes it when they leave.
describe('group_books table', () => {
  const pool = createTestPool();
  const ADMIN = 'a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a01';
  const READER = 'a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a02';
  const OUTSIDER = 'a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a03';
  let groupId: string;
  let bookId: string;

  const requests = async () =>
    (await pool.query('SELECT group_id, book_id, status FROM group_books')).rows;

  const request = (by: string, status = 'requested') =>
    pool.query(
      'INSERT INTO group_books (group_id, book_id, requested_by, status) VALUES ($1, $2, $3, $4)',
      [groupId, bookId, by, status],
    );

  beforeEach(async () => {
    await truncateTables(pool, ['users', 'books', 'groups']);
    for (const id of [ADMIN, READER, OUTSIDER]) {
      await pool.query(
        'INSERT INTO users (id, email, username, display_name) VALUES ($1, $2, $3, $4)',
        [id, `${id}@example.com`, `user_${id.slice(-4)}`, 'Reader'],
      );
    }
    groupId = (
      await pool.query<{ id: string }>(
        "INSERT INTO groups (name, description, kind, admin_id) VALUES ('Night Readers', '', 'challenge', $1) RETURNING id",
        [ADMIN],
      )
    ).rows[0]!.id;
    await pool.query(
      "INSERT INTO member (group_id, user_id, role) VALUES ($1, $2, 'admin'), ($1, $3, 'member')",
      [groupId, ADMIN, READER],
    );
    bookId = (
      await pool.query<{ id: string }>(
        "INSERT INTO books (title, is_community_added) VALUES ('The Lost Notebook', true) RETURNING id",
      )
    ).rows[0]!.id;
  });

  after(async () => {
    await truncateTables(pool, ['users', 'books', 'groups']);
    await pool.end();
  });

  test('a member can ask to share a book; it starts as requested', async () => {
    await pool.query(
      'INSERT INTO group_books (group_id, book_id, requested_by) VALUES ($1, $2, $3)',
      [groupId, bookId, READER],
    );
    assert.deepEqual(await requests(), [
      { group_id: groupId, book_id: bookId, status: 'requested' },
    ]);
  });

  test('someone outside the group cannot ask', async () => {
    await assert.rejects(request(OUTSIDER), { code: '23503' });
  });

  test('a book is asked for once per group', async () => {
    await request(READER);
    await assert.rejects(request(ADMIN), { code: '23505' });
  });

  test('only requested, approved and rejected are valid states', async () => {
    await assert.rejects(request(READER, 'pending'), { code: '23514' });
  });

  test('the request goes away when the requester leaves the group', async () => {
    await request(READER, 'approved');
    await pool.query('DELETE FROM member WHERE group_id = $1 AND user_id = $2', [groupId, READER]);
    assert.deepEqual(await requests(), []);
  });

  test('the request goes away with the book and with the group', async () => {
    await request(READER);
    await pool.query('DELETE FROM books WHERE id = $1', [bookId]);
    assert.deepEqual(await requests(), []);

    bookId = (
      await pool.query<{ id: string }>(
        "INSERT INTO books (title, is_community_added) VALUES ('Another', true) RETURNING id",
      )
    ).rows[0]!.id;
    await request(READER);
    await pool.query('DELETE FROM groups WHERE id = $1', [groupId]);
    assert.deepEqual(await requests(), []);
  });
});
