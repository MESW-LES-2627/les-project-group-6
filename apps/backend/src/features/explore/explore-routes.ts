import { Router } from 'express';
import { currentUser } from '../../middleware/auth.js';
import { toBookDto } from '../book/book-dto.js';
import type { ExploreService } from './explore-service.js';
import type { RecommendationService } from './recommendation/recommendation-service.js';

// F-EXP-04: the Explore lists (most read this week, trending this month). No activity is an
// empty list, not an error.
export function exploreRoutes(
  explore: ExploreService,
  recommendations?: RecommendationService,
): Router {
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

  // F-EXP-06: the reader's For you row, apart from the shared overview so it loads on its own.
  if (recommendations) {
    router.get('/explore/for-you', async (_req, res) => {
      const { source, items } = await recommendations.forYou(currentUser(res).id.value);
      res.status(200).json({
        source,
        items: items.map((item) => ({
          book: toBookDto(item.book),
          score: Math.round(item.score * 1000) / 1000,
          reasons: item.reasons,
        })),
      });
    });
  }

  return router;
}
