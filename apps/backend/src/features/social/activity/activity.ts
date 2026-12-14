import { InvalidValueError } from '../../../utils/errors.js';

/**
 * Kinds of friend activity on the home feed (F-SOC-03). Each kind is derived from a table
 * that already records it; `badge-earned` is the next one, once badges exist.
 */
export type ActivityKind = 'review-added' | 'book-finished';

export interface ActivityActorView {
  id: string;
  username: string;
  displayName: string;
  photoUrl: string | null;
}

export interface ActivityBookView {
  id: string;
  title: string;
  coverUrl: string | null;
}

/** One event on the feed. `rating` is set for `review-added` only. */
export interface ActivityEventView {
  id: string;
  kind: ActivityKind;
  occurredAt: string;
  actor: ActivityActorView;
  book: ActivityBookView;
  rating: number | null;
}

export interface ActivityPage {
  events: ActivityEventView[];
  /** Pass back as `cursor` to load the next (older) page; null on the last page. */
  nextCursor: string | null;
}

/**
 * Value object: the position after the last event of a page (keyset pagination). Events are
 * ordered by (occurredAt, id) descending, so the next page starts strictly below this pair.
 * `occurredAt` keeps the database's text form so microseconds survive the round trip.
 */
export class FeedCursor {
  private constructor(
    readonly occurredAt: string,
    readonly eventId: string,
  ) {}

  static after(occurredAt: string, eventId: string): FeedCursor {
    return new FeedCursor(occurredAt, eventId);
  }

  static decode(raw: unknown): FeedCursor {
    if (typeof raw !== 'string' || raw.length === 0) throw new InvalidValueError('Invalid cursor');
    let parsed: unknown;
    try {
      parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    } catch {
      throw new InvalidValueError('Invalid cursor');
    }
    const [occurredAt, eventId] = Array.isArray(parsed) ? parsed : [];
    if (
      typeof occurredAt !== 'string' ||
      typeof eventId !== 'string' ||
      Number.isNaN(Date.parse(occurredAt)) ||
      !/^(review-added|book-finished):[0-9a-f-]{36}$/i.test(eventId)
    ) {
      throw new InvalidValueError('Invalid cursor');
    }
    return new FeedCursor(occurredAt, eventId);
  }

  encode(): string {
    return Buffer.from(JSON.stringify([this.occurredAt, this.eventId]), 'utf8').toString(
      'base64url',
    );
  }
}

export const DEFAULT_FEED_PAGE = 10;
export const MAX_FEED_PAGE = 50;

/** Page size from the query string: a whole number from 1 to 50, 10 when absent. */
export function feedPageSize(raw: unknown): number {
  if (raw === undefined || raw === '') return DEFAULT_FEED_PAGE;
  const size = Number(raw);
  if (!Number.isInteger(size) || size < 1 || size > MAX_FEED_PAGE) {
    throw new InvalidValueError(`limit must be a whole number from 1 to ${MAX_FEED_PAGE}`);
  }
  return size;
}
