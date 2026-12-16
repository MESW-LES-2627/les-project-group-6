// @req F-BOOK-02
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  Book,
  CatalogueBookNotModeratedError,
  InvalidBookTitleError,
  InvalidIsbnError,
  InvalidPublishedYearError,
} from '../../src/features/book/book.js';
import { InvalidPageProgressError } from '../../src/features/reading/status/reading-state.js';
import { UserId } from '../../src/features/user/user.js';

describe('Book', () => {
  test('create generates an identity and wraps fields in value objects', () => {
    const book = Book.create({ title: ' Dune ', isbn13: '978-0-441-17271-9', pageCount: 688 });
    assert.ok(book.id.value);
    assert.strictEqual(book.title.value, 'Dune');
    assert.strictEqual(book.isbn13?.value, '9780441172719');
    assert.strictEqual(book.pageCount?.value, 688);
    assert.strictEqual(book.isCommunityAdded, false);
  });

  test('create keeps author names trimmed, without blanks or repeats', () => {
    const book = Book.create({
      title: 'Good Omens',
      authors: [' Terry Pratchett', 'Neil Gaiman', '', 'Terry Pratchett '],
    });
    assert.deepStrictEqual(book.authors, ['Terry Pratchett', 'Neil Gaiman']);
    assert.deepStrictEqual(Book.create({ title: 'Anonymous' }).authors, []);
  });

  test('create refuses an invalid book', () => {
    assert.throws(() => Book.create({ title: '' }), InvalidBookTitleError);
    assert.throws(() => Book.create({ title: 'Dune', isbn13: '123' }), InvalidIsbnError);
  });

  test('create keeps a publication year from 1000 to the current year', () => {
    const thisYear = new Date().getUTCFullYear();
    assert.strictEqual(Book.create({ title: 'Dune', publishedYear: 1965 }).publishedYear, 1965);
    assert.strictEqual(
      Book.create({ title: 'New', publishedYear: thisYear }).publishedYear,
      thisYear,
    );
    assert.strictEqual(Book.create({ title: 'Old', publishedYear: 1000 }).publishedYear, 1000);
    assert.strictEqual(Book.create({ title: 'Unknown' }).publishedYear, null);
    assert.strictEqual(Book.create({ title: 'Unknown', publishedYear: null }).publishedYear, null);
  });

  test('create refuses a publication year out of range or not a whole number', () => {
    const nextYear = new Date().getUTCFullYear() + 1;
    for (const year of [999, nextYear, 1965.5, 'abc', '1965']) {
      assert.throws(
        () => Book.create({ title: 'Dune', publishedYear: year as number }),
        InvalidPublishedYearError,
      );
    }
  });

  test('progressAt is bounded by the page count', () => {
    const book = Book.create({ title: 'Dune', pageCount: 688 });
    assert.strictEqual(book.progressAt(688).page, 688);
    assert.throws(() => book.progressAt(689), InvalidPageProgressError);
    assert.strictEqual(Book.create({ title: 'No pages' }).progressAt(1000).page, 1000);
  });
});

// #180, #181: a reader-added book is moderated; a catalogue book is public as it is.
describe('Book moderation', () => {
  const creator = UserId.of('a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
  const other = UserId.of('a1eebc99-9c0b-4ef8-bb6d-6bb9bd380a12');
  const added = () =>
    Book.create({ title: 'The Lost Notebook', isCommunityAdded: true, createdBy: creator });

  test('a catalogue book has no moderation and is public to everyone', () => {
    const book = Book.create({ title: 'Dune' });
    assert.equal(book.moderation, null);
    assert.equal(book.createdBy, null);
    assert.equal(book.isPublic, true);
    assert.equal(book.isVisibleTo(other), true);
  });

  test('a reader-added book starts pending review, visible only to its creator', () => {
    const book = added();
    assert.equal(book.moderation?.type, 'pending-review');
    assert.ok(book.createdBy?.equals(creator));
    assert.equal(book.isPublic, false);
    assert.equal(book.isVisibleTo(creator), true);
    assert.equal(book.isVisibleTo(other), false);
  });

  test('transitions return a new book and leave the original unchanged', () => {
    const book = added();
    const flagged = book.flag('Looks like a duplicate');
    assert.equal(book.moderation?.type, 'pending-review');
    assert.equal(flagged.moderation?.type, 'flagged');
    assert.equal(flagged.moderation?.reason, 'Looks like a duplicate');
    assert.ok(flagged.id.equals(book.id));
    assert.equal(flagged.title.value, 'The Lost Notebook');
    assert.equal(book.passChecks().moderation?.type, 'checks-passed');
  });

  test('an approved book is public; a rejected one stays with its creator', () => {
    assert.equal(added().approve().isPublic, true);
    assert.equal(added().approve().isVisibleTo(other), true);
    const rejected = added().reject('Spam');
    assert.equal(rejected.isPublic, false);
    assert.equal(rejected.isVisibleTo(other), false);
    assert.equal(rejected.moderation?.reason, 'Spam');
  });

  test('a catalogue book refuses every moderation transition', () => {
    const book = Book.create({ title: 'Dune' });
    assert.throws(() => book.approve(), CatalogueBookNotModeratedError);
    assert.throws(() => book.reject('x'), CatalogueBookNotModeratedError);
    assert.throws(() => book.flag('x'), CatalogueBookNotModeratedError);
    assert.throws(() => book.passChecks(), CatalogueBookNotModeratedError);
  });

  test('a catalogue book ignores a creator given to it', () => {
    const book = Book.create({ title: 'Dune', createdBy: creator });
    assert.equal(book.createdBy, null);
  });
});
