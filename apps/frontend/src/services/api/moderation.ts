// #180, #181: the platform admins' moderation queue of reader-added books.
import { getJson, id, sendJson } from './http';

/** Where a reader-added book stands. `approved` books are public and leave the queue. */
export type ModerationStatus =
  'pending-review' | 'flagged' | 'checks-passed' | 'approved' | 'rejected';

export interface ApiModerationItem {
  id: string;
  title: string;
  authors: string[];
  description: string | null;
  isbn13: string | null;
  pageCount: number | null;
  publishedYear: number | null;
  coverUrl: string | null;
  status: Extract<ModerationStatus, 'pending-review' | 'flagged' | 'checks-passed'>;
  /** Why an automatic check flagged the book; null otherwise. */
  reason: string | null;
  createdAt: string;
  /** Who added it; null when their account was deleted. */
  addedBy: { id: string; username: string; displayName: string } | null;
}

export interface ApiModerationDecision {
  id: string;
  status: ModerationStatus;
  reason: string | null;
}

/** Flagged books first, then checks passed, then pending review; oldest first. */
export async function getModerationQueue(): Promise<ApiModerationItem[]> {
  return getJson('/admin/books/moderation', 'Failed to load the moderation queue');
}

/** Makes the book public for every reader. */
export async function approveBook(bookId: string): Promise<ApiModerationDecision> {
  return sendJson('POST', `/admin/books/${id(bookId)}/approve`, {}, 'Failed to approve the book');
}

/** Keeps the book private to its creator, who sees the reason. */
export async function rejectBook(bookId: string, reason: string): Promise<ApiModerationDecision> {
  return sendJson(
    'POST',
    `/admin/books/${id(bookId)}/reject`,
    { reason },
    'Failed to reject the book',
  );
}
