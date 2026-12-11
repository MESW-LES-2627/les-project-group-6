import { Router } from 'express';
import { currentUser } from '../../middleware/auth.js';
import type { ProfilePhotoService } from './profile-photo-service.js';

// #251: the browser asks for a ticket, uploads the picture to storage, then sets its path.
export function profilePhotoRoutes(photos: ProfilePhotoService): Router {
  const router = Router();

  router.post('/me/photo/uploads', async (req, res) => {
    const { contentType, size } = req.body ?? {};
    res.status(201).json(await photos.uploadTicket(currentUser(res), contentType, size));
  });

  router.put('/me/photo', async (req, res) => {
    const photoUrl = await photos.set(currentUser(res), req.body?.path);
    res.status(200).json({ photoUrl });
  });

  router.delete('/me/photo', async (_req, res) => {
    await photos.remove(currentUser(res));
    res.status(204).end();
  });

  return router;
}
