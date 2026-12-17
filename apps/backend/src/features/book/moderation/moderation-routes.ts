import { Router } from 'express';
import { requirePlatformAdmin } from '../../../middleware/auth.js';
import type { ModerationService } from './moderation-service.js';

// #180: the moderation queue, for platform admins only (behind `authenticate` and
// `requireUser`, plus `requirePlatformAdmin` here).
export function moderationRoutes(moderation: ModerationService): Router {
  const router = Router();
  router.use('/admin/books', requirePlatformAdmin);

  router.get('/admin/books/moderation', async (_req, res) => {
    res.status(200).json(await moderation.waiting());
  });

  router.post('/admin/books/:id/approve', async (req, res) => {
    res.status(200).json(await moderation.approve(req.params.id));
  });

  router.post('/admin/books/:id/reject', async (req, res) => {
    res.status(200).json(await moderation.reject(req.params.id, req.body?.reason));
  });

  return router;
}
