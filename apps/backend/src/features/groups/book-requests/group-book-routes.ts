import { Router } from 'express';
import { currentUserId } from '../../../middleware/auth.js';
import type { GroupBookRequest } from './group-book.js';
import type { GroupBookService } from './group-book-service.js';

const toDto = (request: GroupBookRequest) => ({
  bookId: request.bookId.value,
  status: request.status,
});

// The acting reader is always the signed-in user (from the token).
export function groupBookRoutes(requests: GroupBookService): Router {
  const router = Router();

  // The member's reader-added books they may still ask the group for.
  router.get('/groups/:id/book-requests/options', async (req, res) => {
    res.status(200).json(await requests.requestable(req.params.id, currentUserId(res)));
  });

  // The member's own requests in the group and where each one stands.
  router.get('/groups/:id/book-requests/mine', async (req, res) => {
    res.status(200).json(await requests.mine(req.params.id, currentUserId(res)));
  });

  router.post('/groups/:id/book-requests', async (req, res) => {
    const request = await requests.ask(req.params.id, currentUserId(res), req.body?.bookId);
    res.status(201).json(toDto(request));
  });

  // The admin's list of requests to answer.
  router.get('/groups/:id/book-requests', async (req, res) => {
    res.status(200).json(await requests.pending(req.params.id, currentUserId(res)));
  });

  router.post('/groups/:id/book-requests/:bookId/approve', async (req, res) => {
    const request = await requests.answer(
      req.params.id,
      currentUserId(res),
      req.params.bookId,
      true,
    );
    res.status(200).json(toDto(request));
  });

  router.post('/groups/:id/book-requests/:bookId/reject', async (req, res) => {
    const request = await requests.answer(
      req.params.id,
      currentUserId(res),
      req.params.bookId,
      false,
    );
    res.status(200).json(toDto(request));
  });

  return router;
}
