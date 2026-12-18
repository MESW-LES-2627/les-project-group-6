import { Router } from 'express';
import { currentUser } from '../../middleware/auth.js';
import type { BadgeQuery } from './badge-query.js';
import type { StreakService } from './streak-service.js';

export function badgeRoutes(badges: BadgeQuery, streaks?: StreakService): Router {
  const router = Router();

  router.get('/me/badges', async (_req, res) => {
    const user = currentUser(res);
    const streak = await streaks?.statusFor(user);
    res.status(200).json(await badges.catalogueFor(user.id, streak?.currentStreak ?? 0));
  });

  return router;
}
