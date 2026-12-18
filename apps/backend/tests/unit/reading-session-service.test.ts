// @req F-READ-01 F-READ-02 F-READ-04 F-GRP-04
import { test, describe, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Book, type BookId } from '../../src/features/book/book.js';
import { ReadingStatus } from '../../src/features/reading/status/reading-status.js';
import { ReadingStatusService } from '../../src/features/reading/status/reading-status-service.js';
import { UserId } from '../../src/features/user/user.js';
import { StreakService } from '../../src/features/statistics/streak-service.js';
import {
  AnotherSessionActiveError,
  ReadingSessionService,
  type SessionCompleted,
} from '../../src/features/reading/session/reading-session-service.js';
import {
  NotSessionOwnerError,
  SessionAlreadyFinishedError,
} from '../../src/features/reading/session/reading-session.js';
import { InvalidValueError, NotFoundError } from '../../src/utils/errors.js';
import {
  InMemoryBookRepository,
  InMemoryReadingSessionRepository,
  InMemoryReadingStatusRepository,
} from '../helpers/in-memory-repositories.js';

const USER_ID = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const OTHER_USER_ID = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12';
const unavailableSpeed = {
  pagesPerMinute: null,
  displayPagesPerMinute: null,
  eligibleSessions: 0,
  additionalSessionsRequired: 5,
};

describe('ReadingSessionService', () => {
  let books: InMemoryBookRepository;
  let service: ReadingSessionService;
  let book: Book;
  let now: Date;

  const advance = (seconds: number) => {
    now = new Date(now.getTime() + seconds * 1000);
  };

  beforeEach(async () => {
    books = new InMemoryBookRepository();
    now = new Date('2026-10-31T10:00:00Z');
    service = new ReadingSessionService(new InMemoryReadingSessionRepository(), books, () => now);
    book = Book.create({ title: 'Dune', pageCount: 688 });
    await books.save(book);
  });

  test('start then finish adds the server-measured minutes to the stats', async () => {
    const session = await service.start({ userId: USER_ID, bookId: book.id.value });
    advance(30 * 60);
    const finished = await service.finish({ id: session.id.value, userId: USER_ID });

    assert.strictEqual(finished.countedMinutes, 30);
    assert.deepStrictEqual(await service.stats(USER_ID), {
      totalMinutes: 30,
      sessionsCount: 1,
      readingSpeed: unavailableSpeed,
    });
  });

  test('starting again on the same book resumes the running session', async () => {
    const first = await service.start({ userId: USER_ID, bookId: book.id.value });
    advance(120);
    const again = await service.start({ userId: USER_ID, bookId: book.id.value });

    assert.ok(again.id.equals(first.id));
    assert.strictEqual(service.elapsedSeconds(again), 120);
  });

  test('only one session can run at a time', async () => {
    const other = Book.create({ title: 'Emma' });
    await books.save(other);
    await service.start({ userId: USER_ID, bookId: book.id.value });

    await assert.rejects(
      service.start({ userId: USER_ID, bookId: other.id.value }),
      AnotherSessionActiveError,
    );
  });

  test('starting on an unknown book fails', async () => {
    await assert.rejects(
      service.start({ userId: USER_ID, bookId: 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a99' }),
      NotFoundError,
    );
  });

  test('starting a session calls ensureInProgress when hook is provided', async () => {
    let ensuredUserId: string | null = null;
    let ensuredBookId: string | null = null;

    const hookService = new ReadingSessionService(
      new InMemoryReadingSessionRepository(),
      books,
      () => now,
      {
        sessionStartPage: async () => 0,
        ensureInProgress: async (userId: UserId, bookId: BookId) => {
          ensuredUserId = userId.value;
          ensuredBookId = bookId.value;
          return ReadingStatus.create(userId, bookId);
        },
      } as unknown as ReadingStatusService,
    );

    await hookService.start({ userId: USER_ID, bookId: book.id.value });
    assert.strictEqual(ensuredUserId, USER_ID);
    assert.strictEqual(ensuredBookId, book.id.value);
  });

  test('active sessions are not counted in the stats', async () => {
    await service.start({ userId: USER_ID, bookId: book.id.value });
    advance(600);
    assert.deepStrictEqual(await service.stats(USER_ID), {
      totalMinutes: 0,
      sessionsCount: 0,
      readingSpeed: unavailableSpeed,
    });
  });

  describe('page reload', () => {
    test('starting again keeps the same session and its original start time', async () => {
      const first = await service.start({ userId: USER_ID, bookId: book.id.value });
      advance(5 * 60);
      const reloaded = await service.start({ userId: USER_ID, bookId: book.id.value });

      assert.ok(reloaded.id.equals(first.id));
      assert.strictEqual(reloaded.startedAt.getTime(), first.startedAt.getTime());
      assert.strictEqual(service.elapsedSeconds(reloaded), 5 * 60);
    });

    test('the active session is found again after a reload', async () => {
      const first = await service.start({ userId: USER_ID, bookId: book.id.value });
      advance(90);
      const active = await service.active(USER_ID);

      assert.ok(active?.id.equals(first.id));
      assert.strictEqual(service.elapsedSeconds(active!), 90);
    });

    test('reloading many times still counts the whole session once', async () => {
      const first = await service.start({ userId: USER_ID, bookId: book.id.value });
      for (let i = 0; i < 3; i += 1) {
        advance(10 * 60);
        await service.start({ userId: USER_ID, bookId: book.id.value });
      }
      await service.finish({ id: first.id.value, userId: USER_ID });

      assert.deepStrictEqual(await service.stats(USER_ID), {
        totalMinutes: 30,
        sessionsCount: 1,
        readingSpeed: unavailableSpeed,
      });
    });
  });

  describe('cancel', () => {
    test('a cancelled session is discarded and counts nothing', async () => {
      const session = await service.start({ userId: USER_ID, bookId: book.id.value });
      advance(20 * 60);
      await service.cancel({ id: session.id.value, userId: USER_ID });

      assert.strictEqual(await service.active(USER_ID), null);
      assert.deepStrictEqual(await service.stats(USER_ID), {
        totalMinutes: 0,
        sessionsCount: 0,
        readingSpeed: unavailableSpeed,
      });
    });

    test('after cancelling, a new session can start on another book', async () => {
      const other = Book.create({ title: 'Emma' });
      await books.save(other);
      const mistaken = await service.start({ userId: USER_ID, bookId: book.id.value });
      await service.cancel({ id: mistaken.id.value, userId: USER_ID });

      const next = await service.start({ userId: USER_ID, bookId: other.id.value });
      assert.ok(!next.id.equals(mistaken.id));
    });

    test('a finished session cannot be cancelled', async () => {
      const session = await service.start({ userId: USER_ID, bookId: book.id.value });
      advance(60);
      await service.finish({ id: session.id.value, userId: USER_ID });

      await assert.rejects(
        service.cancel({ id: session.id.value, userId: USER_ID }),
        SessionAlreadyFinishedError,
      );
    });

    test('only the owner can cancel', async () => {
      const session = await service.start({ userId: USER_ID, bookId: book.id.value });
      await assert.rejects(
        service.cancel({ id: session.id.value, userId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12' }),
        NotSessionOwnerError,
      );
    });

    test('cancelling an unknown session fails', async () => {
      await assert.rejects(
        service.cancel({ id: 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a99', userId: USER_ID }),
        NotFoundError,
      );
    });
  });

  describe('streak triggering on session finish (F-READ-04)', () => {
    let recorded: { userId: string; at: Date; minutes: number }[];
    let serviceWithStreak: ReadingSessionService;

    beforeEach(() => {
      recorded = [];
      // The real listener method, with the write to the streak replaced.
      const streakService = Object.assign(Object.create(StreakService.prototype), {
        recordSession: async (userId: string, at: Date, minutes: number) => {
          recorded.push({ userId, at, minutes });
        },
      }) as StreakService;
      serviceWithStreak = new ReadingSessionService(
        new InMemoryReadingSessionRepository(),
        books,
        () => now,
        undefined,
        [streakService],
      );
    });

    const readFor = async (minutes: number) => {
      const session = await serviceWithStreak.start({ userId: USER_ID, bookId: book.id.value });
      advance(minutes * 60);
      return session;
    };

    test('a finished session goes to the streak with its end and minutes', async () => {
      const session = await readFor(4);
      await serviceWithStreak.finish({ id: session.id.value, userId: USER_ID });
      // The streak adds it to the day's other sessions (5+ minutes in total count the day).
      assert.deepStrictEqual(recorded, [{ userId: USER_ID, at: now, minutes: 4 }]);
    });

    test('a session that counted 0 minutes is not sent to the streak', async () => {
      const session = await readFor(0);
      advance(59);
      await serviceWithStreak.finish({ id: session.id.value, userId: USER_ID });
      assert.deepStrictEqual(recorded, []);
    });

    test('a cancelled session does not count', async () => {
      const session = await readFor(15);
      await serviceWithStreak.cancel({ id: session.id.value, userId: USER_ID });
      assert.deepStrictEqual(recorded, []);
    });
  });

  describe('SessionCompleted event', () => {
    let events: SessionCompleted[];
    let observed: ReadingSessionService;

    beforeEach(() => {
      events = [];
      observed = new ReadingSessionService(
        new InMemoryReadingSessionRepository(),
        books,
        () => now,
        undefined,
        [{ sessionCompleted: async (event) => void events.push(event) }],
      );
    });

    test('is published once with the saved session when it finishes', async () => {
      const session = await observed.start({ userId: USER_ID, bookId: book.id.value });
      const startedAt = now;
      advance(25 * 60);
      await observed.finish({ id: session.id.value, userId: USER_ID });
      await assert.rejects(
        observed.finish({ id: session.id.value, userId: USER_ID }),
        SessionAlreadyFinishedError,
      );

      assert.deepStrictEqual(events, [
        {
          sessionId: session.id.value,
          userId: USER_ID,
          bookId: book.id.value,
          startedAt,
          endedAt: now,
          countedMinutes: 25,
          endPage: null,
        },
      ]);
    });

    test('is not published when a session is cancelled', async () => {
      const session = await observed.start({ userId: USER_ID, bookId: book.id.value });
      await observed.cancel({ id: session.id.value, userId: USER_ID });

      assert.deepStrictEqual(events, []);
    });
  });

  describe('pages read (F-GRP-04)', () => {
    let statuses: InMemoryReadingStatusRepository;
    let library: ReadingStatusService;
    let withLibrary: ReadingSessionService;

    beforeEach(() => {
      statuses = new InMemoryReadingStatusRepository();
      library = new ReadingStatusService(statuses, books);
      // The library listens for finished sessions to move to the end page (Observer).
      withLibrary = new ReadingSessionService(
        new InMemoryReadingSessionRepository(),
        books,
        () => now,
        library,
        [library],
      );
    });

    const onPage = (page: number) =>
      library.set({
        userId: USER_ID,
        bookId: book.id.value,
        status: 'in-progress',
        currentPage: page,
      });
    const libraryPage = async () =>
      (await statuses.findByUserAndBook(UserId.of(USER_ID), book.id))?.progress.page;

    test('the session starts on the page the reader is on in the library', async () => {
      await onPage(40);
      const session = await withLibrary.start({ userId: USER_ID, bookId: book.id.value });
      assert.strictEqual(session.startPage, 40);
    });

    test('a book new to the library starts on page 0', async () => {
      const session = await withLibrary.start({ userId: USER_ID, bookId: book.id.value });
      assert.strictEqual(session.startPage, 0);
    });

    test('finishing with an end page saves the pages and moves the library page', async () => {
      await onPage(40);
      const session = await withLibrary.start({ userId: USER_ID, bookId: book.id.value });
      advance(20 * 60);
      const finished = await withLibrary.finish({
        id: session.id.value,
        userId: USER_ID,
        endPage: 70,
      });

      assert.strictEqual(finished.pagesRead, 30);
      assert.strictEqual(await libraryPage(), 70);
    });

    test('finishing without an end page counts 0 pages and leaves the library alone', async () => {
      await onPage(40);
      const session = await withLibrary.start({ userId: USER_ID, bookId: book.id.value });
      const finished = await withLibrary.finish({
        id: session.id.value,
        userId: USER_ID,
        endPage: null,
      });

      assert.strictEqual(finished.pagesRead, 0);
      assert.strictEqual(await libraryPage(), 40);
    });

    test('an end page below the start, above the book or not a whole number is rejected', async () => {
      await onPage(40);
      const session = await withLibrary.start({ userId: USER_ID, bookId: book.id.value });

      for (const endPage of [39, 689, 12.5, 'x', -1]) {
        await assert.rejects(
          withLibrary.finish({ id: session.id.value, userId: USER_ID, endPage }),
          InvalidValueError,
          `end page ${String(endPage)}`,
        );
      }
      assert.ok(await withLibrary.active(USER_ID), 'the session keeps running');
      assert.strictEqual(await libraryPage(), 40);
    });

    test('a finished book keeps its page; the session still counts its pages', async () => {
      await onPage(40);
      const session = await withLibrary.start({ userId: USER_ID, bookId: book.id.value });
      await library.set({ userId: USER_ID, bookId: book.id.value, status: 'finished' });
      const finished = await withLibrary.finish({
        id: session.id.value,
        userId: USER_ID,
        endPage: 100,
      });

      assert.strictEqual(finished.pagesRead, 60);
      assert.strictEqual(
        (await statuses.findByUserAndBook(UserId.of(USER_ID), book.id))?.status,
        'finished',
      );
    });

    test('re-reading a finished book starts on page 0 and keeps the book finished', async () => {
      await library.set({ userId: USER_ID, bookId: book.id.value, status: 'finished' });
      const session = await withLibrary.start({ userId: USER_ID, bookId: book.id.value });
      assert.strictEqual(session.startPage, 0);

      const finished = await withLibrary.finish({
        id: session.id.value,
        userId: USER_ID,
        endPage: 45,
      });
      assert.strictEqual(finished.pagesRead, 45);
      const entry = await statuses.findByUserAndBook(UserId.of(USER_ID), book.id);
      assert.strictEqual(entry?.status, 'finished');
      assert.strictEqual(entry?.progress.page, 688);
    });

    test('the library page only moves forward', async () => {
      await onPage(40);
      const session = await withLibrary.start({ userId: USER_ID, bookId: book.id.value });
      await onPage(90); // read further on the book page while the session ran
      const finished = await withLibrary.finish({
        id: session.id.value,
        userId: USER_ID,
        endPage: 60,
      });

      assert.strictEqual(finished.pagesRead, 20);
      assert.strictEqual(await libraryPage(), 90);
    });

    test('owner and finished checks come before the end page check', async () => {
      await onPage(40);
      const session = await withLibrary.start({ userId: USER_ID, bookId: book.id.value });
      await assert.rejects(
        withLibrary.finish({ id: session.id.value, userId: OTHER_USER_ID, endPage: 1 }),
        NotSessionOwnerError,
      );
      await withLibrary.finish({ id: session.id.value, userId: USER_ID });
      await assert.rejects(
        withLibrary.finish({ id: session.id.value, userId: USER_ID, endPage: 'x' }),
        SessionAlreadyFinishedError,
      );
    });

    test('the end page error names endPage', async () => {
      await onPage(40);
      const session = await withLibrary.start({ userId: USER_ID, bookId: book.id.value });
      await assert.rejects(
        withLibrary.finish({ id: session.id.value, userId: USER_ID, endPage: 12.5 }),
        /endPage must be a non-negative integer/,
      );
      await assert.rejects(
        withLibrary.finish({ id: session.id.value, userId: USER_ID, endPage: 689 }),
        /endPage 689 exceeds the book's 688 pages/,
      );
    });
  });
});

describe('ReadingSessionService: steps after a finished session is saved', () => {
  test('a failing library update, streak or listener still returns the saved session', async () => {
    const books = new InMemoryBookRepository();
    const book = Book.create({ title: 'Dune', pageCount: 688 });
    await books.save(book);
    const sessions = new InMemoryReadingSessionRepository();
    let now = new Date('2026-10-31T10:00:00Z');
    const boom = async () => {
      throw new Error('database unavailable');
    };
    const service = new ReadingSessionService(
      sessions,
      books,
      () => now,
      {
        sessionStartPage: async () => 10,
        ensureInProgress: async () => undefined,
      } as unknown as ReadingStatusService,
      [
        { sessionCompleted: boom }, // the library page
        Object.assign(Object.create(StreakService.prototype), {
          recordSession: boom,
        }) as StreakService,
        { sessionCompleted: boom },
      ],
    );
    const errors = mock.method(console, 'error', () => {});
    try {
      const session = await service.start({ userId: USER_ID, bookId: book.id.value });
      now = new Date(now.getTime() + 30 * 60 * 1000);

      const finished = await service.finish({
        id: session.id.value,
        userId: USER_ID,
        endPage: 40,
      });

      assert.strictEqual(finished.isActive, false);
      assert.strictEqual(finished.pagesRead, 30);
      assert.strictEqual((await sessions.findById(session.id))?.isActive, false);
      assert.strictEqual(errors.mock.callCount(), 3);
    } finally {
      errors.mock.restore();
    }
  });
});
