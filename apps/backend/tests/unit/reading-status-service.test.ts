// @req F-LIB-01 F-READ-02 F-READ-04 F-BOOK-02
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ReadingStatusService } from '../../src/features/reading/status/reading-status-service.js';
import { Book, BookId } from '../../src/features/book/book.js';
import {
  InvalidPageProgressError,
  InvalidReadingTransitionError,
} from '../../src/features/reading/status/reading-state.js';
import {
  ProgressNotAllowedError,
  ReadingStatus,
} from '../../src/features/reading/status/reading-status.js';
import { UserId } from '../../src/features/user/user.js';
import { StreakService } from '../../src/features/statistics/streak-service.js';
import { NotFoundError } from '../../src/utils/errors.js';
import {
  InMemoryBookRepository,
  InMemoryReadingStatusRepository,
} from '../helpers/in-memory-repositories.js';

const USER_ID = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const OTHER_USER_ID = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12';

describe('ReadingStatusService', () => {
  let books: InMemoryBookRepository;
  let statuses: InMemoryReadingStatusRepository;
  let service: ReadingStatusService;
  let book: Book;

  beforeEach(async () => {
    books = new InMemoryBookRepository();
    statuses = new InMemoryReadingStatusRepository();
    books.shelvedBy = statuses;
    service = new ReadingStatusService(statuses, books);
    book = Book.create({ title: 'Dune', pageCount: 688 });
    await books.save(book);
  });

  describe('as a SessionCompleted listener', () => {
    const finishedSession = (endPage: number | null) => ({
      sessionId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380c01',
      userId: USER_ID,
      bookId: book.id.value,
      startedAt: new Date('2026-11-04T10:00:00Z'),
      endedAt: new Date('2026-11-04T10:30:00Z'),
      countedMinutes: 30,
      endPage,
    });
    const page = async () =>
      (await statuses.findByUserAndBook(UserId.of(USER_ID), book.id))?.progress.page;

    test('moves the library entry to the page the session ended on', async () => {
      await service.set({
        userId: USER_ID,
        bookId: book.id.value,
        status: 'in-progress',
        currentPage: 40,
      });

      await service.sessionCompleted(finishedSession(70));

      assert.strictEqual(await page(), 70);
    });

    test('leaves the entry alone when the reader gave no end page', async () => {
      await service.set({
        userId: USER_ID,
        bookId: book.id.value,
        status: 'in-progress',
        currentPage: 40,
      });

      await service.sessionCompleted(finishedSession(null));

      assert.strictEqual(await page(), 40);
    });
  });

  test('set creates the entry once and then updates it', async () => {
    const first = await service.set({
      userId: USER_ID,
      bookId: book.id.value,
      status: 'in-progress',
      currentPage: 10,
    });
    const second = await service.set({
      userId: USER_ID,
      bookId: book.id.value,
      status: 'in-progress',
      currentPage: 20,
    });
    assert.ok(first.id.equals(second.id));
    assert.strictEqual(second.progress.page, 20);
  });

  test('set ignores the page when the target status does not track progress', async () => {
    const entry = await service.set({
      userId: USER_ID,
      bookId: book.id.value,
      status: 'finished',
      currentPage: 10,
    });
    assert.strictEqual(entry.progress.page, 688);
  });

  test('set fails for an unknown book', async () => {
    await assert.rejects(
      service.set({
        userId: USER_ID,
        bookId: '00000000-0000-0000-0000-000000000000',
        status: 'in-progress',
      }),
      NotFoundError,
    );
  });

  test('update records progress bounded by the page count', async () => {
    const entry = await service.set({
      userId: USER_ID,
      bookId: book.id.value,
      status: 'in-progress',
    });
    const updated = await service.update({ id: entry.id.value, userId: USER_ID, currentPage: 300 });
    assert.strictEqual(updated.progress.page, 300);

    await assert.rejects(
      service.update({ id: entry.id.value, userId: USER_ID, currentPage: 689 }),
      InvalidPageProgressError,
    );
  });

  test('update enforces the reading lifecycle', async () => {
    const entry = await service.set({
      userId: USER_ID,
      bookId: book.id.value,
      status: 'not-started',
    });
    await assert.rejects(
      service.update({ id: entry.id.value, userId: USER_ID, status: 'did-not-finish' }),
      InvalidReadingTransitionError,
    );
    await assert.rejects(
      service.update({ userId: USER_ID, bookId: book.id.value, currentPage: 5 }),
      ProgressNotAllowedError,
    );
  });

  test('update fails when the entry does not exist', async () => {
    await assert.rejects(
      service.update({
        id: '00000000-0000-0000-0000-000000000000',
        userId: USER_ID,
        status: 'finished',
      }),
      NotFoundError,
    );
  });

  describe('dates handling in set and update', () => {
    test('set with startedOn and finishedOn saves dates on the entry', async () => {
      const entry = await service.set({
        userId: USER_ID,
        bookId: book.id.value,
        status: 'finished',
        startedOn: '2026-10-01',
        finishedOn: '2026-10-15',
      });
      assert.strictEqual(entry.startedOn, '2026-10-01');
      assert.strictEqual(entry.finishedOn, '2026-10-15');
    });

    test('update can set or override dates', async () => {
      const entry = await service.set({
        userId: USER_ID,
        bookId: book.id.value,
        status: 'in-progress',
      });
      const updated = await service.update({
        id: entry.id.value,
        userId: USER_ID,
        startedOn: '2026-09-01',
        finishedOn: '2026-09-20',
      });
      assert.strictEqual(updated.startedOn, '2026-09-01');
      assert.strictEqual(updated.finishedOn, '2026-09-20');
    });
  });

  describe('remove and removeById', () => {
    test('remove deletes entry by userId and bookId', async () => {
      await service.set({ userId: USER_ID, bookId: book.id.value, status: 'in-progress' });
      await service.remove(USER_ID, book.id.value);

      const found = await statuses.findByUserAndBook(UserId.of(USER_ID), book.id);
      assert.strictEqual(found, null);
      await assert.rejects(service.remove(USER_ID, book.id.value), NotFoundError);
    });

    test('removeById deletes entry by id', async () => {
      const entry = await service.set({
        userId: USER_ID,
        bookId: book.id.value,
        status: 'in-progress',
      });
      await service.removeById(USER_ID, entry.id.value);
      await assert.rejects(service.removeById(USER_ID, entry.id.value), NotFoundError);
    });

    test("removeById reports another reader's entry as not found and keeps it", async () => {
      const entry = await service.set({
        userId: USER_ID,
        bookId: book.id.value,
        status: 'in-progress',
      });
      await assert.rejects(service.removeById(OTHER_USER_ID, entry.id.value), NotFoundError);
      assert.ok(await statuses.findById(entry.id));
    });

    test('removing a reader-added book deletes it once no reader has it (#178)', async () => {
      const notebook = Book.create({ title: 'The Lost Notebook', isCommunityAdded: true });
      await books.save(notebook);
      // Its creator has it, as POST /book shelves it (BookService.addMissingBook).
      await statuses.save(ReadingStatus.create(UserId.of(USER_ID), notebook.id));
      // Another reader with it too, as a member of a group it is approved for would be.
      const other = ReadingStatus.create(UserId.of(OTHER_USER_ID), notebook.id);
      await statuses.save(other);

      await service.remove(USER_ID, notebook.id.value);
      assert.ok(await books.findById(notebook.id), 'kept while another reader has it');

      await service.removeById(OTHER_USER_ID, other.id.value);
      assert.strictEqual(await books.findById(notebook.id), null);
    });

    test("cannot shelve another reader's private book by its id", async () => {
      const notebook = Book.create({ title: 'The Lost Notebook', isCommunityAdded: true });
      await books.save(notebook);
      // Its creator has it, as POST /book shelves it (BookService.addMissingBook).
      await statuses.save(ReadingStatus.create(UserId.of(USER_ID), notebook.id));

      await assert.rejects(
        service.set({ userId: OTHER_USER_ID, bookId: notebook.id.value, status: 'not-started' }),
        NotFoundError,
      );
    });

    test('removing a catalogue book keeps it', async () => {
      await service.set({ userId: USER_ID, bookId: book.id.value, status: 'in-progress' });
      await service.remove(USER_ID, book.id.value);
      assert.ok(await books.findById(book.id));
    });
  });

  describe('ensureInProgress', () => {
    test('adds missing book as in-progress', async () => {
      const result = await service.ensureInProgress(UserId.of(USER_ID), book.id);
      assert.strictEqual(result.status, 'in-progress');
      assert.ok(result.startedOn);
    });

    test('advances not-started to in-progress', async () => {
      await service.set({ userId: USER_ID, bookId: book.id.value, status: 'not-started' });
      const result = await service.ensureInProgress(UserId.of(USER_ID), book.id);
      assert.strictEqual(result.status, 'in-progress');
    });

    test('leaves already finished book unchanged', async () => {
      await service.set({ userId: USER_ID, bookId: book.id.value, status: 'finished' });
      const result = await service.ensureInProgress(UserId.of(USER_ID), book.id);
      assert.strictEqual(result.status, 'finished');
    });

    test('throws NotFoundError for unknown book', async () => {
      await assert.rejects(
        service.ensureInProgress(UserId.of(USER_ID), BookId.generate()),
        NotFoundError,
      );
    });
  });

  test("update reports another reader's entry as not found and leaves it unchanged", async () => {
    const entry = await service.set({
      userId: USER_ID,
      bookId: book.id.value,
      status: 'in-progress',
    });

    await assert.rejects(
      service.update({ id: entry.id.value, userId: OTHER_USER_ID, status: 'finished' }),
      NotFoundError,
    );
    assert.strictEqual((await statuses.findById(entry.id))?.status, 'in-progress');
  });

  describe('streak triggering on reading progress (F-READ-04)', () => {
    let recordedUsers: string[];
    let serviceWithStreak: ReadingStatusService;

    beforeEach(() => {
      recordedUsers = [];
      // The real listener method, with the write to the streak replaced.
      const streakService = Object.assign(Object.create(StreakService.prototype), {
        recordReadToday: async (userId: UserId) => {
          recordedUsers.push(userId.value);
        },
      }) as StreakService;
      serviceWithStreak = new ReadingStatusService(statuses, books, [streakService]);
    });

    const startReading = async (currentPage: number) => {
      const entry = await serviceWithStreak.set({
        userId: USER_ID,
        bookId: book.id.value,
        status: 'in-progress',
        currentPage,
      });
      recordedUsers = [];
      return entry;
    };

    test('starting a book, even at a later page, does not count', async () => {
      await serviceWithStreak.set({
        userId: USER_ID,
        bookId: book.id.value,
        status: 'in-progress',
        currentPage: 25,
      });
      assert.deepStrictEqual(recordedUsers, []);
    });

    test('marking a book finished that was never being read does not count', async () => {
      await serviceWithStreak.set({ userId: USER_ID, bookId: book.id.value, status: 'finished' });
      assert.deepStrictEqual(recordedUsers, []);
    });

    test('update counts when the page moves forward by 5 or more', async () => {
      const entry = await startReading(10);
      await serviceWithStreak.update({ id: entry.id.value, userId: USER_ID, currentPage: 15 });
      assert.deepStrictEqual(recordedUsers, [USER_ID]);
    });

    test('set counts when the page moves forward by 5 or more', async () => {
      await startReading(10);
      await serviceWithStreak.set({
        userId: USER_ID,
        bookId: book.id.value,
        status: 'in-progress',
        currentPage: 40,
      });
      assert.deepStrictEqual(recordedUsers, [USER_ID]);
    });

    test('moving forward by less than 5 pages, or backwards, does not count', async () => {
      const entry = await startReading(50);
      await serviceWithStreak.update({ id: entry.id.value, userId: USER_ID, currentPage: 54 });
      await serviceWithStreak.update({ id: entry.id.value, userId: USER_ID, currentPage: 30 });
      assert.deepStrictEqual(recordedUsers, []);
    });

    test('finishing a book that was being read counts', async () => {
      const entry = await startReading(600);
      await serviceWithStreak.update({ id: entry.id.value, userId: USER_ID, status: 'finished' });
      assert.deepStrictEqual(recordedUsers, [USER_ID]);
    });

    test('abandoning a book does not count', async () => {
      const entry = await startReading(100);
      await serviceWithStreak.update({
        id: entry.id.value,
        userId: USER_ID,
        status: 'did-not-finish',
      });
      assert.deepStrictEqual(recordedUsers, []);
    });

    test('changing only the dates does not count', async () => {
      const entry = await startReading(10);
      await serviceWithStreak.update({
        id: entry.id.value,
        userId: USER_ID,
        startedOn: '2026-11-01',
      });
      assert.deepStrictEqual(recordedUsers, []);
    });
  });
});
