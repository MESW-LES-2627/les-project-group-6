import { Router } from 'express';
import { currentUserId } from '../../middleware/auth.js';
import type { BookService } from './book-service.js';
import { toBookDto } from './book-dto.js';

// Controllers only translate HTTP to service calls; domain errors propagate to
// the error handler.
export function bookRoutes(books: BookService): Router {
  const router = Router();

  // F-BOOK-02, #178: the book is private to the reader and lands in their library.
  router.post('/book', async (req, res) => {
    const {
      title,
      description,
      isbn13,
      pageCount,
      coverUrl: linkedCover,
      coverPath,
    } = req.body ?? {};
    const { publishedYear, authors } = req.body ?? {};
    const userId = currentUserId(res);
    // #217: an uploaded cover wins over a cover link.
    const coverUrl =
      coverPath !== undefined && coverPath !== null
        ? await books.uploadedCoverUrl(userId, coverPath)
        : linkedCover;
    const book = await books.addMissingBook(
      userId,
      {
        title,
        description,
        isbn13,
        pageCount: pageCount !== undefined && pageCount !== null ? Number(pageCount) : null,
        coverUrl,
        // Optional; the Book checks it is a whole number from 1000 to this year (#197).
        publishedYear: publishedYear ?? null,
      },
      toAuthorNames(authors),
    );
    res.status(201).json(toBookDto(book));
  });

  // #217: step 1 of adding a cover; the browser uploads the file straight to storage.
  router.post('/book/cover-uploads', async (req, res) => {
    const { contentType, size } = req.body ?? {};
    res.status(201).json(await books.coverUploadTicket(currentUserId(res), contentType, size));
  });

  // F-EXP-01: ?q= is a title, author or ISBN; results come best match first.
  router.get('/book', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const found = await books.search(query);
    res.status(200).json(found.map(toBookDto));
  });

  router.get('/book/:id', async (req, res) => {
    const book = await books.get(req.params.id, currentUserId(res));
    res.status(200).json(toBookDto(book));
  });

  // There is no DELETE /book/:id: other readers' statuses, reviews and sessions
  // cascade from the book, and no reader owns the shared catalogue. A reader-added book
  // is deleted when its last reader removes it from their library (#178).

  return router;
}

// `authors` may be one name or a list; anything else is ignored.
function toAuthorNames(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [raw];
  return list.filter((n): n is string => typeof n === 'string');
}
