// @req F-READ-01 F-GRP-04
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BookId } from '../../src/features/book/book.js';
import { PageProgress } from '../../src/features/reading-status/reading-state.js';
import {
  EndPageBeforeStartError,
  MAX_COUNTED_SECONDS,
  NotSessionOwnerError,
  ReadingSession,
  SessionAlreadyFinishedError,
} from '../../src/features/reading-session/reading-session.js';
import { UserId } from '../../src/features/user/user.js';

const START = new Date('2026-10-31T10:00:00Z');
const after = (seconds: number) => new Date(START.getTime() + seconds * 1000);

describe('ReadingSession', () => {
  test('a new session is active with no counted minutes', () => {
    const session = ReadingSession.start(UserId.generate(), BookId.generate(), START);
    assert.strictEqual(session.isActive, true);
    assert.strictEqual(session.countedMinutes, 0);
    assert.strictEqual(session.elapsedSecondsAt(after(90)), 90);
  });

  test('finishing measures the duration with the server clock', () => {
    const reader = UserId.generate();
    const session = ReadingSession.start(reader, BookId.generate(), START);
    session.finish(reader, after(25 * 60 + 59));
    assert.strictEqual(session.isActive, false);
    assert.strictEqual(session.durationSeconds, 25 * 60 + 59);
    assert.strictEqual(session.countedMinutes, 25);
  });

  test('counted minutes are capped for a forgotten timer', () => {
    const reader = UserId.generate();
    const session = ReadingSession.start(reader, BookId.generate(), START);
    session.finish(reader, after(MAX_COUNTED_SECONDS * 2));
    assert.strictEqual(session.countedMinutes, MAX_COUNTED_SECONDS / 60);
  });

  test('a session cannot be finished twice', () => {
    const reader = UserId.generate();
    const session = ReadingSession.start(reader, BookId.generate(), START);
    session.finish(reader, after(60));
    assert.throws(() => session.finish(reader, after(120)), SessionAlreadyFinishedError);
  });

  test('only the reader who started it can finish it', () => {
    const session = ReadingSession.start(UserId.generate(), BookId.generate(), START);
    assert.throws(() => session.finish(UserId.generate(), after(60)), NotSessionOwnerError);
  });

  describe('pages read', () => {
    const reader = UserId.generate();

    test('a new session remembers the page it started on, 0 by default', () => {
      assert.equal(ReadingSession.start(reader, BookId.generate(), START, 40).startPage, 40);
      assert.equal(ReadingSession.start(reader, BookId.generate(), START).startPage, 0);
    });

    test('pages read is the end page minus the start page', () => {
      const session = ReadingSession.start(reader, BookId.generate(), START, 40);
      session.finish(reader, after(60), PageProgress.of(70));
      assert.equal(session.pagesRead, 30);
    });

    test('no end page, or the same page, counts 0 pages', () => {
      const without = ReadingSession.start(reader, BookId.generate(), START, 40);
      without.finish(reader, after(60));
      assert.equal(without.pagesRead, 0);

      const same = ReadingSession.start(reader, BookId.generate(), START, 40);
      same.finish(reader, after(60), PageProgress.of(40));
      assert.equal(same.pagesRead, 0);
      assert.equal(same.isActive, false);
    });

    test('an end page below the start page is rejected and the session keeps running', () => {
      const session = ReadingSession.start(reader, BookId.generate(), START, 40);
      assert.throws(
        () => session.finish(reader, after(60), PageProgress.of(39)),
        EndPageBeforeStartError,
      );
      assert.equal(session.isActive, true);
      assert.equal(session.pagesRead, 0);
    });

    test('a session started before pages were recorded counts 0 pages', () => {
      const session = ReadingSession.reconstitute({
        id: ReadingSession.start(reader, BookId.generate(), START).id,
        userId: reader,
        bookId: BookId.generate(),
        startedAt: START,
        endedAt: null,
        durationSeconds: 0,
        countedMinutes: 0,
        startPage: null,
        pagesRead: 0,
      });
      session.finish(reader, after(60), PageProgress.of(120));
      assert.equal(session.pagesRead, 0);
    });
  });
});
