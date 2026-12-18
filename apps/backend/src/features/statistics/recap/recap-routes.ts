import { Router } from 'express';
import { currentUser } from '../../../middleware/auth.js';
import type { RecapService } from './recap-service.js';

// F-RET-01: the signed-in reader's own recaps; the reader comes from the token.
export function recapRoutes(recaps: RecapService): Router {
  const router = Router();

  router.get('/me/recaps', async (_req, res) => {
    res.status(200).json(await recaps.list(currentUser(res)));
  });

  router.get('/me/recaps/:period', async (req, res) => {
    res.status(200).json(await recaps.get(currentUser(res), req.params.period));
  });

  return router;
}
