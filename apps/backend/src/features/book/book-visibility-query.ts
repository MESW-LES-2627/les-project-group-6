import { sql, type SQL } from 'drizzle-orm';
import { books } from '../../database/schema.js';

// #178, #180: the one rule for who sees a book, in SQL. It matches `Book.isPublic`, so a
// query and the entity cannot disagree. Both read the `books` table of the outer query.

/** A catalogue book, or a reader-added book a platform admin approved: every reader sees it. */
export function publicBook(): SQL {
  return sql`(${books.isCommunityAdded} = false or ${books.moderationStatus} is not distinct from 'approved')`;
}

/** A reader-added book that is not approved: only the readers who have it see it. */
export function privateBook(): SQL {
  return sql`(${books.isCommunityAdded} = true and ${books.moderationStatus} is distinct from 'approved')`;
}
