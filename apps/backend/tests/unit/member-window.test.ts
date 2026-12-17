// @req F-GRP-04
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { memberWindows } from '../../src/features/groups/group/member-window.js';
import { UserId } from '../../src/features/user/user.js';

const ANA = UserId.generate();
const BEN = UserId.generate();
const START = new Date('2026-11-05T00:00:00Z');

describe('memberWindows', () => {
  test('a member counts from the later of joining and the period start', () => {
    const windows = memberWindows(
      [
        { userId: ANA, role: 'admin', joinedAt: new Date('2026-11-01T09:00:00Z') },
        { userId: BEN, role: 'member', joinedAt: new Date('2026-11-07T18:30:00Z') },
      ],
      START,
    );

    assert.deepEqual(windows, [
      { userId: ANA.value, from: START },
      { userId: BEN.value, from: new Date('2026-11-07T18:30:00Z') },
    ]);
  });

  test('a member who joined exactly at the start counts from the start', () => {
    const [window] = memberWindows([{ userId: ANA, role: 'admin', joinedAt: START }], START);
    assert.deepEqual(window, { userId: ANA.value, from: START });
  });

  test('no members, no windows', () => {
    assert.deepEqual(memberWindows([], START), []);
  });
});
