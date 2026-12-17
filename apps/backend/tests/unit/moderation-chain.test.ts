// @req F-BOOK-02
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Book } from '../../src/features/book/book.js';
import type { BookCatalog, IsbnLookup } from '../../src/features/book/book-catalog.js';
import { DuplicateTitleCheck } from '../../src/features/book/moderation/duplicate-title-check.js';
import { IsbnCatalogCheck } from '../../src/features/book/moderation/isbn-catalog-check.js';
import {
  ModerationCheck,
  type CheckResult,
} from '../../src/features/book/moderation/moderation-chain.js';
import { foldTitle, titleSimilarity } from '../../src/features/book/moderation/title-similarity.js';

const quiet = { warn: () => {} };
const added = (title: string, isbn13?: string) =>
  Book.create({ title, isbn13: isbn13 ?? null, isCommunityAdded: true });

/** A check that answers `result` and records that it ran. */
class Step extends ModerationCheck {
  constructor(
    private readonly result: CheckResult | Error,
    private readonly ran: string[],
    private readonly name: string,
  ) {
    super(quiet);
  }

  protected async check(): Promise<CheckResult> {
    this.ran.push(this.name);
    if (this.result instanceof Error) throw this.result;
    return this.result;
  }
}

/** Links the checks in order and returns the first one. */
function chainOf(first: ModerationCheck, ...rest: ModerationCheck[]): ModerationCheck {
  rest.reduce((previous, next) => previous.setNext(next), first);
  return first;
}

const catalogAnswering = (answer: IsbnLookup): BookCatalog => ({
  search: async () => [],
  lookupIsbn: async () => answer,
});

const catalogueBook = (title: string) => ({
  title,
  isbn13: '9780441172719',
  authors: [],
  description: null,
  pageCount: null,
  coverUrl: null,
  publishedYear: null,
  subjects: [],
});

// #181: Chain of Responsibility; each check hands the book to the next one only when it
// passes, so the first check that does not pass ends the chain.
describe('ModerationCheck chain', () => {
  test('passes when every check passes, running them all in order', async () => {
    const ran: string[] = [];
    const chain = chainOf(
      new Step({ verdict: 'pass' }, ran, 'first'),
      new Step({ verdict: 'pass' }, ran, 'second'),
    );
    assert.deepEqual(await chain.handle(added('Dune')), { verdict: 'pass' });
    assert.deepEqual(ran, ['first', 'second']);
  });

  test('the first flag ends the chain with its reason', async () => {
    const ran: string[] = [];
    const chain = chainOf(
      new Step({ verdict: 'flag', reason: 'Duplicate' }, ran, 'first'),
      new Step({ verdict: 'pass' }, ran, 'second'),
    );
    assert.deepEqual(await chain.handle(added('Dune')), { verdict: 'flag', reason: 'Duplicate' });
    assert.deepEqual(ran, ['first']);
  });

  test('a check that cannot run ends the chain as unknown', async () => {
    const ran: string[] = [];
    const chain = chainOf(
      new Step({ verdict: 'unknown' }, ran, 'first'),
      new Step({ verdict: 'flag', reason: 'never asked' }, ran, 'second'),
    );
    assert.deepEqual(await chain.handle(added('Dune')), { verdict: 'unknown' });
    assert.deepEqual(ran, ['first']);
  });

  test('a check that throws counts as unknown and ends the chain', async () => {
    const ran: string[] = [];
    const chain = chainOf(
      new Step(new Error('boom'), ran, 'first'),
      new Step({ verdict: 'pass' }, ran, 'second'),
    );
    assert.deepEqual(await chain.handle(added('Dune')), { verdict: 'unknown' });
    assert.deepEqual(ran, ['first']);
  });

  test('setNext returns the next check, so a chain reads a.setNext(b).setNext(c)', () => {
    const ran: string[] = [];
    const first = new Step({ verdict: 'pass' }, ran, 'first');
    const second = new Step({ verdict: 'pass' }, ran, 'second');
    assert.equal(first.setNext(second), second);
  });
});

describe('DuplicateTitleCheck', () => {
  test('flags a book that looks like a public one, naming it', async () => {
    const existing = Book.create({ title: 'Dune' });
    const check = new DuplicateTitleCheck({ findSimilarPublic: async () => existing });
    assert.deepEqual(await check.handle(added('Dune!')), {
      verdict: 'flag',
      reason: 'Looks like a duplicate of "Dune"',
    });
  });

  test('passes a book that looks like no public book', async () => {
    const check = new DuplicateTitleCheck({ findSimilarPublic: async () => null });
    assert.deepEqual(await check.handle(added('The Lost Notebook')), { verdict: 'pass' });
  });
});

describe('IsbnCatalogCheck', () => {
  test('passes a book without an ISBN without asking the catalogue', async () => {
    let asked = false;
    const check = new IsbnCatalogCheck({
      search: async () => [],
      lookupIsbn: async () => {
        asked = true;
        return { status: 'not-found' };
      },
    });
    assert.deepEqual(await check.handle(added('The Lost Notebook')), { verdict: 'pass' });
    assert.equal(asked, false);
  });

  test('flags an ISBN that belongs to a clearly different book', async () => {
    const check = new IsbnCatalogCheck(
      catalogAnswering({ status: 'found', book: catalogueBook('Dune') }),
    );
    assert.deepEqual(await check.handle(added('Cooking for Two', '9780441172719')), {
      verdict: 'flag',
      reason: 'ISBN belongs to "Dune"',
    });
  });

  test('passes an ISBN whose catalogue title is the same book', async () => {
    for (const title of ['Dune', 'Dune (Penguin Classics)', 'Duné']) {
      const check = new IsbnCatalogCheck(
        catalogAnswering({ status: 'found', book: catalogueBook(title) }),
      );
      assert.deepEqual(await check.handle(added('dune', '9780441172719')), { verdict: 'pass' });
    }
  });

  test('passes an ISBN the catalogue does not know', async () => {
    const check = new IsbnCatalogCheck(catalogAnswering({ status: 'not-found' }));
    assert.deepEqual(await check.handle(added('Dune', '9780441172719')), { verdict: 'pass' });
  });

  test('cannot decide while the catalogue is unavailable', async () => {
    const check = new IsbnCatalogCheck(catalogAnswering({ status: 'unavailable' }));
    assert.deepEqual(await check.handle(added('Dune', '9780441172719')), { verdict: 'unknown' });
  });
});

describe('titleSimilarity', () => {
  test('folds case, accents and punctuation', () => {
    assert.equal(foldTitle('  Les Misérables: Tome I! '), 'les miserables tome i');
  });

  test('is 1 for the same title and low for unrelated ones', () => {
    assert.equal(titleSimilarity('Dune', 'DUNE'), 1);
    assert.ok(titleSimilarity('Harry Potter', 'Hary Poter') > 0.4);
    assert.ok(titleSimilarity('Dune', 'Cooking for Two') < 0.1);
    assert.equal(titleSimilarity('', 'Dune'), 0);
  });
});
