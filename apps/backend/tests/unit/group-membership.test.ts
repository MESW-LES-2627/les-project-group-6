// @req F-GRP-01
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { GroupMembershipService } from '../../src/features/groups/group/group-membership-service.js';
import {
  AdminCannotLeaveError,
  GroupId,
  GroupPrivacy,
  GroupRoster,
} from '../../src/features/groups/group/group.js';
import { UserId } from '../../src/features/user/user.js';
import { ForbiddenError, NotFoundError } from '../../src/utils/errors.js';
import { InMemoryGroupRosterRepository } from '../helpers/in-memory-repositories.js';

const NOW = new Date('2026-11-04T10:00:00Z');
const ADMIN = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
const MAYA = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380b01');
const STRANGER = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380b09');
const GROUP = GroupId.generate();

describe('Leaving a group', () => {
  let rosters: InMemoryGroupRosterRepository;
  let memberships: GroupMembershipService;

  beforeEach(() => {
    rosters = new InMemoryGroupRosterRepository();
    rosters.put(
      new GroupRoster(GROUP, 'Sprint', 'challenge', ADMIN, [
        { userId: ADMIN, role: 'admin', joinedAt: NOW },
        { userId: MAYA, role: 'member', joinedAt: NOW },
      ]),
    );
    memberships = new GroupMembershipService(rosters);
  });

  test('a member leaves and is no longer in the group', async () => {
    await memberships.leave(GROUP.value, MAYA.value);

    assert.equal((await rosters.findById(GROUP))!.isMember(MAYA), false);
  });

  test('the admin cannot leave while other members remain', async () => {
    await assert.rejects(memberships.leave(GROUP.value, ADMIN.value), AdminCannotLeaveError);
    assert.ok((await rosters.findById(GROUP))!.isMember(ADMIN));
  });

  test('the admin can leave once they are the last member', async () => {
    await memberships.leave(GROUP.value, MAYA.value);
    await memberships.leave(GROUP.value, ADMIN.value);

    assert.equal((await rosters.findById(GROUP))!.members.length, 0);
  });

  test('someone outside the group, or an unknown group, gets not found', async () => {
    await assert.rejects(memberships.leave(GROUP.value, STRANGER.value), NotFoundError);
    await assert.rejects(memberships.leave(GroupId.generate().value, MAYA.value), NotFoundError);
  });
});

describe('Joining a group', () => {
  let rosters: InMemoryGroupRosterRepository;

  const group = (privacy: GroupPrivacy) =>
    new GroupRoster(
      GROUP,
      'Summer Challenge',
      'challenge',
      ADMIN,
      [{ userId: ADMIN, role: 'admin', joinedAt: NOW }],
      privacy,
    );

  beforeEach(() => {
    rosters = new InMemoryGroupRosterRepository();
    rosters.put(group(GroupPrivacy.public()));
  });

  test('any signed-in reader joins a public group, once', async () => {
    const joined: string[] = [];
    const memberships = new GroupMembershipService(
      rosters,
      [{ memberJoined: async (event) => void joined.push(event.userId.value) }],
      () => NOW,
    );

    await memberships.join(GROUP.value, STRANGER.value);
    await memberships.join(GROUP.value, STRANGER.value);

    const roster = (await rosters.findById(GROUP))!;
    assert.ok(roster.isMember(STRANGER));
    assert.deepStrictEqual(joined, [STRANGER.value]);
  });

  test('an invite-only group only accepts invited readers', async () => {
    rosters.put(group(GroupPrivacy.inviteOnly()));
    const memberships = new GroupMembershipService(rosters);

    await assert.rejects(memberships.join(GROUP.value, STRANGER.value), ForbiddenError);
    assert.ok(!(await rosters.findById(GROUP))!.isMember(STRANGER));
  });

  test('an unknown group is not found', async () => {
    const memberships = new GroupMembershipService(rosters);
    await assert.rejects(memberships.join(GroupId.generate().value, STRANGER.value), NotFoundError);
  });
});
