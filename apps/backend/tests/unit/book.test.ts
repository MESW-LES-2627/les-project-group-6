// @req F-BOOK-02
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  Book,
  InvalidBookTitleError,
  InvalidIsbnError,
  InvalidPublishedYearError,
} from '../../src/features/book/book.js';
import { InvalidPageProgressError } from '../../src/features/reading-status/reading-state.js';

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
