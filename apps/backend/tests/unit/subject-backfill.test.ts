// @req F-EXP-06
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { backfillSubjects, type SubjectLookup } from '../../src/features/book/subject-backfill.js';
import type {
  BookWithoutSubjects,
  SubjectStore,
} from '../../src/features/book/subject-repository.js';
import { MAX_FAILURES_IN_A_ROW } from '../../src/features/book/published-year-backfill.js';

class FakeStore implements SubjectStore {
  readonly links = new Map<string, readonly string[]>();
  idfRuns = 0;
  constructor(private readonly pending: BookWithoutSubjects[]) {}

  async linkSubjects(bookId: string, raw: readonly string[]): Promise<void> {
    this.links.set(bookId, raw);
  }
  async booksWithoutSubjects(): Promise<BookWithoutSubjects[]> {
    return this.pending;
  }
  async recomputeIdf(): Promise<void> {
    this.idfRuns++;
  }
}

class FakeLookup implements SubjectLookup {
  constructor(private readonly subjects: Record<string, string[] | 'fail'>) {}
  async subjectsOf(isbn13: string): Promise<string[]> {
    const found = this.subjects[isbn13] ?? [];
    if (found === 'fail') throw new Error('HTTP 503');
    return found;
  }
}

const options = { pauseMs: 0, sleep: async () => {}, logger: { warn: () => {} } };

describe('backfillSubjects', () => {
  test('links the subjects found, counts the books with none, then recomputes idf', async () => {
    const store = new FakeStore([
      { id: 'a', isbn13: '1' },
      { id: 'b', isbn13: '2' },
    ]);

    const counts = await backfillSubjects(store, new FakeLookup({ '1': ['Dragons'] }), options);

    assert.deepEqual(counts, { updated: 1, notFound: 1, skipped: 0, stoppedEarly: false });
    assert.deepEqual([...store.links], [['a', ['Dragons']]]);
    assert.equal(store.idfRuns, 1);
  });

  test('stops after repeated failures and still recomputes idf', async () => {
    const pending = Array.from({ length: MAX_FAILURES_IN_A_ROW + 2 }, (_, i) => ({
      id: String(i),
      isbn13: String(i),
    }));
    const lookup = new FakeLookup(Object.fromEntries(pending.map((b) => [b.isbn13, 'fail'])));
    const store = new FakeStore(pending);

    const counts = await backfillSubjects(store, lookup, options);

    assert.equal(counts.stoppedEarly, true);
    assert.equal(counts.skipped, MAX_FAILURES_IN_A_ROW);
    assert.equal(store.idfRuns, 1);
  });
});
