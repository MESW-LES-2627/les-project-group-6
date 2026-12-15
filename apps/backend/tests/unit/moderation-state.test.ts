// @req F-BOOK-02
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  InvalidModerationTransitionError,
  ModerationState,
} from '../../src/features/book/moderation/moderation-state.js';
import { InvalidValueError } from '../../src/utils/errors.js';

// #180, #181: the moderation lifecycle of a reader-added book (State pattern).
describe('ModerationState', () => {
  test('a new book waits for review and is not public', () => {
    const state = ModerationState.pendingReview();
    assert.equal(state.type, 'pending-review');
    assert.equal(state.isPublic, false);
    assert.equal(state.reason, null);
  });

  test('pending review can be flagged, pass the checks, be approved or rejected', () => {
    const pending = ModerationState.pendingReview();
    const flagged = pending.flag('  Looks like a duplicate  ');
    assert.equal(flagged.type, 'flagged');
    assert.equal(flagged.reason, 'Looks like a duplicate');
    assert.equal(pending.passChecks().type, 'checks-passed');
    assert.equal(pending.approve().type, 'approved');
    assert.equal(pending.reject('Spam').type, 'rejected');
  });

  test('flagged and checks-passed books wait for an admin only', () => {
    for (const state of [
      ModerationState.pendingReview().flag('Duplicate'),
      ModerationState.pendingReview().passChecks(),
    ]) {
      assert.equal(state.isPublic, false);
      assert.equal(state.approve().type, 'approved');
      assert.equal(state.reject('Not a real book').reason, 'Not a real book');
      assert.throws(() => state.flag('again'), InvalidModerationTransitionError);
      assert.throws(() => state.passChecks(), InvalidModerationTransitionError);
    }
  });

  test('an approved book is public and final', () => {
    const approved = ModerationState.pendingReview().approve();
    assert.equal(approved.isPublic, true);
    assert.throws(() => approved.approve(), InvalidModerationTransitionError);
    assert.throws(() => approved.reject('late'), InvalidModerationTransitionError);
    assert.throws(() => approved.flag('late'), InvalidModerationTransitionError);
  });

  test('a rejected book keeps its reason, stays private and is final', () => {
    const rejected = ModerationState.pendingReview().reject('Offensive title');
    assert.equal(rejected.isPublic, false);
    assert.equal(rejected.reason, 'Offensive title');
    assert.throws(() => rejected.approve(), InvalidModerationTransitionError);
    assert.throws(() => rejected.reject('again'), InvalidModerationTransitionError);
  });

  test('a flag or a rejection needs a reason of at most 500 characters', () => {
    const pending = ModerationState.pendingReview();
    assert.throws(() => pending.flag('   '), InvalidValueError);
    assert.throws(() => pending.reject(''), InvalidValueError);
    assert.throws(() => pending.reject(42 as unknown as string), InvalidValueError);
    assert.throws(() => pending.reject('x'.repeat(501)), InvalidValueError);
    assert.equal(pending.reject('x'.repeat(500)).reason?.length, 500);
  });

  test('a refused transition is a 409 business rule with a code', () => {
    assert.throws(
      () => ModerationState.pendingReview().approve().reject('x'),
      (e: unknown) =>
        e instanceof InvalidModerationTransitionError &&
        e.code === 'INVALID_MODERATION_TRANSITION' &&
        /approved to rejected/.test(e.message),
    );
  });

  test('from() rebuilds a stored state with its reason', () => {
    for (const type of ['pending-review', 'checks-passed', 'approved'] as const) {
      assert.equal(ModerationState.from(type, null).type, type);
    }
    const flagged = ModerationState.from('flagged', 'Duplicate');
    assert.equal(flagged.type, 'flagged');
    assert.equal(flagged.reason, 'Duplicate');
    assert.equal(ModerationState.from('rejected', 'Spam').reason, 'Spam');
  });

  test('from() refuses an unknown status', () => {
    assert.throws(() => ModerationState.from('banned', null), InvalidValueError);
  });
});
