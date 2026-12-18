// Timed reading sessions and personal reading statistics (F-READ-01, F-READ-02, F-GRP-04).
import { JSON_HEADERS, apiFetch, ensureOk, errorMessage } from './http';

export interface ApiReadingSession {
  id: string;
  userId: string;
  bookId: string;
  startedAt: string;
  endedAt: string | null;
  /** Seconds measured by the server; while running, the time elapsed so far. */
  elapsedSeconds: number;
  countedMinutes: number;
  /** The page the session started on; null for sessions from before it was recorded. */
  startPage?: number | null;
  /** End page minus start page, saved when the session finished. */
  pagesRead?: number;
}

export interface ApiReadingSpeed {
  /** Full-precision ratio, null until the reader has enough eligible sessions. */
  pagesPerMinute: number | null;
  /** Ratio rounded by the backend for display. */
  displayPagesPerMinute: number | null;
  eligibleSessions: number;
  additionalSessionsRequired: number;
}

export interface ApiReadingStats {
  totalMinutes: number;
  sessionsCount: number;
  readingSpeed: ApiReadingSpeed;
}

/** Starts the timer on a book, or resumes the session already running on it. */
export async function startReadingSession(bookId: string): Promise<ApiReadingSession> {
  const response = await apiFetch('/reading-sessions', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ bookId }),
  });

  if (!response.ok) {
    throw new Error(
      await errorMessage(response, `Failed to start session: HTTP ${response.status}`),
    );
  }

  return response.json() as Promise<ApiReadingSession>;
}

/**
 * Stops the timer; the server decides how many minutes the session counts. With
 * `endPage`, the page the reader stopped on, it also records the pages read.
 */
export async function finishReadingSession(
  sessionId: string,
  endPage?: number,
): Promise<ApiReadingSession> {
  const response = await apiFetch(`/reading-sessions/${encodeURIComponent(sessionId)}/finish`, {
    method: 'PATCH',
    ...(endPage === undefined ? {} : { headers: JSON_HEADERS, body: JSON.stringify({ endPage }) }),
  });

  if (!response.ok) {
    throw new Error(
      await errorMessage(response, `Failed to finish session: HTTP ${response.status}`),
    );
  }

  return response.json() as Promise<ApiReadingSession>;
}

export async function getReadingStats(): Promise<ApiReadingStats> {
  const response = await apiFetch('/me/reading-stats', { cache: 'no-store' });

  if (!response.ok) {
    throw new Error(`Failed to load reading stats: HTTP ${response.status}`);
  }

  return response.json() as Promise<ApiReadingStats>;
}

/** The reader's running session, or null when none is running (the API answers 204). */
export async function getActiveReadingSession(): Promise<ApiReadingSession | null> {
  const response = await ensureOk(
    await apiFetch('/me/reading-sessions/active'),
    'Failed to load your reading session',
  );
  if (response.status === 204) return null;
  return response.json() as Promise<ApiReadingSession>;
}

/** Discards a running session started by mistake; no minutes are saved. */
export async function cancelReadingSession(sessionId: string): Promise<void> {
  const response = await apiFetch(`/reading-sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });

  if (!response.ok) {
    throw new Error(
      await errorMessage(response, `Failed to cancel session: HTTP ${response.status}`),
    );
  }
}
