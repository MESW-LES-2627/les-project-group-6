import { Router } from 'express';
import { currentUserId } from '../../../middleware/auth.js';
import type { ReadingGoalService } from './reading-goal-service.js';

// The signed-in reader's yearly goals (#263, F-READ-05). The reader always comes from
// the token; a goal id of another reader answers 404.
export function readingGoalRoutes(goals: ReadingGoalService): Router {
  const router = Router();

  router.get('/profile/goals', async (req, res) => {
    const year = typeof req.query.year === 'string' ? req.query.year : undefined;
    res.status(200).json(await goals.list(currentUserId(res), year));
  });

  router.post('/profile/goals', async (req, res) => {
    const { year, metric, target } = req.body ?? {};
    res.status(201).json(await goals.create(currentUserId(res), { year, metric, target }));
  });

  router.get('/profile/goals/:goalId', async (req, res) => {
    res.status(200).json(await goals.get(currentUserId(res), req.params.goalId));
  });

  router.put('/profile/goals/:goalId', async (req, res) => {
    const { year, metric, target } = req.body ?? {};
    res
      .status(200)
      .json(await goals.update(currentUserId(res), req.params.goalId, { year, metric, target }));
  });

  router.delete('/profile/goals/:goalId', async (req, res) => {
    await goals.remove(currentUserId(res), req.params.goalId);
    res.status(204).end();
  });

  return router;
}
