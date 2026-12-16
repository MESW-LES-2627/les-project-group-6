import { getJson, id } from './http';

export interface ApiNotification {
  id: string;
  kind: 'friend-request' | 'group-invite' | 'chat-message';
  sourceId: string;
  actorName: string | null;
  groupId: string | null;
  groupName: string | null;
  createdAt: string;
  readAt: string | null;
}

export function getNotifications(signal: AbortSignal, before?: string) {
  return getJson<{ items: ApiNotification[]; nextCursor: string | null }>(
    `/me/notifications${before ? `?before=${id(before)}` : ''}`,
    'Could not load notifications',
    { signal },
  );
}

export function getUnreadNotificationCount(signal: AbortSignal) {
  return getJson<{ count: number }>(
    '/me/notifications/unread-count',
    'Could not load unread count',
    { signal },
  );
}

export function markNotificationRead(notificationId: string, signal: AbortSignal) {
  return getJson<{ readAt: string }>(
    `/me/notifications/${id(notificationId)}/read`,
    'Could not mark the notification as read',
    { method: 'PATCH', signal },
  );
}
