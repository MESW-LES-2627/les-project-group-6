import type { ChatMessage, MessageKind } from './chat-message.js';

// Shape of a message on the wire, for REST responses and socket events alike.
export interface ChatMessageDto {
  id: string;
  seq: number;
  groupId: string;
  kind: MessageKind;
  authorId: string | null;
  clientId: string | null;
  /** Null once the message is deleted, so its text is no longer served. */
  body: string | null;
  /** Short-lived link to the message's picture; null without one or once deleted. */
  imageUrl: string | null;
  createdAt: string;
  /** Set when the author replaced the text; null for messages never edited. */
  editedAt: string | null;
  deletedAt: string | null;
}

export function toChatMessageDto(
  message: ChatMessage,
  imageUrl: string | null = null,
): ChatMessageDto {
  return {
    id: message.id.value,
    seq: message.seq ?? 0,
    groupId: message.groupId.value,
    kind: message.kind,
    authorId: message.authorId?.value ?? null,
    clientId: message.clientId?.value ?? null,
    body: message.isDeleted ? null : message.body.value,
    imageUrl: message.isDeleted ? null : imageUrl,
    createdAt: message.createdAt.toISOString(),
    editedAt: message.editedAt?.toISOString() ?? null,
    deletedAt: message.deletedAt?.toISOString() ?? null,
  };
}

export interface MessageDeletedEvent {
  id: string;
  groupId: string;
  seq: number;
}
