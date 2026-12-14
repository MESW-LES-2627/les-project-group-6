// @req F-GRP-01
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { GroupCoverService } from '../../src/features/groups/group/group-cover-service.js';
import { GroupId, GroupRoster, NotGroupAdminError } from '../../src/features/groups/group/group.js';
import { InvalidImageError } from '../../src/features/image-upload/image.js';
import { ImageUploads } from '../../src/features/image-upload/image-uploads.js';
import { UserId } from '../../src/features/user/user.js';
import { NotFoundError } from '../../src/utils/errors.js';
import {
  InMemoryGroupRosterRepository,
  InMemoryImageStorage,
} from '../helpers/in-memory-repositories.js';

const NOW = new Date('2026-12-06T10:00:00Z');
const ADMIN = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
const MAYA = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380b01');
const STRANGER = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380b09');
const GROUP = GroupId.generate();

describe('Group cover', () => {
  let rosters: InMemoryGroupRosterRepository;
  let storage: InMemoryImageStorage;
  let covers: GroupCoverService;

  beforeEach(() => {
    rosters = new InMemoryGroupRosterRepository();
    rosters.put(
      new GroupRoster(GROUP, 'Summer Readers', 'challenge', ADMIN, [
        { userId: ADMIN, role: 'admin', joinedAt: NOW },
        { userId: MAYA, role: 'member', joinedAt: NOW },
      ]),
    );
    storage = new InMemoryImageStorage();
    covers = new GroupCoverService(rosters, new ImageUploads(storage));
  });

  test('the admin uploads a cover and it becomes the group cover', async () => {
    const ticket = await covers.uploadTicket(GROUP.value, ADMIN.value, 'image/webp', 5000);
    assert.equal(ticket.bucket, 'group-covers');
    storage.upload('group-covers', ticket.path);

    const url = await covers.set(GROUP.value, ADMIN.value, ticket.path);

    assert.equal(url, `https://storage.test/public/group-covers/${ticket.path}`);
    assert.equal(rosters.covers.get(GROUP.value), url);
  });

  test('the admin removes the cover, back to the default', async () => {
    await covers.remove(GROUP.value, ADMIN.value);
    assert.equal(rosters.covers.get(GROUP.value), null);
  });

  test('a member who is not the admin cannot change the cover', async () => {
    await assert.rejects(
      covers.uploadTicket(GROUP.value, MAYA.value, 'image/png', 10),
      NotGroupAdminError,
    );
    await assert.rejects(covers.remove(GROUP.value, MAYA.value), NotGroupAdminError);
  });

  test('a non-member gets not found', async () => {
    await assert.rejects(covers.set(GROUP.value, STRANGER.value, 'x'), NotFoundError);
    await assert.rejects(covers.remove(GroupId.generate().value, ADMIN.value), NotFoundError);
  });

  test('a path from another group is refused', async () => {
    const other = `groups/${GroupId.generate().value}/${crypto.randomUUID()}.png`;
    await assert.rejects(covers.set(GROUP.value, ADMIN.value, other), InvalidImageError);
  });
});
