import type { ChatMessage } from '../../groups/chat/chat-message.js';
import type { GroupInvite } from '../../groups/invite/group-invite.js';
import type { Friendship } from '../friend/friend.js';
import type { NotificationRepository } from './notification-repository.js';

type OpenChatReaders = (groupId: string) => Promise<ReadonlySet<string>>;
type NotificationWriter = Pick<NotificationRepository, 'add' | 'chatRecipients'>;

/** Source repositories pass a transaction-bound writer so changes commit together. */
export class NotificationService {
  constructor(private readonly openChatReaders: OpenChatReaders = async () => new Set()) {}

  friendRequested(repository: NotificationWriter, friendship: Friendship) {
    return repository.add({
      kind: 'friend-request',
      recipientId: friendship.addresseeId.value,
      actorId: friendship.requesterId.value,
      sourceId: friendship.id.value,
      createdAt: friendship.createdAt.toISOString(),
    });
  }

  groupInvited(repository: NotificationWriter, invite: GroupInvite, groupName: string) {
    return repository.add({
      kind: 'group-invite',
      recipientId: invite.inviteeId.value,
      actorId: invite.inviterId.value,
      sourceId: invite.id.value,
      groupId: invite.groupId.value,
      groupName,
      createdAt: invite.createdAt.toISOString(),
    });
  }

  async chatMessageCreated(repository: NotificationWriter, message: ChatMessage) {
    if (!message.authorId || message.kind !== 'text') return;
    const groupId = message.groupId.value;
    const actorId = message.authorId.value;
    const recipients = await repository.chatRecipients(groupId, actorId);
    const present = await this.openChatReaders(groupId);
    await repository.add(
      ...recipients
        .filter(({ recipientId }) => !present.has(recipientId))
        .map(({ recipientId, groupName }) => ({
          kind: 'chat-message' as const,
          recipientId,
          actorId,
          groupId,
          groupName,
          sourceId: message.id.value,
          createdAt: message.createdAt.toISOString(),
        })),
    );
  }
}
