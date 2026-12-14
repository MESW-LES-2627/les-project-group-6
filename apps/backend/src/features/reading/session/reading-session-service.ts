import type { Clock } from '../../../utils/clock.js';
import { BusinessRuleViolationError, NotFoundError } from '../../../utils/errors.js';
import { BookId } from '../../book/book.js';
import type { IBookRepository } from '../../book/book-repository.js';
import type { PageProgress } from '../status/reading-state.js';
import type { ReadingStatusService } from '../status/reading-status-service.js';
import { UserId } from '../../user/user.js';
import type { StreakService } from '../../statistics/streak-service.js';
import { ReadingSession, ReadingSessionId } from './reading-session.js';
import type { IReadingSessionRepository, ReadingStats } from './reading-session-repository.js';

export class AnotherSessionActiveError extends BusinessRuleViolationError {
  constructor() {
    super('Only one reading session can run at a time; finish the active one first');
  }
}

export interface StartReadingSessionCommand {
  userId: unknown;
  bookId: unknown;
}

export interface CancelReadingSessionCommand {
  id: unknown;
  userId: unknown;
}

export interface FinishReadingSessionCommand {
  id: unknown;
  userId: unknown;
  /** The page the reader stopped on; missing or null counts 0 pages. */
  endPage?: unknown;
}

/** Domain event: a reader stopped a session and its minutes were saved. */
export interface SessionCompleted {
  sessionId: string;
  userId: string;
  bookId: string;
  startedAt: Date;
  endedAt: Date;
  countedMinutes: number;
}

// Observer: features that react to a finished session (badges, feed) subscribe here
// instead of being called by this service.
export interface SessionCompletedListener {
  sessionCompleted(event: SessionCompleted): Promise<void>;
}

// Application service: one method per use case on the reader's timed sessions.
export class ReadingSessionService {
  constructor(
    private readonly sessions: IReadingSessionRepository,
    private readonly books: IBookRepository,
    private readonly now: Clock = () => new Date(),
    private readonly readingStatuses?: ReadingStatusService,
    private readonly streakService?: StreakService,
    private readonly listeners: SessionCompletedListener[] = [],
  ) {}

  /**
   * Starts the timer on a book. Starting again on the same book resumes the
   * running session, so a reload does not reset the clock.
   */
  async start(command: StartReadingSessionCommand): Promise<ReadingSession> {
    const userId = UserId.of(command.userId);
    const bookId = BookId.of(command.bookId);

    // #178: another reader's private book cannot be read by its id.
    const book = await this.books.findVisibleTo(bookId, userId);
    if (!book) throw new NotFoundError('Book');

    // Check-then-insert must not interleave for one reader (double click, two tabs).
    const session = await this.sessions.withReaderLock(userId, async (sessions) => {
      const active = await sessions.findActiveByUser(userId);
      if (active) {
        if (active.bookId.equals(bookId)) return active;
        throw new AnotherSessionActiveError();
      }

      const startPage = (await this.readingStatuses?.sessionStartPage(userId, bookId)) ?? 0;
      const session = ReadingSession.start(userId, bookId, this.now(), startPage);
      await sessions.save(session);
      return session;
    });

    await this.readingStatuses?.ensureInProgress(userId, bookId);
    return session;
  }

  /**
   * Stops the timer and records the minutes measured by the server and, when the
   * reader gives the page they stopped on, the pages read (F-GRP-04). The page is
   * checked against the book, and the reader's library moves to it.
   */
  async finish(command: FinishReadingSessionCommand): Promise<ReadingSession> {
    const session = await this.sessions.findById(ReadingSessionId.of(command.id));
    if (!session) throw new NotFoundError('Reading session');

    const reader = UserId.of(command.userId);
    // 403/409 before 400: whether the reader may stop it is checked before the page.
    session.requireCanFinish(reader);
    const endPage = await this.endPageOf(session, command.endPage);
    session.finish(reader, this.now(), endPage);
    await this.sessions.save(session);

    // The session is saved: what follows must not turn a committed finish into an
    // error, or a retry would get 409. Each step is best-effort and logged.
    if (endPage) {
      await this.bestEffort('library page', () =>
        this.readingStatuses?.recordPageReached(session.userId, session.bookId, endPage),
      );
    }
    // F-READ-04: the day counts once the reader's sessions that day add up to 5+ minutes.
    if (session.countedMinutes > 0) {
      await this.bestEffort('streak', () =>
        this.streakService?.recordSession(
          session.userId,
          session.endedAt ?? this.now(),
          session.countedMinutes,
        ),
      );
    }
    // Published once, after the session is saved.
    const event: SessionCompleted = {
      sessionId: session.id.value,
      userId: session.userId.value,
      bookId: session.bookId.value,
      startedAt: session.startedAt,
      endedAt: session.endedAt ?? this.now(),
      countedMinutes: session.countedMinutes,
    };
    for (const listener of this.listeners) {
      await this.bestEffort('SessionCompleted listener', () => listener.sessionCompleted(event));
    }
    return session;
  }

  /** Discards a running session started by mistake, so it never counts. */
  async cancel(command: CancelReadingSessionCommand): Promise<void> {
    const session = await this.sessions.findById(ReadingSessionId.of(command.id));
    if (!session) throw new NotFoundError('Reading session');

    session.cancel(UserId.of(command.userId));
    await this.sessions.delete(session.id);
  }

  active(userId: unknown): Promise<ReadingSession | null> {
    return this.sessions.findActiveByUser(UserId.of(userId));
  }

  stats(userId: unknown): Promise<ReadingStats> {
    return this.sessions.statsForUser(UserId.of(userId));
  }

  elapsedSeconds(session: ReadingSession): number {
    return session.elapsedSecondsAt(this.now());
  }

  /** The end page as progress in the session's book: a whole number within its page count. */
  private async endPageOf(
    session: ReadingSession,
    raw: unknown,
  ): Promise<PageProgress | undefined> {
    if (raw === undefined || raw === null) return undefined;
    const book = await this.books.findById(session.bookId);
    if (!book) throw new NotFoundError('Book');
    return book.progressAt(raw, 'endPage');
  }

  private async bestEffort(step: string, work: () => Promise<unknown> | undefined): Promise<void> {
    try {
      await work();
    } catch (error) {
      console.error(`Reading session finished, but the ${step} step failed:`, error);
    }
  }
}
