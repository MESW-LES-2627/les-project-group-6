import { Router } from 'express';
import { currentUserId } from '../../../middleware/auth.js';
import type { ActivityService } from './activity-service.js';

// Mounted behind `authenticate` + `requireUser`: the viewer always comes from the token.
export function activityRoutes(activity: ActivityService): Router {
  const router = Router();

  router.get('/me/activity', async (req, res) => {
    const page = await activity.friendsFeed(currentUserId(res), {
      cursor: req.query.cursor,
      limit: req.query.limit,
    });
    res.status(200).json(page);
  });

  return router;
}
