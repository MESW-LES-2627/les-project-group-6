// @req F-BOOK-02
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Book } from '../../src/features/book/book.js';
import {
  ModerationCheck,
  type CheckResult,
} from '../../src/features/book/moderation/moderation-chain.js';
import { PreModerationListener } from '../../src/features/book/moderation/pre-moderation-listener.js';
import { UserId } from '../../src/features/user/user.js';
import { InMemoryBookRepository } from '../helpers/in-memory-repositories.js';

const READER = UserId.of('c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a51');

/** A one-check chain that runs `answer`. */
class FakeCheck extends ModerationCheck {
  constructor(private readonly answer: () => Promise<CheckResult>) {
    super();
  }

  protected check(): Promise<CheckResult> {
    return this.answer();
  }
}

// #181: the listener stores the verdict of the automatic checks; an admin still decides.
describe('PreModerationListener', () => {
  async function setup(
    result: CheckResult,
    book = Book.create({
      title: 'The Lost Notebook',
      isCommunityAdded: true,
      createdBy: READER,
    }),
  ) {
    const books = new InMemoryBookRepository();
    await books.save(book);
    const chain = new FakeCheck(async () => result);
    const listener = new PreModerationListener(books, chain);
    const announce = () =>
      listener.bookAddedManually({ bookId: book.id, addedBy: READER, at: new Date() });
    return { books, book, announce };
  }

  test('a flagged book is stored as flagged with the reason', async () => {
    const { books, book, announce } = await setup({ verdict: 'flag', reason: 'Duplicate' });
    await announce();
    const stored = await books.findById(book.id);
    assert.equal(stored?.moderation?.type, 'flagged');
    assert.equal(stored?.moderation?.reason, 'Duplicate');
  });

  test('a clean book is stored as checks passed, still waiting for an admin', async () => {
    const { books, book, announce } = await setup({ verdict: 'pass' });
    await announce();
    const stored = await books.findById(book.id);
    assert.equal(stored?.moderation?.type, 'checks-passed');
    assert.equal(stored?.isPublic, false);
  });

  test('when the checks cannot run, the book stays pending review', async () => {
    const { books, book, announce } = await setup({ verdict: 'unknown' });
    await announce();
    assert.equal((await books.findById(book.id))?.moderation?.type, 'pending-review');
  });

  test('a book an admin already decided is left alone', async () => {
    const approved = Book.create({ title: 'Mine', isCommunityAdded: true }).approve();
    const { books, announce } = await setup({ verdict: 'flag', reason: 'late' }, approved);
    await announce();
    assert.equal((await books.findById(approved.id))?.moderation?.type, 'approved');
  });

  test('an admin decision taken while the checks ran wins', async () => {
    const books = new InMemoryBookRepository();
    const book = Book.create({ title: 'The Lost Notebook', isCommunityAdded: true });
    await books.save(book);
    const chain = new FakeCheck(async () => {
      await books.save(book.reject('Spam'));
      return { verdict: 'pass' };
    });
    await new PreModerationListener(books, chain).bookAddedManually({
      bookId: book.id,
      addedBy: READER,
      at: new Date(),
    });
    assert.equal((await books.findById(book.id))?.moderation?.type, 'rejected');
  });

  test('a book deleted before the checks ran is ignored', async () => {
    const { books, book, announce } = await setup({ verdict: 'pass' });
    await books.delete(book.id);
    await announce();
    assert.equal(await books.findById(book.id), null);
  });
});
