// @req F-EXP-01 F-BOOK-02 F-EXP-06
import { test, describe, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Book, type Isbn13 } from '../../src/features/book/book.js';
import { BookService, IsbnTakenError } from '../../src/features/book/book-service.js';
import type {
  BookCatalog,
  CatalogBook,
  IsbnLookup,
} from '../../src/features/book/book-catalog.js';
import type {
  BookAddedManually,
  BookAddedManuallyListener,
} from '../../src/features/book/book-events.js';
import type { SubjectStore } from '../../src/features/book/subject-repository.js';
import { UserId } from '../../src/features/user/user.js';
import { InvalidValueError } from '../../src/utils/errors.js';
import { InvalidImageError } from '../../src/features/image-upload/image.js';
import { ImageUploads } from '../../src/features/image-upload/image-uploads.js';
import {
  InMemoryBookRepository,
  InMemoryImageStorage,
  InMemoryReadingStatusRepository,
} from '../helpers/in-memory-repositories.js';

class RecordingBookRepository extends InMemoryBookRepository {
  readonly calls: [string, number][] = [];

  override async search(query: string, limit: number): Promise<Book[]> {
    this.calls.push([query, limit]);
    return super.search(query, limit);
  }
}

class CountingBookRepository extends InMemoryBookRepository {
  readonly lookups: (readonly Isbn13[])[] = [];
  readonly saved: string[] = [];

  override async findByIsbns(isbns: readonly Isbn13[]): Promise<Book[]> {
    this.lookups.push(isbns);
    return super.findByIsbns(isbns);
  }

  override async saveWithAuthors(book: Book): Promise<Book> {
    this.saved.push(book.title.value);
    return super.saveWithAuthors(book);
  }
}

describe('BookService.search', () => {
  test('trims the query and asks for 20 books', async () => {
    const books = new RecordingBookRepository();
    await books.save(Book.create({ title: 'Dune' }));

    const found = await new BookService(books).search('  dune  ');

    assert.deepEqual(
      found.map((b) => b.title.value),
      ['Dune'],
    );
    assert.deepEqual(books.calls, [['dune', 20]]);
  });

  test('returns nothing for blank text without searching', async () => {
    const books = new RecordingBookRepository();

    assert.deepEqual(await new BookService(books).search('   '), []);
    assert.deepEqual(books.calls, []);
  });

  test('cuts the query to 100 characters', async () => {
    const books = new RecordingBookRepository();

    await new BookService(books).search('a'.repeat(150));

    assert.equal(books.calls[0]![0].length, 100);
  });
});

class FakeCatalog implements BookCatalog {
  readonly calls: string[] = [];
  constructor(private readonly found: CatalogBook[] = []) {}

  async search(query: string): Promise<CatalogBook[]> {
    this.calls.push(query);
    return this.found;
  }

  async lookupIsbn(): Promise<IsbnLookup> {
    return { status: 'not-found' };
  }
}

const remote = (title: string, isbn13: string): CatalogBook => ({
  title,
  isbn13,
  authors: ['Someone'],
  description: null,
  pageCount: 300,
  coverUrl: null,
  publishedYear: 1976,
  subjects: ['Fiction', 'Space opera', 'Deserts'],
});

describe('BookService.search with a catalogue', () => {
  test('does not ask the catalogue when 5 books are found locally', async () => {
    const books = new InMemoryBookRepository();
    for (const n of [1, 2, 3, 4, 5]) await books.save(Book.create({ title: `Dune ${n}` }));
    const catalog = new FakeCatalog([remote('Dune Messiah', '9780441172696')]);

    const found = await new BookService(books, catalog).search('dune');

    assert.equal(found.length, 5);
    assert.deepEqual(catalog.calls, []);
  });

  test('imports catalogue books after the local ones', async () => {
    const books = new InMemoryBookRepository();
    await books.save(Book.create({ title: 'Dune' }));
    const catalog = new FakeCatalog([remote('Dune Messiah', '9780441172696')]);

    const found = await new BookService(books, catalog).search('dune');

    assert.deepEqual(
      found.map((b) => b.title.value),
      ['Dune', 'Dune Messiah'],
    );
    const imported = await books.findById(found[1]!.id);
    assert.equal(imported?.isCommunityAdded, false);
    assert.equal(imported?.pageCount?.value, 300);
    assert.equal(imported?.publishedYear, 1976);
  });

  test('reuses a book that already has the ISBN-13 instead of importing it again', async () => {
    const books = new InMemoryBookRepository();
    const existing = Book.create({ title: 'Some Other Title', isbn13: '9780441172719' });
    await books.save(existing);
    const catalog = new FakeCatalog([remote('Dune', '9780441172719')]);

    const found = await new BookService(books, catalog).search('dune');

    assert.deepEqual(
      found.map((b) => b.id.value),
      [existing.id.value],
    );
  });

  test('hides a reader-added book that has the ISBN-13 of a catalogue result (#178)', async () => {
    const books = new InMemoryBookRepository();
    await books.save(
      Book.create({ title: 'My copy', isbn13: '9780441172719', isCommunityAdded: true }),
    );
    const catalog = new FakeCatalog([remote('Dune', '9780441172719')]);

    const found = await new BookService(books, catalog).search('dune');

    assert.deepEqual(found, []);
  });

  test('does not repeat a local book the catalogue also returns', async () => {
    const books = new InMemoryBookRepository();
    await books.save(Book.create({ title: 'Dune', isbn13: '9780441172719' }));
    const catalog = new FakeCatalog([remote('Dune', '9780441172719')]);

    const found = await new BookService(books, catalog).search('dune');

    assert.equal(found.length, 1);
  });

  test('keeps the local results when the catalogue has nothing', async () => {
    const books = new InMemoryBookRepository();
    await books.save(Book.create({ title: 'Dune' }));

    const found = await new BookService(books, new FakeCatalog()).search('dune');

    assert.deepEqual(
      found.map((b) => b.title.value),
      ['Dune'],
    );
  });

  test('returns at most 20 books', async () => {
    const books = new InMemoryBookRepository();
    const many = Array.from({ length: 25 }, (_, i) => {
      // Valid ISBN-13s 978000000000c with the right check digit for each i.
      const base = `9780000000${String(i).padStart(2, '0')}`;
      const sum = [...base].reduce((acc, d, j) => acc + Number(d) * (j % 2 === 0 ? 1 : 3), 0);
      return remote(`Book ${i}`, base + String((10 - (sum % 10)) % 10));
    });

    const found = await new BookService(books, new FakeCatalog(many)).search('book');

    assert.equal(found.length, 20);
  });

  test('looks the ISBNs up in one query and saves only the missing books', async () => {
    const books = new CountingBookRepository();
    const existing = Book.create({ title: 'Other Title', isbn13: '9780441172719' });
    await books.save(existing);
    const catalog = new FakeCatalog([
      remote('Dune', '9780441172719'),
      remote('Dune Messiah', '9780441172696'),
      remote('Broken', '1234567890123'),
    ]);

    const found = await new BookService(books, catalog).search('dune');

    assert.equal(books.lookups.length, 1);
    assert.deepEqual(
      books.lookups[0]!.map((i) => i.value),
      ['9780441172719', '9780441172696'],
    );
    assert.deepEqual(books.saved, ['Dune Messiah']);
    assert.deepEqual(
      found.map((b) => b.title.value),
      ['Other Title', 'Dune Messiah'],
    );
  });

  test('keeps the local results when importing a catalogue book fails', async () => {
    class FailingBookRepository extends InMemoryBookRepository {
      override async saveWithAuthors(): Promise<Book> {
        throw new Error('connection lost');
      }
    }
    const books = new FailingBookRepository();
    await books.save(Book.create({ title: 'Dune' }));
    const catalog = new FakeCatalog([remote('Dune Messiah', '9780441172696')]);

    const warn = mock.method(console, 'warn', () => {});
    try {
      const found = await new BookService(books, catalog).search('dune');

      assert.deepEqual(
        found.map((b) => b.title.value),
        ['Dune'],
      );
      assert.equal(warn.mock.callCount(), 1);
      assert.ok(!String(warn.mock.calls[0]!.arguments[0]).includes('dune'));
    } finally {
      warn.mock.restore();
    }
  });
});

describe('BookService.addMissingBook (#178)', () => {
  const READER = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a21';
  const OTHER = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22';

  function setup() {
    const books = new InMemoryBookRepository();
    const statuses = new InMemoryReadingStatusRepository();
    return { books, statuses, service: new BookService(books, undefined, statuses) };
  }

  test('creates a reader-added book and puts it in their library, not started', async () => {
    const { books, statuses, service } = setup();

    const book = await service.addMissingBook(READER, { title: 'The Lost Notebook' }, ['Rosa']);

    assert.equal(book.isCommunityAdded, true);
    assert.deepEqual(book.authors, ['Rosa']);
    assert.ok(await books.findById(book.id));
    const entry = await statuses.findByUserAndBook(UserId.of(READER), book.id);
    assert.equal(entry?.status, 'not-started');
  });

  test('shelves the catalogue book that already has the ISBN-13', async () => {
    const { books, statuses, service } = setup();
    const catalogue = Book.create({ title: 'Dune', isbn13: '9780441172719' });
    await books.save(catalogue);

    const book = await service.addMissingBook(READER, { title: 'Dun', isbn13: '9780441172719' });

    assert.equal(book.id.value, catalogue.id.value);
    assert.ok(await statuses.findByUserAndBook(UserId.of(READER), catalogue.id));
  });

  test("refuses the ISBN-13 of another reader's private book", async () => {
    const { statuses, service } = setup();
    const theirs = await service.addMissingBook(OTHER, {
      title: 'The Lost Notebook',
      isbn13: '9780441172719',
    });

    await assert.rejects(
      service.addMissingBook(READER, { title: 'Mine', isbn13: '9780441172719' }),
      IsbnTakenError,
    );
    assert.equal(await statuses.findByUserAndBook(UserId.of(READER), theirs.id), null);
  });

  test('returns the book the reader already has with that ISBN-13', async () => {
    const { service } = setup();
    const first = await service.addMissingBook(READER, {
      title: 'The Lost Notebook',
      isbn13: '9780441172719',
    });

    const again = await service.addMissingBook(READER, { title: 'x', isbn13: '9780441172719' });

    assert.equal(again.id.value, first.id.value);
  });

  test('deletes the new book again when it cannot be shelved', async () => {
    const books = new InMemoryBookRepository();
    const created: Book[] = [];
    const save = books.saveWithAuthors.bind(books);
    books.saveWithAuthors = async (book: Book) => {
      created.push(book);
      return save(book);
    };
    const statuses = new InMemoryReadingStatusRepository();
    statuses.save = async () => {
      throw new Error('database down');
    };
    const service = new BookService(books, undefined, statuses);

    await assert.rejects(
      service.addMissingBook(READER, { title: 'The Lost Notebook' }),
      /database down/,
    );
    assert.equal(created.length, 1);
    assert.equal(await books.findById(created[0]!.id), null);
  });

  test('checks the book before anything else', async () => {
    await assert.rejects(
      new BookService(new InMemoryBookRepository()).addMissingBook(READER, { title: '  ' }),
      InvalidValueError,
    );
    await assert.rejects(
      new BookService(new InMemoryBookRepository()).addMissingBook(READER, { title: 'Ok' }),
      /needs the reading statuses/,
    );
  });
});

class RecordingSubjectStore implements SubjectStore {
  readonly links: [string, readonly string[]][] = [];
  constructor(private readonly failing = false) {}

  async linkSubjects(bookId: string, raw: readonly string[]): Promise<void> {
    if (this.failing) throw new Error('db down');
    this.links.push([bookId, raw]);
  }
  async booksWithoutSubjects() {
    return [];
  }
  async recomputeIdf() {}
}

describe('BookService.search stores catalogue subjects (F-EXP-06)', () => {
  test('links the subjects of an imported book', async () => {
    const books = new InMemoryBookRepository();
    const store = new RecordingSubjectStore();
    const catalog = new FakeCatalog([remote('Dune Messiah', '9780441172696')]);

    const found = await new BookService(books, catalog, undefined, undefined, store).search('dune');

    assert.deepEqual(store.links, [[found[0]!.id.value, ['Fiction', 'Space opera', 'Deserts']]]);
  });

  test('still returns the book when its subjects cannot be stored', async () => {
    const books = new InMemoryBookRepository();
    const catalog = new FakeCatalog([remote('Dune Messiah', '9780441172696')]);
    const warn = mock.method(console, 'warn', () => {});

    const found = await new BookService(
      books,
      catalog,
      undefined,
      undefined,
      new RecordingSubjectStore(true),
    ).search('dune');

    warn.mock.restore();
    assert.deepEqual(
      found.map((b) => b.title.value),
      ['Dune Messiah'],
    );
  });
});

describe('BookService cover upload (#217)', () => {
  const READER = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  const OTHER = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12';

  test('a reader uploads a cover into their own folder and gets its public URL', async () => {
    const storage = new InMemoryImageStorage();
    const service = new BookService(
      new InMemoryBookRepository(),
      undefined,
      undefined,
      new ImageUploads(storage),
    );
    const ticket = await service.coverUploadTicket(READER, 'image/jpeg', 4096);
    assert.equal(ticket.bucket, 'book-covers');
    assert.ok(ticket.path.startsWith(`users/${READER}/`));
    storage.upload('book-covers', ticket.path);

    assert.equal(
      await service.uploadedCoverUrl(READER, ticket.path),
      `https://storage.test/public/book-covers/${ticket.path}`,
    );
    await assert.rejects(service.uploadedCoverUrl(OTHER, ticket.path), InvalidImageError);
  });

  test('without image storage, cover uploads are refused', async () => {
    const service = new BookService(new InMemoryBookRepository());
    await assert.rejects(service.coverUploadTicket(READER, 'image/png', 10), InvalidValueError);
  });
});

// #181: Observer; adding a book by hand tells the listeners without waiting for them.
describe('BookService.addMissingBook announces books added by hand', () => {
  const READER = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a31';
  const quiet = { warn: () => {} };

  function setup(listener: BookAddedManuallyListener) {
    const books = new InMemoryBookRepository();
    const statuses = new InMemoryReadingStatusRepository();
    const service = new BookService(
      books,
      undefined,
      statuses,
      undefined,
      undefined,
      [listener],
      quiet,
    );
    return { books, service };
  }

  test('a created book is announced with its id and its creator', async () => {
    const events: BookAddedManually[] = [];
    const { service } = setup({ bookAddedManually: async (event) => void events.push(event) });

    const book = await service.addMissingBook(READER, { title: 'The Lost Notebook' });

    assert.equal(events.length, 1);
    assert.ok(events[0]!.bookId.equals(book.id));
    assert.equal(events[0]!.addedBy.value, READER);
    assert.ok(book.createdBy?.equals(UserId.of(READER)));
  });

  test('the reader gets the book before a slow listener finishes', async () => {
    let finished = false;
    const { service } = setup({
      bookAddedManually: () =>
        new Promise<void>((resolve) =>
          setTimeout(() => {
            finished = true;
            resolve();
          }, 50),
        ),
    });

    const book = await service.addMissingBook(READER, { title: 'The Lost Notebook' });

    assert.ok(book);
    assert.equal(finished, false);
  });

  test('a failing listener does not fail adding the book', async () => {
    const { books, service } = setup({
      bookAddedManually: async () => {
        throw new Error('checks are down');
      },
    });

    const book = await service.addMissingBook(READER, { title: 'The Lost Notebook' });
    await new Promise((resolve) => setImmediate(resolve));

    assert.ok(await books.findById(book.id));
  });

  test('an existing book that is only shelved is not announced again', async () => {
    const events: BookAddedManually[] = [];
    const { books, service } = setup({ bookAddedManually: async (e) => void events.push(e) });
    await books.save(Book.create({ title: 'Dune', isbn13: '9780441172719' }));

    await service.addMissingBook(READER, { title: 'Dun', isbn13: '9780441172719' });

    assert.equal(events.length, 0);
  });
});
