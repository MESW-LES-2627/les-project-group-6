import { Router } from 'express';
import { currentUserId } from '../../../middleware/auth.js';
import { toFriendReadingNowDto, type FriendsReadingNowService } from './friends-reading-now.js';

// Mounted behind `authenticate` + `requireUser`: the reader comes from the token.
export function friendsReadingNowRoutes(service: FriendsReadingNowService): Router {
  const router = Router();

  router.get('/me/friends/reading-now', async (_req, res) => {
    const reading = await service.readingNowFor(currentUserId(res));
    res.status(200).json(reading.map(toFriendReadingNowDto));
  });

  return router;
}
