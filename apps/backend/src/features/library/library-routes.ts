import { Router } from 'express';
import { currentUser } from '../../middleware/auth.js';
import { READING_STATUS_TYPES, type ReadingStatusType } from '../reading-status/reading-state.js';
import type { LibraryQuery } from './library-query.js';

const isReadingStatusType = (value: unknown): value is ReadingStatusType =>
  (READING_STATUS_TYPES as readonly unknown[]).includes(value);

export function libraryRoutes(libraryQuery: LibraryQuery): Router {
  const router = Router();

  router.get('/me/library', async (req, res) => {
    const status = isReadingStatusType(req.query.status) ? req.query.status : undefined;
    // F-LIB-01: matched like book search (F-EXP-01); the query trims and caps it.
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const library = await libraryQuery.forUser(currentUser(res).id, { status, q });
    res.status(200).json(library);
  });

  return router;
}
