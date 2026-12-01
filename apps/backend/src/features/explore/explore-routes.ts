import { Router } from 'express';
import { toBookDto } from '../book/book-dto.js';
import type { ExploreService } from './explore-service.js';

// F-EXP-04: the Explore lists (most read this week, trending this month). No activity is an
// empty list, not an error.
export function exploreRoutes(explore: ExploreService): Router {
  const router = Router();

  router.get('/explore', async (_req, res) => {
    const { mostReadThisWeek, trending, suggestions } = await explore.overview();
    res.status(200).json({
      mostReadThisWeek: mostReadThisWeek.map((r) => ({
        book: toBookDto(r.book),
        minutes: r.score,
      })),
      trending: trending.map((r) => ({ book: toBookDto(r.book), readers: r.score })),
      suggestions: suggestions.map(toBookDto),
    });
  });

  return router;
}
