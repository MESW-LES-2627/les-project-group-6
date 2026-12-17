// @req F-LIB-01 F-READ-04
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ReadingStatusService } from '../../src/features/reading/status/reading-status-service.js';
import { Book } from '../../src/features/book/book.js';
import { ReadingStatus } from '../../src/features/reading/status/reading-status.js';
import { UserId } from '../../src/features/user/user.js';
import { StreakService } from '../../src/features/statistics/streak-service.js';
import { isoDay } from '../../src/utils/calendar.js';
import {
  InMemoryBookRepository,
  InMemoryReadingStatusRepository,
} from '../helpers/in-memory-repositories.js';

const USER_ID = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

describe('ReadingStatus.logProgress (#249)', () => {
  const dune = Book.create({ title: 'Dune', pageCount: 412 });

  const inProgress = (): ReadingStatus => {
    const entry = ReadingStatus.create(UserId.of(USER_ID), dune.id);
    entry.startReading('2026-12-01');
    return entry;
  };

  test('reaching the last page finishes the book and records today', () => {
    const entry = inProgress();
    entry.logProgress(dune.progressAt(412), dune.pageCount, '2026-12-11');
    assert.strictEqual(entry.status, 'finished');
    assert.strictEqual(entry.finishedOn, '2026-12-11');
    assert.strictEqual(entry.progress.page, 412);
  });

  test('a page below the end keeps the book in progress', () => {
    const entry = inProgress();
    entry.logProgress(dune.progressAt(411), dune.pageCount, '2026-12-11');
    assert.strictEqual(entry.status, 'in-progress');
    assert.strictEqual(entry.finishedOn, null);
  });

  test('a book without a page count never finishes on its own', () => {
    const noPages = Book.create({ title: 'Notes' });
    const entry = ReadingStatus.create(UserId.of(USER_ID), noPages.id);
    entry.startReading();
    entry.logProgress(noPages.progressAt(5000), noPages.pageCount);
    assert.strictEqual(entry.status, 'in-progress');
  });

  test('a did-not-finish book reaching the end becomes finished', () => {
    const entry = inProgress();
    entry.abandon();
    entry.logProgress(dune.progressAt(412), dune.pageCount, '2026-12-11');
    assert.strictEqual(entry.status, 'finished');
  });
});

describe('ReadingStatusService auto-finish (#249)', () => {
  let books: InMemoryBookRepository;
  let statuses: InMemoryReadingStatusRepository;
  let service: ReadingStatusService;
  let streakDays: string[];
  let book: Book;

  beforeEach(async () => {
    books = new InMemoryBookRepository();
    statuses = new InMemoryReadingStatusRepository();
    books.shelvedBy = statuses;
    streakDays = [];
    // The real listener method, with the write to the streak replaced.
    const streak = Object.assign(Object.create(StreakService.prototype), {
      recordReadToday: async (userId: UserId) => {
        streakDays.push(userId.value);
      },
    }) as StreakService;
    service = new ReadingStatusService(statuses, books, [streak]);
    book = Book.create({ title: 'Dune', pageCount: 412 });
    await books.save(book);
  });

  test('update to the last page finishes the book, sets today and counts for the streak', async () => {
    await service.set({
      userId: USER_ID,
      bookId: book.id.value,
      status: 'in-progress',
      currentPage: 400,
    });
    streakDays = [];
    const entry = await service.update({
      userId: USER_ID,
      bookId: book.id.value,
      currentPage: 412,
    });
    assert.strictEqual(entry.status, 'finished');
    assert.strictEqual(entry.finishedOn, isoDay(new Date()));
    assert.deepStrictEqual(streakDays, [USER_ID]);
  });

  test('update below the last page stays in progress', async () => {
    await service.set({
      userId: USER_ID,
      bookId: book.id.value,
      status: 'in-progress',
      currentPage: 400,
    });
    const entry = await service.update({
      userId: USER_ID,
      bookId: book.id.value,
      currentPage: 411,
    });
    assert.strictEqual(entry.status, 'in-progress');
  });

  test('set in progress at the last page finishes the book', async () => {
    const entry = await service.set({
      userId: USER_ID,
      bookId: book.id.value,
      status: 'in-progress',
      currentPage: 412,
    });
    assert.strictEqual(entry.status, 'finished');
  });

  test('a timed session ending on the last page finishes the book', async () => {
    await service.set({
      userId: USER_ID,
      bookId: book.id.value,
      status: 'in-progress',
      currentPage: 400,
    });
    await service.recordPageReached(UserId.of(USER_ID), book.id, book.progressAt(412));
    const entry = await statuses.findByUserAndBook(UserId.of(USER_ID), book.id);
    assert.strictEqual(entry?.status, 'finished');
    assert.strictEqual(entry?.finishedOn, isoDay(new Date()));
  });

  test('a book without a page count does not change status on its own', async () => {
    const noPages = Book.create({ title: 'Notes' });
    await books.save(noPages);
    await service.set({ userId: USER_ID, bookId: noPages.id.value, status: 'in-progress' });
    const entry = await service.update({
      userId: USER_ID,
      bookId: noPages.id.value,
      currentPage: 999,
    });
    assert.strictEqual(entry.status, 'in-progress');
  });
});
