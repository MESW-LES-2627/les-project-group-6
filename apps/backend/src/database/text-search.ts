import { sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { Isbn13 } from '../features/book/book.js';
import { authors, bookAuthors, books } from './schema.js';

// F-EXP-01: the matching rules of book search, shared with the library search (#201)
// so the two cannot drift apart.

/** Below this length trigrams are unreliable, so only prefixes match. */
export const TRIGRAM_MIN_LENGTH = 3;
/** pg_trgm's default (0.6) only just lets "hary poter" find "Harry Potter". */
export const WORD_SIMILARITY_THRESHOLD = 0.5;

/**
 * The smallest digit string above every string starting with `prefix`, or null when it is
 * all 9s ('97804411' -> '97804412', '9799' -> '98'). A range on it can use the isbn13 btree,
 * which a LIKE prefix cannot under a non-C collation.
 */
function nextPrefix(prefix: string): string | null {
  const last = prefix.search(/[0-8]9*$/);
  if (last < 0) return null;
  return prefix.slice(0, last) + String(Number(prefix[last]) + 1);
}

/** Books whose ISBN starts with `prefix`. */
export function isbnStartsWith(prefix: string): SQL {
  const upper = nextPrefix(prefix);
  return upper
    ? sql`(${books.isbn13} >= ${prefix} and ${books.isbn13} < ${upper})`
    : sql`${books.isbn13} >= ${prefix}`;
}

/** Lowercase and accent-free, the same expression as the trigram indexes (migration 0009). */
export const folded = (value: SQL | AnyPgColumn): SQL => sql`f_unaccent(lower(${value}))`;

/**
 * A LIKE pattern for values starting with `text`, folded like `folded`. The wildcards are
 * escaped in SQL after folding, because f_unaccent turns the full-width ％ ＿ ＼ into % _ \.
 */
export function likePrefix(text: string): SQL {
  const escaped = sql`replace(replace(replace(${folded(sql`${text}::text`)}, '\\', '\\\\'), '%', '\\%'), '_', '\\_')`;
  return sql`${escaped} || '%'`;
}

type Transaction = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

/** Runs `fn` in a transaction where `<%` uses WORD_SIMILARITY_THRESHOLD. */
export function withWordSimilarityThreshold<T>(
  db: NodePgDatabase,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    // `<%` reads its threshold from this setting; `true` scopes it to this transaction.
    // If `db` is ever an outer transaction, the setting persists for all of it.
    await tx.execute(
      sql`select set_config('pg_trgm.word_similarity_threshold', ${String(WORD_SIMILARITY_THRESHOLD)}, true)`,
    );
    return fn(tx);
  });
}

export interface BookMatch {
  /** A subquery of the ids of the matching books, for `<book id> in (...)`. */
  ids: SQL;
  /** Best first: ISBN, a title starting with the text, the closest title or author, title, id. */
  order: SQL[];
}

/**
 * Books whose title or author looks like `text` (small typos, missing accents) or whose ISBN
 * starts with its digits. `text` is already trimmed and not blank; the `order` reads the
 * `books` columns, so the query must select from `books`. Run it inside
 * `withWordSimilarityThreshold`.
 */
export function bookMatch(text: string): BookMatch {
  const needle = folded(sql`${text}::text`);
  const prefix = likePrefix(text);
  const title = folded(books.title);
  const authorName = folded(authors.name);
  const isbn = Isbn13.prefixFrom(text);
  const isbnMatch = isbn ? isbnStartsWith(isbn) : null;
  const fuzzy = text.length >= TRIGRAM_MIN_LENGTH;

  // Short queries match the start of a title, or the start of any word of an author's name
  // (so "sa" finds "José Saramago").
  const authorPrefix = sql`${authorName} like ${prefix} or ${authorName} like '% ' || ${prefix}`;
  // One indexed lookup per branch (trigram GIN on titles and author names, btree on isbn13),
  // unioned into ids; a single OR across them would force a sequential scan of books.
  const branches: SQL[] = [
    sql`select ${books.id} from ${books}
        where ${fuzzy ? sql`${needle} <% ${title}` : sql`${title} like ${prefix}`}`,
    sql`select ${bookAuthors.bookId} from ${bookAuthors}
        join ${authors} on ${authors.id} = ${bookAuthors.authorId}
        where ${fuzzy ? sql`${needle} <% ${authorName}` : authorPrefix}`,
  ];
  if (isbnMatch) branches.push(sql`select ${books.id} from ${books} where ${isbnMatch}`);

  const order: SQL[] = [];
  if (isbnMatch) order.push(sql`(${isbnMatch}) is true desc`);
  order.push(sql`(${title} like ${prefix}) desc`);
  if (fuzzy) {
    order.push(sql`greatest(
      word_similarity(${needle}, ${title}),
      coalesce((select max(word_similarity(${needle}, ${authorName}))
        from ${bookAuthors} join ${authors} on ${authors.id} = ${bookAuthors.authorId}
        where ${bookAuthors.bookId} = ${books.id}), 0)
    ) desc`);
  }
  // The id keeps the order stable for editions with the same title.
  order.push(sql`${books.title} asc`, sql`${books.id} asc`);

  return { ids: sql.join(branches, sql` union `), order };
}
