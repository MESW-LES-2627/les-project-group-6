// Group chat (ADR-0006): REST sends and reads, the socket only pushes.
import { JSON_HEADERS, apiFetch, errorMessage } from './http';

export interface ApiChatMessage {
  id: string;
  seq: number;
  groupId: string;
  kind: 'text' | 'system';
  authorId: string | null;
  clientId: string | null;
  /** Null once the message is deleted. */
  body: string | null;
  createdAt: string;
  /** Set when the author replaced the text; null for messages never edited. */
  editedAt: string | null;
  deletedAt: string | null;
  /** Short-lived link to the attached picture; null without one or once deleted (#217). */
  imageUrl?: string | null;
}

export async function getGroupMessages(
  groupId: string,
  cursor: { after?: number; before?: number } = {},
): Promise<ApiChatMessage[]> {
  const query = new URLSearchParams();
  if (cursor.after !== undefined) query.set('after', String(cursor.after));
  if (cursor.before !== undefined) query.set('before', String(cursor.before));
  const search = query.size ? `?${query}` : '';
  const response = await apiFetch(`/groups/${encodeURIComponent(groupId)}/messages${search}`);

  if (!response.ok) {
    throw new Error(
      await errorMessage(response, `Failed to load messages: HTTP ${response.status}`),
    );
  }

  return response.json() as Promise<ApiChatMessage[]>;
}

/** Sends a message; retrying with the same clientId never stores it twice. */
export async function sendGroupMessage(
  groupId: string,
  payload: { clientId: string; body: string; imagePath?: string },
): Promise<ApiChatMessage> {
  const response = await apiFetch(`/groups/${encodeURIComponent(groupId)}/messages`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(
      await errorMessage(response, `Failed to send message: HTTP ${response.status}`),
    );
  }

  return response.json() as Promise<ApiChatMessage>;
}

/** Replaces the text of one of the reader's own messages; only the author may. */
export async function editGroupMessage(
  groupId: string,
  messageId: string,
  body: string,
): Promise<ApiChatMessage> {
  const response = await apiFetch(
    `/groups/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify({ body }) },
  );

  if (!response.ok) {
    throw new Error(
      await errorMessage(response, `Failed to edit message: HTTP ${response.status}`),
    );
  }

  return response.json() as Promise<ApiChatMessage>;
}

export async function deleteGroupMessage(groupId: string, messageId: string): Promise<void> {
  const response = await apiFetch(
    `/groups/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' },
  );

  if (!response.ok) {
    throw new Error(
      await errorMessage(response, `Failed to delete message: HTTP ${response.status}`),
    );
  }
}
