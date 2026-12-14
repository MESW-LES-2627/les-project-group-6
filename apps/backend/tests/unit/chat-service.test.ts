// @req F-GRP-02
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { GroupId } from '../../src/features/groups/group/group.js';
import type {
  ChatMessageDto,
  MessageDeletedEvent,
} from '../../src/features/groups/chat/chat-dto.js';
import type { ChatNotifier } from '../../src/features/groups/chat/chat-notifier.js';
import { ChatService } from '../../src/features/groups/chat/chat-service.js';
import { UserId } from '../../src/features/user/user.js';
import { ForbiddenError, InvalidValueError, NotFoundError } from '../../src/utils/errors.js';
import { InvalidImageError } from '../../src/features/image-upload/image.js';
import { ImageUploads } from '../../src/features/image-upload/image-uploads.js';
import {
  InMemoryChatMessageRepository,
  InMemoryGroupMembership,
  InMemoryImageStorage,
} from '../helpers/in-memory-repositories.js';

const groupId = GroupId.generate();
const admin = UserId.of('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
const member = UserId.of('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12');
const otherMember = UserId.of('e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a15');
const outsider = UserId.of('c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a13');
const CLIENT_ID = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a14';

class RecordingNotifier implements ChatNotifier {
  created: ChatMessageDto[] = [];
  edited: ChatMessageDto[] = [];
  deleted: MessageDeletedEvent[] = [];
  messageCreated(message: ChatMessageDto): void {
    this.created.push(message);
  }
  messageEdited(message: ChatMessageDto): void {
    this.edited.push(message);
  }
  messageDeleted(event: MessageDeletedEvent): void {
    this.deleted.push(event);
  }
  leave(): void {}
}

describe('ChatService', () => {
  let notifier: RecordingNotifier;
  let chat: ChatService;

  beforeEach(() => {
    const members = new InMemoryGroupMembership();
    members.add(groupId, admin, 'admin');
    members.add(groupId, member);
    members.add(groupId, otherMember);
    notifier = new RecordingNotifier();
    chat = new ChatService(new InMemoryChatMessageRepository(), members, notifier);
  });

  const send = (userId = member, clientId = CLIENT_ID, body = 'Hello') =>
    chat.send({ groupId: groupId.value, userId: userId.value, clientId, body });

  test('send stores the message, then pushes it to the group', async () => {
    const { message, created } = await send();
    assert.equal(created, true);
    assert.equal(message.seq, 1);
    assert.deepEqual(
      notifier.created.map((m) => m.body),
      ['Hello'],
    );
  });

  test('a retried send with the same client id is stored and pushed once', async () => {
    const first = await send();
    const retry = await send();
    assert.equal(retry.created, false);
    assert.ok(retry.message.id.equals(first.message.id));
    assert.equal(notifier.created.length, 1);
  });

  test('only members can send or read', async () => {
    await assert.rejects(send(outsider), ForbiddenError);
    await assert.rejects(
      chat.history({ groupId: groupId.value, userId: outsider.value }),
      ForbiddenError,
    );
  });

  test('history pages by seq: latest, after and before', async () => {
    for (let i = 1; i <= 5; i++) {
      await send(member, `d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a0${i}`, `m${i}`);
    }
    const page = (q: object) =>
      chat
        .history({ groupId: groupId.value, userId: member.value, ...q })
        .then((list) => list.map((m) => m.body.value));

    assert.deepEqual(await page({ limit: '2' }), ['m4', 'm5']);
    assert.deepEqual(await page({ after: '3' }), ['m4', 'm5']);
    assert.deepEqual(await page({ before: '3', limit: 1 }), ['m2']);
    await assert.rejects(page({ after: 1, before: 3 }), InvalidValueError);
    await assert.rejects(page({ limit: 0 }), InvalidValueError);
    await assert.rejects(page({ after: 'abc' }), InvalidValueError);
  });

  test('the author deletes their message and the group is told', async () => {
    const { message } = await send();
    await chat.delete({
      groupId: groupId.value,
      messageId: message.id.value,
      userId: member.value,
    });
    assert.deepEqual(notifier.deleted, [{ id: message.id.value, groupId: groupId.value, seq: 1 }]);

    const [stored] = await chat.history({ groupId: groupId.value, userId: member.value });
    assert.equal(stored!.isDeleted, true);
  });

  test('deleting twice notifies once', async () => {
    const { message } = await send();
    const command = { groupId: groupId.value, messageId: message.id.value, userId: admin.value };
    await chat.delete(command);
    await chat.delete(command);
    assert.equal(notifier.deleted.length, 1);
  });

  test('a member cannot delete someone else’s message', async () => {
    const { message } = await send(admin);
    await assert.rejects(
      chat.delete({ groupId: groupId.value, messageId: message.id.value, userId: member.value }),
      ForbiddenError,
    );
  });

  test('the author edits their message and the group is pushed the new text', async () => {
    const { message } = await send();
    const edited = await chat.edit({
      groupId: groupId.value,
      messageId: message.id.value,
      userId: member.value,
      body: '  See you at 8  ',
    });

    assert.equal(edited.body.value, 'See you at 8');
    assert.ok(edited.editedAt);
    assert.deepEqual(
      notifier.edited.map((m) => [m.id, m.body]),
      [[message.id.value, 'See you at 8']],
    );
    assert.ok(notifier.edited[0]!.editedAt);

    const [stored] = await chat.history({ groupId: groupId.value, userId: member.value });
    assert.equal(stored!.body.value, 'See you at 8');
  });

  test('a member cannot edit someone else’s message, not even the admin', async () => {
    const { message } = await send();
    for (const userId of [otherMember, admin]) {
      await assert.rejects(
        chat.edit({
          groupId: groupId.value,
          messageId: message.id.value,
          userId: userId.value,
          body: 'Changed',
        }),
        ForbiddenError,
      );
    }
    assert.equal(notifier.edited.length, 0);
  });

  test('a deleted message cannot be edited', async () => {
    const { message } = await send();
    await chat.delete({
      groupId: groupId.value,
      messageId: message.id.value,
      userId: member.value,
    });
    await assert.rejects(
      chat.edit({
        groupId: groupId.value,
        messageId: message.id.value,
        userId: member.value,
        body: 'Changed',
      }),
      ForbiddenError,
    );
  });

  test('editing an unknown message is not found', async () => {
    await assert.rejects(
      chat.edit({
        groupId: groupId.value,
        messageId: CLIENT_ID,
        userId: member.value,
        body: 'Changed',
      }),
      NotFoundError,
    );
  });

  test('deleting an unknown message is not found', async () => {
    await assert.rejects(
      chat.delete({ groupId: groupId.value, messageId: CLIENT_ID, userId: member.value }),
      NotFoundError,
    );
  });

  test('system messages are stored and pushed without an author', async () => {
    await chat.postSystem(groupId, 'Ana created the challenge');
    assert.equal(notifier.created[0]!.kind, 'system');
    assert.equal(notifier.created[0]!.authorId, null);
  });

  test('canListen is true only for members with valid ids', async () => {
    assert.equal(await chat.canListen(groupId.value, member.value), true);
    assert.equal(await chat.canListen(groupId.value, outsider.value), false);
    assert.equal(await chat.canListen('nope', member.value), false);
  });

  describe('pictures (#217)', () => {
    let storage: InMemoryImageStorage;
    let withImages: ChatService;

    beforeEach(() => {
      const members = new InMemoryGroupMembership();
      members.add(groupId, admin, 'admin');
      members.add(groupId, member);
      storage = new InMemoryImageStorage();
      withImages = new ChatService(
        new InMemoryChatMessageRepository(),
        members,
        notifier,
        undefined,
        new ImageUploads(storage),
      );
    });

    const uploaded = async (userId = member) => {
      const ticket = await withImages.uploadImage({
        groupId: groupId.value,
        userId: userId.value,
        contentType: 'image/png',
        size: 1024,
      });
      storage.upload('chat-media', ticket.path);
      return ticket.path;
    };

    test('a member sends a picture without text; the push carries a signed link', async () => {
      const imagePath = await uploaded();
      const { message } = await withImages.send({
        groupId: groupId.value,
        userId: member.value,
        clientId: CLIENT_ID,
        body: '',
        imagePath,
      });
      assert.equal(message.imagePath, imagePath);
      assert.equal(message.body.value, '');
      assert.match(notifier.created.at(-1)!.imageUrl!, /sign\/chat-media\//);
    });

    test('history gives each picture a link, and none once deleted', async () => {
      const imagePath = await uploaded();
      const { message } = await withImages.send({
        groupId: groupId.value,
        userId: member.value,
        clientId: CLIENT_ID,
        body: 'Look',
        imagePath,
      });
      let [dto] = await withImages.toDtos([message]);
      assert.ok(dto!.imageUrl);
      await withImages.delete({
        groupId: groupId.value,
        messageId: message.id.value,
        userId: member.value,
      });
      [dto] = await withImages.toDtos([message]);
      assert.equal(dto!.imageUrl, null);
    });

    test('the caption of a picture can be edited to empty', async () => {
      const imagePath = await uploaded();
      const { message } = await withImages.send({
        groupId: groupId.value,
        userId: member.value,
        clientId: CLIENT_ID,
        body: 'Caption',
        imagePath,
      });
      const edited = await withImages.edit({
        groupId: groupId.value,
        messageId: message.id.value,
        userId: member.value,
        body: '  ',
      });
      assert.equal(edited.body.value, '');
    });

    test('outsiders get no upload ticket', async () => {
      await assert.rejects(uploaded(outsider), ForbiddenError);
    });

    test('a picture that was never uploaded is refused', async () => {
      const ticket = await withImages.uploadImage({
        groupId: groupId.value,
        userId: member.value,
        contentType: 'image/png',
        size: 1024,
      });
      await assert.rejects(
        withImages.send({
          groupId: groupId.value,
          userId: member.value,
          clientId: CLIENT_ID,
          body: '',
          imagePath: ticket.path,
        }),
        NotFoundError,
      );
    });

    test('a path from another group is refused', async () => {
      await assert.rejects(
        withImages.send({
          groupId: groupId.value,
          userId: member.value,
          clientId: CLIENT_ID,
          body: '',
          imagePath: `groups/${GroupId.generate().value}/${crypto.randomUUID()}.png`,
        }),
        InvalidImageError,
      );
    });
  });

  test('without image storage, pictures are refused', async () => {
    await assert.rejects(
      chat.uploadImage({
        groupId: groupId.value,
        userId: member.value,
        contentType: 'image/png',
        size: 10,
      }),
      InvalidValueError,
    );
  });
});
