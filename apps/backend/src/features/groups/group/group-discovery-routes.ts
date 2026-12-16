import { Router } from 'express';
import { currentUserId } from '../../../middleware/auth.js';
import type { GroupDiscoveryService } from './group-discovery-service.js';

// The acting reader is always the signed-in user (from the token).
export function groupDiscoveryRoutes(discovery: GroupDiscoveryService): Router {
  const router = Router();

  router.get('/groups/discover', async (req, res) => {
    const raw = req.query.q ?? req.query.search;
    const search = typeof raw === 'string' ? raw : '';
    const groups = await discovery.discover(currentUserId(res), search);
    res.status(200).json(groups);
  });

  return router;
}
