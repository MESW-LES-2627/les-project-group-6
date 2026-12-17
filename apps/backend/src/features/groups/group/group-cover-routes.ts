import { Router } from 'express';
import { currentUserId } from '../../../middleware/auth.js';
import type { GroupCoverService } from './group-cover-service.js';

// #217: the browser asks for a ticket, uploads the image to storage, then sets its path.
export function groupCoverRoutes(covers: GroupCoverService): Router {
  const router = Router();

  router.post('/groups/:id/cover/uploads', async (req, res) => {
    const { contentType, size } = req.body ?? {};
    res
      .status(201)
      .json(await covers.uploadTicket(req.params.id, currentUserId(res), contentType, size));
  });

  router.put('/groups/:id/cover', async (req, res) => {
    const coverUrl = await covers.set(req.params.id, currentUserId(res), req.body?.path);
    res.status(200).json({ coverUrl });
  });

  router.delete('/groups/:id/cover', async (req, res) => {
    await covers.remove(req.params.id, currentUserId(res));
    res.status(204).end();
  });

  return router;
}
