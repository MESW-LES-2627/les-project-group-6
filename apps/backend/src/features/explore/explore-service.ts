import type { Clock } from '../../utils/clock.js';
import { BookId, type Book } from '../book/book.js';
import type { IBookRepository } from '../book/book-repository.js';
import type { ReadingActivityQuery } from '../reading-session/reading-activity-query.js';
import type { ReadingProgressQuery } from '../reading-status/reading-progress-query.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
/** Trending counts the books added in the last 30 days (#197). */
export const TRENDING_WINDOW_MS = 30 * DAY_MS;
export const EXPLORE_LIST_SIZE = 10;

/** A book and its score in one list: minutes read, or readers who added it. */
export interface RankedBook {
  book: Book;
  score: number;
}

export interface ExploreOverview {
  mostReadThisWeek: RankedBook[];
  trending: RankedBook[];
  /** Random books to show while nothing is trending; empty once something is. */
  suggestions: Book[];
}

/**
 * Application service for the Explore page (F-EXP-04). It asks the published read
 * contracts for their rankings, instead of reading `reading_sessions` and
 * `reading_status`, so the counted-minutes rule stays in Reading Session.
 */
export class ExploreService {
  constructor(
    private readonly activity: ReadingActivityQuery,
    private readonly progress: ReadingProgressQuery,
    private readonly books: IBookRepository,
    private readonly now: Clock = () => new Date(),
  ) {}

  async overview(): Promise<ExploreOverview> {
    const to = this.now();
    const window = (ms: number) => ({
      from: new Date(to.getTime() - ms),
      to,
      limit: EXPLORE_LIST_SIZE,
    });
    const [read, added] = await Promise.all([
      this.activity.topBooks(window(WEEK_MS)),
      this.progress.mostAdded(window(TRENDING_WINDOW_MS)),
    ]);

    const ids = [...new Set([...read, ...added].map((row) => row.bookId))];
    const found = await this.books.findByIds(ids.map((id) => BookId.of(id)));
    const byId = new Map(found.map((book) => [book.id.value, book]));

    // A book deleted since it was read or added is dropped.
    const ranked = (rows: { bookId: string; score: number }[]): RankedBook[] =>
      rows.flatMap((row) => {
        const book = byId.get(row.bookId);
        return book ? [{ book, score: row.score }] : [];
      });
    const byTitle = (a: RankedBook, b: RankedBook) =>
      a.book.title.value.localeCompare(b.book.title.value);

    // Equal minutes read in title order.
    const mostReadThisWeek = ranked(read.map((r) => ({ bookId: r.bookId, score: r.minutes }))).sort(
      (a, b) => b.score - a.score || byTitle(a, b),
    );
    // Equal readers: the newest book first, books with no year after, then title. The query
    // returns every book tied at 10th place, so the cut to 10 happens after this sort.
    const trending = ranked(added.map((r) => ({ bookId: r.bookId, score: r.readers })))
      .sort((a, b) => b.score - a.score || byNewestYear(a.book, b.book) || byTitle(a, b))
      .slice(0, EXPLORE_LIST_SIZE);
    // With no activity the Trending tab would be empty, so it offers a few books to start with.
    const suggestions = trending.length === 0 ? await this.books.random(EXPLORE_LIST_SIZE) : [];

    return { mostReadThisWeek, trending, suggestions };
  }
}

/** Newest publication year first; a book with no year comes after every book with one. */
function byNewestYear(a: Book, b: Book): number {
  if (a.publishedYear === b.publishedYear) return 0;
  if (a.publishedYear === null) return 1;
  if (b.publishedYear === null) return -1;
  return b.publishedYear - a.publishedYear;
}
