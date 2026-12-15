// @req F-EXP-01 F-BOOK-02 F-BOOK-03
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../../src/database/pool.js';
import { DrizzleBookRepository } from '../../src/features/book/book-repository.js';
import { Book, BookId, Isbn13 } from '../../src/features/book/book.js';
import { UserId } from '../../src/features/user/user.js';
import { createTestPool, truncateTables } from '../helpers/test-db.js';

describe('DrizzleBookRepository Integration', () => {
  const pool = createTestPool();
  const db = createDb(pool);
  const repo = new DrizzleBookRepository(db);

  // Book has no authors, so tests link them with plain SQL.
  async function addAuthor(book: Book, name: string): Promise<void> {
    const { rows } = await pool.query<{ id: string }>(
      'INSERT INTO authors (name) VALUES ($1) RETURNING id',
      [name],
    );
    await pool.query('INSERT INTO book_authors (book_id, author_id) VALUES ($1, $2)', [
      book.id.value,
      rows[0]!.id,
    ]);
  }

  const titles = (found: Book[]) => found.map((b) => b.title.value);

  beforeEach(async () => {
    await truncateTables(pool, ['books', 'authors', 'users', 'groups']);
  });

  after(async () => {
    await truncateTables(pool, ['books', 'authors', 'users', 'groups']);
    await pool.end();
  });

  const READER = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a41';
  const OTHER = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a42';

  async function addReader(id: string): Promise<void> {
    await pool.query(
      'INSERT INTO users (id, email, username, display_name) VALUES ($1, $2, $3, $4)',
      [id, `${id}@example.com`, `reader_${id.slice(-4)}`, 'Reader'],
    );
  }

  async function shelve(userId: string, book: Book): Promise<void> {
    await pool.query(
      "INSERT INTO reading_status (user_id, book_id, status) VALUES ($1, $2, 'not-started')",
      [userId, book.id.value],
    );
  }

  const exists = async (book: Book) => (await repo.findById(book.id)) !== null;

  test('saves and finds book by ID', async () => {
    const book = Book.create({
      title: 'Dune',
      description: 'A science fiction masterpiece',
      isbn13: '9780441172719',
      pageCount: 688,
      coverUrl: 'https://example.com/dune.jpg',
      publishedYear: 1965,
      isCommunityAdded: true,
    });

    await repo.save(book);

    const found = await repo.findById(book.id);
    assert.ok(found, 'Book should be found in database');
    assert.ok(found.id.equals(book.id));
    assert.strictEqual(found.title.value, 'Dune');
    assert.strictEqual(found.description, 'A science fiction masterpiece');
    assert.strictEqual(found.isbn13?.value, '9780441172719');
    assert.strictEqual(found.pageCount?.value, 688);
    assert.strictEqual(found.coverUrl, 'https://example.com/dune.jpg');
    assert.strictEqual(found.publishedYear, 1965);
    assert.strictEqual(found.isCommunityAdded, true);
  });

  test('save sets the publication year of a book that had none', async () => {
    const book = Book.create({ title: 'Emma' });
    await repo.save(book);
    assert.strictEqual((await repo.findById(book.id))?.publishedYear, null);

    await repo.save(Book.reconstitute({ ...book, publishedYear: 1815 }));

    assert.strictEqual((await repo.findById(book.id))?.publishedYear, 1815);
  });

  test('returns null when book is not found by ID', async () => {
    const notFound = await repo.findById(BookId.of('00000000-0000-0000-0000-000000000000'));
    assert.strictEqual(notFound, null);
  });

  test('deletes book by ID', async () => {
    const book = Book.create({
      title: 'Temporary Book',
    });

    await repo.save(book);
    const deleted = await repo.delete(book.id);
    assert.strictEqual(deleted, true);

    const found = await repo.findById(book.id);
    assert.strictEqual(found, null);

    const deletedAgain = await repo.delete(book.id);
    assert.strictEqual(deletedAgain, false);
  });
  test('findByIds returns the books that exist and ignores unknown ids', async () => {
    const dune = Book.create({ title: 'Dune' });
    const emma = Book.create({ title: 'Emma' });
    await repo.save(dune);
    await repo.save(emma);

    const found = await repo.findByIds([dune.id, BookId.generate(), emma.id]);

    assert.deepEqual(found.map((b) => b.title.value).sort(), ['Dune', 'Emma']);
    assert.deepEqual(await repo.findByIds([]), []);
  });

  test('random returns up to the limit of distinct books', async () => {
    for (const title of ['Dune', 'Emma', 'Circe']) await repo.save(Book.create({ title }));

    const two = await repo.random(2);
    assert.equal(two.length, 2);
    assert.notEqual(two[0]!.id.value, two[1]!.id.value);
    assert.deepEqual((await repo.random(10)).map((b) => b.title.value).sort(), [
      'Circe',
      'Dune',
      'Emma',
    ]);
    assert.deepEqual(await repo.random(0), []);
  });

  test('random never picks a reader-added book (#178)', async () => {
    await repo.save(Book.create({ title: 'Dune' }));
    await repo.save(Book.create({ title: 'The Lost Notebook', isCommunityAdded: true }));

    assert.deepEqual(titles(await repo.random(10)), ['Dune']);
  });

  describe('deleteIfUnshelvedCommunityBook (#178)', () => {
    test('deletes a reader-added book that no reader has', async () => {
      const book = Book.create({ title: 'The Lost Notebook', isCommunityAdded: true });
      await repo.save(book);

      assert.equal(await repo.deleteIfUnshelvedCommunityBook(book.id), true);
      assert.equal(await exists(book), false);
    });

    test('keeps a reader-added book another reader still has', async () => {
      await addReader(OTHER);
      const book = Book.create({ title: 'The Lost Notebook', isCommunityAdded: true });
      await repo.save(book);
      await shelve(OTHER, book);

      assert.equal(await repo.deleteIfUnshelvedCommunityBook(book.id), false);
      assert.equal(await exists(book), true);
    });

    test('never deletes a catalogue book', async () => {
      const book = Book.create({ title: 'Dune' });
      await repo.save(book);

      assert.equal(await repo.deleteIfUnshelvedCommunityBook(book.id), false);
      assert.equal(await exists(book), true);
    });

    test('keeps a reader-added book a book club reads or votes on', async () => {
      await addReader(READER);
      const round = Book.create({ title: 'Round book', isCommunityAdded: true });
      const proposed = Book.create({ title: 'Proposed book', isCommunityAdded: true });
      await repo.save(round);
      await repo.save(proposed);
      const { rows } = await pool.query<{ id: string }>(
        "INSERT INTO groups (name, description, kind, admin_id) VALUES ('Club', '', 'book-club', $1) RETURNING id",
        [READER],
      );
      const clubId = rows[0]!.id;
      await pool.query('INSERT INTO book_clubs (group_id) VALUES ($1)', [clubId]);
      await pool.query(
        "INSERT INTO book_club_rounds (book_club_id, round_number, start, deadline, book_id) VALUES ($1, 1, '2026-12-01', '2026-12-31', $2)",
        [clubId, round.id.value],
      );
      const poll = await pool.query<{ id: string }>(
        "INSERT INTO book_club_polls (id, group_id, closes_at) VALUES (gen_random_uuid(), $1, '2026-12-31T00:00:00Z') RETURNING id",
        [clubId],
      );
      await pool.query(
        'INSERT INTO book_club_proposals (id, poll_id, book_id, proposed_by) VALUES (gen_random_uuid(), $1, $2, $3)',
        [poll.rows[0]!.id, proposed.id.value, READER],
      );

      assert.equal(await repo.deleteIfUnshelvedCommunityBook(round.id), false);
      assert.equal(await repo.deleteIfUnshelvedCommunityBook(proposed.id), false);
      assert.equal(await exists(round), true);
      assert.equal(await exists(proposed), true);
    });
  });

  test('findByIsbn returns the book with that ISBN-13, or null', async () => {
    const dune = Book.create({ title: 'Dune', isbn13: '9780441172719' });
    await repo.save(dune);

    assert.equal((await repo.findByIsbn(Isbn13.of('9780441172719')))?.id.value, dune.id.value);
    assert.equal(await repo.findByIsbn(Isbn13.of('9780451524935')), null);
  });

  test('findByIsbns returns the books with those ISBN-13s in one call', async () => {
    const dune = Book.create({ title: 'Dune', isbn13: '9780441172719' });
    const mort = Book.create({ title: 'Mort', isbn13: '9780062225719' });
    await repo.save(dune);
    await repo.save(mort);
    await repo.save(Book.create({ title: 'No ISBN' }));

    const found = await repo.findByIsbns([
      Isbn13.of('9780441172719'),
      Isbn13.of('9780062225719'),
      Isbn13.of('9780451524935'),
    ]);

    assert.deepEqual(titles(found).sort(), ['Dune', 'Mort']);
    assert.deepEqual(await repo.findByIsbns([]), []);
  });

  test('saveWithAuthors links the authors, reusing one that already exists', async () => {
    const first = Book.create({ title: 'Good Omens', isbn13: '9780060853983' });
    const saved = await repo.saveWithAuthors(first, ['Terry Pratchett', 'Neil Gaiman']);
    const second = Book.create({ title: 'Mort', isbn13: '9780062225719' });
    await repo.saveWithAuthors(second, ['Terry Pratchett']);

    assert.equal(saved.id.value, first.id.value);
    const { rows: authorRows } = await pool.query('SELECT name FROM authors ORDER BY name');
    assert.deepEqual(
      authorRows.map((r) => r.name),
      ['Neil Gaiman', 'Terry Pratchett'],
    );
    assert.deepEqual(titles(await repo.search('pratchett', 10)), ['Good Omens', 'Mort']);
  });

  test('saveWithAuthors creates one author when two imports run at once', async () => {
    await Promise.all([
      repo.saveWithAuthors(
        Book.create({ title: 'A Wizard of Earthsea', isbn13: '9780547773742' }),
        ['Ursula K. Le Guin'],
      ),
      repo.saveWithAuthors(Book.create({ title: 'The Dispossessed', isbn13: '9780061054884' }), [
        'Ursula K. Le Guin',
      ]),
    ]);

    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM authors WHERE name = 'Ursula K. Le Guin'",
    );
    assert.equal(rows[0].n, 1);
    const { rows: links } = await pool.query('SELECT count(*)::int AS n FROM book_authors');
    assert.equal(links[0].n, 2);
  });

  test('saveWithAuthors reuses an author whose name differs only in case or accents', async () => {
    await repo.saveWithAuthors(Book.create({ title: 'Blindness', isbn13: '9780156007757' }), [
      'José Saramago',
    ]);
    await repo.saveWithAuthors(Book.create({ title: 'Seeing', isbn13: '9780156032742' }), [
      'jose saramago',
    ]);

    const { rows } = await pool.query('SELECT name FROM authors');
    assert.deepEqual(
      rows.map((r) => r.name),
      ['José Saramago'],
    );
  });

  test('saveWithAuthors returns the existing book when the ISBN-13 is taken', async () => {
    const existing = Book.create({ title: 'Dune', isbn13: '9780441172719' });
    await repo.save(existing);

    const winner = await repo.saveWithAuthors(
      Book.create({ title: 'Dune (copy)', isbn13: '9780441172719' }),
      ['Frank Herbert'],
    );

    assert.equal(winner.id.value, existing.id.value);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM books');
    assert.equal(rows[0].n, 1);
  });

  describe('search', () => {
    test('never finds a reader-added book, by title, author or ISBN (#178)', async () => {
      const book = Book.create({
        title: 'The Lost Notebook',
        isbn13: '9780451524935',
        isCommunityAdded: true,
      });
      await repo.save(book);
      await addAuthor(book, 'Rosa Pereira');
      await repo.save(Book.create({ title: 'The Lost World' }));

      assert.deepEqual(titles(await repo.search('lost', 20)), ['The Lost World']);
      assert.deepEqual(await repo.search('Rosa Pereira', 20), []);
      assert.deepEqual(await repo.search('9780451524935', 20), []);
    });

    test('finds a title despite a typo', async () => {
      await repo.save(Book.create({ title: "Harry Potter and the Philosopher's Stone" }));
      await repo.save(Book.create({ title: 'Dune' }));

      assert.deepEqual(titles(await repo.search('hary poter', 20)), [
        "Harry Potter and the Philosopher's Stone",
      ]);
    });

    test('finds a title whose typo scores under the pg_trgm default of 0.6', async () => {
      await repo.save(Book.create({ title: "Harry Potter and the Philosopher's Stone" }));

      // word_similarity('hary potr', ...) is 0.583: only the 0.5 threshold lets it match.
      assert.deepEqual(titles(await repo.search('hary potr', 20)), [
        "Harry Potter and the Philosopher's Stone",
      ]);
    });

    test('finds a half-typed title', async () => {
      await repo.save(Book.create({ title: 'The Hobbit: There and Back Again' }));

      assert.deepEqual(titles(await repo.search('the hobb', 20)), [
        'The Hobbit: There and Back Again',
      ]);
    });

    test('ignores accents and case', async () => {
      await repo.save(Book.create({ title: 'Memórias Póstumas de Brás Cubas' }));

      assert.deepEqual(titles(await repo.search('MEMORIAS', 20)), [
        'Memórias Póstumas de Brás Cubas',
      ]);
    });

    test('finds books by author despite a typo, once per book', async () => {
      const blindness = Book.create({ title: 'Blindness' });
      await repo.save(blindness);
      await repo.save(Book.create({ title: 'Dune' }));
      await addAuthor(blindness, 'José Saramago');
      await addAuthor(blindness, 'Saramago, J.');

      assert.deepEqual(titles(await repo.search('saramgo', 20)), ['Blindness']);
    });

    test('finds an ISBN with or without hyphens, and by prefix', async () => {
      await repo.save(Book.create({ title: 'Dune', isbn13: '9780441172719' }));
      await repo.save(Book.create({ title: '1984', isbn13: '9780451524935' }));

      assert.deepEqual(titles(await repo.search('9780441172719', 20)), ['Dune']);
      assert.deepEqual(titles(await repo.search('978-0-441-17271-9', 20)), ['Dune']);
      assert.deepEqual(titles(await repo.search('978-0-441-1', 20)), ['Dune']);
      assert.deepEqual(titles(await repo.search('97804411727', 20)), ['Dune']);
      assert.deepEqual(titles(await repo.search('978-0-451-5249', 20)), ['1984']);
    });

    test('treats a short number as a title, not an ISBN', async () => {
      await repo.save(Book.create({ title: '1984', isbn13: '9780451524935' }));
      await repo.save(Book.create({ title: 'Dune', isbn13: '9780441172719' }));

      assert.deepEqual(titles(await repo.search('1984', 20)), ['1984']);
    });

    test('ranks an ISBN match first', async () => {
      await repo.save(Book.create({ title: '9780441172719 Annotated' }));
      await repo.save(Book.create({ title: 'Dune', isbn13: '9780441172719' }));

      assert.deepEqual(titles(await repo.search('9780441172719', 20)), [
        'Dune',
        '9780441172719 Annotated',
      ]);
    });

    test('orders books with the same title by id', async () => {
      const editions = Array.from({ length: 6 }, () => Book.create({ title: 'Dune' }));
      for (const edition of editions) await repo.save(edition);
      const ids = editions.map((b) => b.id.value).sort();

      assert.deepEqual(
        (await repo.search('dune', 20)).map((b) => b.id.value),
        ids,
      );
      assert.deepEqual(
        (await repo.search('du', 20)).map((b) => b.id.value),
        ids,
      );
    });

    test('ranks title prefixes above weaker fuzzy matches, then by title', async () => {
      for (const title of ['The Dunes of Mars', 'Dune Messiah', 'Dune']) {
        await repo.save(Book.create({ title }));
      }

      assert.deepEqual(titles(await repo.search('dune', 20)), [
        'Dune',
        'Dune Messiah',
        'The Dunes of Mars',
      ]);
    });

    test('matches only prefixes for queries under 3 characters', async () => {
      await repo.save(Book.create({ title: 'Dune' }));
      await repo.save(Book.create({ title: 'The Dunes of Mars' }));

      assert.deepEqual(titles(await repo.search('du', 20)), ['Dune']);
    });

    test('matches an author by prefix for a short query', async () => {
      const blindness = Book.create({ title: 'Blindness' });
      await repo.save(blindness);
      await repo.save(Book.create({ title: 'Dune' }));
      await addAuthor(blindness, 'José Saramago');

      assert.deepEqual(titles(await repo.search('sa', 20)), ['Blindness']);
    });

    test('treats % and _ literally', async () => {
      await repo.save(Book.create({ title: 'Dune' }));

      assert.deepEqual(await repo.search('%', 20), []);
      assert.deepEqual(await repo.search('_', 20), []);
      // f_unaccent folds the full-width forms into %, _ and \, so they must stay literal too.
      assert.deepEqual(await repo.search('％', 20), []);
      assert.deepEqual(await repo.search('＿', 20), []);
    });

    test('returns nothing for unrelated text and caps at the limit', async () => {
      for (const title of ['Dune', 'Dune Messiah', 'Children of Dune']) {
        await repo.save(Book.create({ title }));
      }

      assert.deepEqual(await repo.search('xyzzy', 20), []);
      assert.equal((await repo.search('dune', 2)).length, 2);
      assert.deepEqual(await repo.search('dune', 0), []);
    });
  });

  // F-BOOK-02 rule 8, #181: the duplicate-title check of pre-moderation.
  describe('findSimilarPublic', () => {
    const withAuthors = (title: string, authors: string[], communityAdded = true) =>
      Book.create({ title, authors, isCommunityAdded: communityAdded });

    async function saved(book: Book): Promise<Book> {
      return repo.saveWithAuthors(book, book.authors);
    }

    test('finds a catalogue book with a similar title and a shared author', async () => {
      await saved(withAuthors('Dune', ['Frank Herbert'], false));
      const copy = await saved(withAuthors('DUNE!', ['frank herbért']));
      assert.equal((await repo.findSimilarPublic(copy))?.title.value, 'Dune');
    });

    test('ignores a similar title by other authors', async () => {
      await saved(withAuthors('Dune', ['Frank Herbert'], false));
      const other = await saved(withAuthors('Dune', ['Someone Else']));
      assert.equal(await repo.findSimilarPublic(other), null);
    });

    test('ignores private books and the book itself, but counts approved ones', async () => {
      const pending = await saved(withAuthors('The Lost Notebook', ['Ana']));
      const copy = await saved(withAuthors('The Lost Notebook', ['Ana']));
      assert.equal(await repo.findSimilarPublic(copy), null);

      await repo.save(pending.approve());
      assert.ok((await repo.findSimilarPublic(copy))?.id.equals(pending.id));
    });

    test('a book without authors only matches an equal title', async () => {
      await saved(withAuthors('Notes from Underground', [], false));
      assert.equal(await repo.findSimilarPublic(await saved(withAuthors('Notes', []))), null);
      const same = await saved(withAuthors('notes from underground', []));
      assert.equal((await repo.findSimilarPublic(same))?.title.value, 'Notes from Underground');
    });
  });

  // #180: the repository keeps the moderation state and the creator.
  test('saves and reloads the moderation state, its reason and the creator', async () => {
    await addReader(READER);
    const book = Book.create({
      title: 'The Lost Notebook',
      isCommunityAdded: true,
      createdBy: UserId.of(READER),
    });
    await repo.save(book);
    await repo.save(book.reject('Spam'));
    const stored = (await repo.findById(book.id))!;
    assert.equal(stored.moderation?.type, 'rejected');
    assert.equal(stored.moderation?.reason, 'Spam');
    assert.equal(stored.createdBy?.value, READER);
  });

  test('updateModeration only stores a state when the stored one is still as expected', async () => {
    const book = Book.create({ title: 'The Lost Notebook', isCommunityAdded: true });
    await repo.save(book);

    assert.equal(await repo.updateModeration(book.passChecks(), 'pending-review'), true);
    assert.equal((await repo.findById(book.id))?.moderation?.type, 'checks-passed');
    // Still expecting pending review: the checks-passed state stays.
    assert.equal(await repo.updateModeration(book.flag('late'), 'pending-review'), false);
    assert.equal((await repo.findById(book.id))?.moderation?.type, 'checks-passed');

    await repo.delete(book.id);
    assert.equal(await repo.updateModeration(book.approve(), 'checks-passed'), false);
    assert.equal(await repo.findById(book.id), null);
  });
});
