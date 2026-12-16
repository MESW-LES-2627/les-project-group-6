import { Router } from 'express';
import { currentUserId } from '../../../middleware/auth.js';
import { Uuid } from '../../../utils/uuid.js';
import type { NotificationRepository } from './notification-repository.js';

class NotificationId extends Uuid {
  static parseId(raw: unknown): string {
    return Uuid.parse(raw, 'notification id');
  }
}

export function notificationRoutes(notifications: NotificationRepository): Router {
  const router = Router();

  router.get('/me/notifications', async (req, res) => {
    const before =
      req.query.before === undefined ? undefined : NotificationId.parseId(req.query.before);
    res.set('Cache-Control', 'no-store').json(await notifications.list(currentUserId(res), before));
  });

  router.get('/me/notifications/unread-count', async (_req, res) => {
    res
      .set('Cache-Control', 'no-store')
      .json({ count: await notifications.unreadCount(currentUserId(res)) });
  });

  router.patch('/me/notifications/:id/read', async (req, res) => {
    const readAt = await notifications.markRead(
      currentUserId(res),
      NotificationId.parseId(req.params.id),
    );
    res.json({ readAt });
  });

  return router;
}
