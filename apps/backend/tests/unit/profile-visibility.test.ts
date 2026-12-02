// @req F-PROF-02
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CanViewProfile } from '../../src/features/user/profile-visibility.js';
import { UserId } from '../../src/features/user/user.js';

const OWNER = UserId.of('c1eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
const FRIEND = UserId.of('c1eebc99-9c0b-4ef8-bb6d-6bb9bd380a12');
const STRANGER = UserId.of('c1eebc99-9c0b-4ef8-bb6d-6bb9bd380a13');

describe('CanViewProfile', () => {
  test('the owner always sees their own profile, even when it is private', () => {
    const access = new CanViewProfile(OWNER, 'private');

    assert.equal(access.isSatisfiedBy(OWNER, false), true);
  });

  test('a public profile is visible to a stranger', () => {
    const access = new CanViewProfile(OWNER, 'public');

    assert.equal(access.isSatisfiedBy(STRANGER, false), true);
  });

  test('a private profile is visible to a friend', () => {
    const access = new CanViewProfile(OWNER, 'private');

    assert.equal(access.isSatisfiedBy(FRIEND, true), true);
  });

  test('a private profile is hidden from a stranger', () => {
    const access = new CanViewProfile(OWNER, 'private');

    assert.equal(access.isSatisfiedBy(STRANGER, false), false);
  });

  test('only a private profile seen by someone else needs the friend lookup', () => {
    assert.equal(new CanViewProfile(OWNER, 'private').needsFriendship(OWNER), false);
    assert.equal(new CanViewProfile(OWNER, 'public').needsFriendship(STRANGER), false);
    assert.equal(new CanViewProfile(OWNER, 'private').needsFriendship(STRANGER), true);
  });
});
