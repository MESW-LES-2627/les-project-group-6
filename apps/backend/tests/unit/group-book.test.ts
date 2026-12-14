// @req F-BOOK-02
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BookId } from '../../src/features/book/book.js';
import {
  bookRequestStatusOf,
  BookRequestRuleError,
  GroupBookRequest,
} from '../../src/features/groups/book-requests/group-book.js';
import {
  GroupId,
  GroupRoster,
  NotGroupAdminError,
  NotGroupMemberError,
  type GroupKind,
} from '../../src/features/groups/group/group.js';
import { UserId } from '../../src/features/user/user.js';
import { InvalidValueError } from '../../src/utils/errors.js';

const NOW = new Date('2026-11-04T10:00:00Z');
const LATER = new Date('2026-11-05T09:30:00Z');
const ADMIN = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
const MAYA = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380b01');
const STRANGER = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380b09');
const BOOK = BookId.generate();

const group = (kind: GroupKind = 'challenge') =>
  new GroupRoster(GroupId.generate(), 'Sprint', kind, ADMIN, [
    { userId: ADMIN, role: 'admin', joinedAt: NOW },
    { userId: MAYA, role: 'member', joinedAt: NOW },
  ]);

describe('A request for a reader-added book to count in a challenge (#178)', () => {
  test('a member asks, and it waits for the admin', () => {
    const request = GroupBookRequest.ask(group(), MAYA, BOOK, NOW);
    assert.equal(request.status, 'requested');
    assert.equal(request.answeredAt, null);
    assert.ok(request.requestedBy.equals(MAYA));
  });

  test('only members of a challenge can ask', () => {
    assert.throws(() => GroupBookRequest.ask(group(), STRANGER, BOOK, NOW), NotGroupMemberError);
    assert.throws(
      () => GroupBookRequest.ask(group('book-club'), MAYA, BOOK, NOW),
      BookRequestRuleError,
    );
  });

  test("the admin's own request is approved at once", () => {
    const own = GroupBookRequest.ask(group(), ADMIN, BOOK, NOW);
    assert.equal(own.status, 'approved');
    assert.deepEqual(own.answeredAt, NOW);
  });

  test('the admin approves or rejects it, once', () => {
    const roster = group();
    const approved = GroupBookRequest.ask(roster, MAYA, BOOK, NOW);
    approved.answer(roster, ADMIN, true, LATER);
    assert.equal(approved.status, 'approved');
    assert.deepEqual(approved.answeredAt, LATER);
    assert.throws(() => approved.answer(roster, ADMIN, false, LATER), BookRequestRuleError);

    const rejected = GroupBookRequest.ask(roster, MAYA, BOOK, NOW);
    rejected.answer(roster, ADMIN, false, LATER);
    assert.equal(rejected.status, 'rejected');
  });

  test('nobody but the admin answers it', () => {
    const roster = group();
    const request = GroupBookRequest.ask(roster, MAYA, BOOK, NOW);
    assert.throws(() => request.answer(roster, MAYA, true, LATER), NotGroupAdminError);
    assert.equal(request.status, 'requested');
  });

  test('a stored status outside the known ones is corrupt data', () => {
    assert.equal(bookRequestStatusOf('approved'), 'approved');
    assert.throws(() => bookRequestStatusOf('pending'), InvalidValueError);
  });
});
