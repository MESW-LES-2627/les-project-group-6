import type {
  CompletedSessionActivity,
  ReadingStats,
} from '../reading/session/reading-session-repository.js';

const MIN_ELIGIBLE_SESSIONS = 5;

export interface PersonalReadingStats extends ReadingStats {
  readingSpeed: {
    /** Full-precision ratio for further calculations. Null until five eligible sessions. */
    pagesPerMinute: number | null;
    /** The same ratio rounded to two decimal places. */
    displayPagesPerMinute: number | null;
    eligibleSessions: number;
    additionalSessionsRequired: number;
  };
}

/** Summarize the reader's saved completed sessions in a single pass. */
export function summarizePersonalReadingStats(
  sessions: readonly CompletedSessionActivity[],
): PersonalReadingStats {
  let totalMinutes = 0;
  let eligibleSessions = 0;
  let eligiblePages = 0;
  let eligibleMinutes = 0;
  for (const session of sessions) {
    totalMinutes += session.countedMinutes;
    if (session.pagesRead > 0 && session.countedMinutes > 0) {
      eligibleSessions++;
      eligiblePages += session.pagesRead;
      eligibleMinutes += session.countedMinutes;
    }
  }

  const additionalSessionsRequired = Math.max(0, MIN_ELIGIBLE_SESSIONS - eligibleSessions);
  const pagesPerMinute = additionalSessionsRequired === 0 ? eligiblePages / eligibleMinutes : null;
  return {
    totalMinutes,
    sessionsCount: sessions.length,
    readingSpeed: {
      pagesPerMinute,
      displayPagesPerMinute: pagesPerMinute === null ? null : Number(pagesPerMinute.toFixed(2)),
      eligibleSessions,
      additionalSessionsRequired,
    },
  };
}
