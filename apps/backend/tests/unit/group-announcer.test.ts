// @req F-GRP-02
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { GroupAnnouncer } from '../../src/features/groups/chat/group-announcer.js';
import { GroupId } from '../../src/features/groups/group/group.js';
import { Email, User, UserId, Username } from '../../src/features/user/user.js';
import {
  InMemoryUserRepository,
  RecordingSystemMessages,
} from '../helpers/in-memory-repositories.js';

const ADMIN = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
const STRANGER = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380b09');
const AT = new Date('2026-11-04T10:00:00Z');

describe('GroupAnnouncer', () => {
  let chat: RecordingSystemMessages;
  let announcer: GroupAnnouncer;
  const groupId = GroupId.generate();

  beforeEach(async () => {
    const users = new InMemoryUserRepository();
    await users.save(
      User.register({
        id: ADMIN,
        email: Email.of('ana@example.com'),
        username: Username.of('ana'),
        displayName: 'Ana',
      }),
    );
    chat = new RecordingSystemMessages();
    announcer = new GroupAnnouncer(chat, users);
  });

  test('posts one system message in the group chat for each event', async () => {
    await announcer.groupChanged({ kind: 'challenge-created', groupId, by: ADMIN, at: AT });
    await announcer.groupChanged({
      kind: 'club-started',
      groupId,
      by: ADMIN,
      clubName: 'Classics',
      book: 'Emma',
      deadline: '2026-11-30',
      at: AT,
    });
    await announcer.groupChanged({
      kind: 'round-started',
      groupId,
      by: ADMIN,
      round: 2,
      book: 'Piranesi',
      deadline: '2026-12-31',
      at: AT,
    });
    await announcer.groupChanged({ kind: 'voting-opened', groupId, by: ADMIN, at: AT });

    assert.ok(chat.posts.every((p) => p.groupId.equals(groupId)));
    assert.deepStrictEqual(chat.texts, [
      'Ana created the challenge',
      'Ana started Classics. Round 1: Emma, closes 30 November 2026.',
      'Piranesi was selected by admin Ana. Round 2 closes 31 December 2026.',
      'Voting for the next book is open. Propose a title and vote.',
    ]);
  });

  test('names the admin generically when their account is gone', async () => {
    await announcer.groupChanged({ kind: 'challenge-created', groupId, by: STRANGER, at: AT });
    await announcer.groupChanged({
      kind: 'round-started',
      groupId,
      by: STRANGER,
      round: 3,
      book: 'Dune',
      deadline: '2027-01-31',
      at: AT,
    });

    assert.deepStrictEqual(chat.texts, [
      'The admin created the challenge',
      'Dune was selected by the admin. Round 3 closes 31 January 2027.',
    ]);
  });
});
