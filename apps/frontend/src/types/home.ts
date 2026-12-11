// ---------------------------------------------------------------------------
// Sections served by the API
// ---------------------------------------------------------------------------

/** The book on the reader's bedside: the running session's book, else the latest in progress. */
export interface BedsideBook {
  id: string;
  title: string;
  author: string;
  cover: string;
  pages: number;
  currentPage: number;
  /** The book club whose active round reads this book, if any. */
  club: string | null;
  /** True when a reading session is running on this book. */
  sessionRunning: boolean;
}

/** The reader's running reading session, as the Home session card shows it (#226). */
export interface HomeSession {
  bookId: string;
  title: string;
  author: string;
  cover: string;
  /** Seconds the server had counted when Home loaded; the card keeps counting from here. */
  elapsedSeconds: number;
}

/** One of the reader's active challenges, with their standing. */
export interface ChallengeSummary {
  id: string;
  name: string;
  /** The reader's rank (ties share it); null when they have no standing yet. */
  rank: number | null;
  /** For example "420 min", or "—" while the metric is not tracked. */
  score: string;
  readers: number;
  daysLeft: number;
  /** How far through the challenge period we are, 0–100. */
  progress: number;
}

/** One of the reader's book clubs with an active round. */
export interface ClubSummary {
  id: string;
  name: string;
  bookTitle: string;
  cover: string;
  finished: number;
  total: number;
  deadline: string;
}

/** A pending friend request addressed to the reader. */
export interface HomeFriendRequest {
  id: string;
  name: string;
  /** Who sent it, for the link to their profile; null when the account is gone */
  username: string | null;
}

/** A pending invite to a challenge or book club. */
export interface HomeInvitation {
  id: string;
  title: string;
  detail: string;
}

/** A friend with a running reading session (F-SOC-04). */
export interface ReadingFriend {
  userId: string;
  initials: string;
  name: string;
  username: string;
  photoUrl: string | null;
  bookId: string;
  book: string;
}

export interface TrendingBook {
  id: string;
  title: string;
  cover: string;
  note: string;
}

// ---------------------------------------------------------------------------
// Sections whose features are not built yet (mock data in src/mocks/home.ts)
// ---------------------------------------------------------------------------

export interface YearGoals {
  year: number;
  booksRead: number;
  booksGoal: number;
  minutesRead: number;
  minutesGoal: number;
  onSchedule: boolean;
}

export interface ActivityItem {
  id: string;
  initials: string;
  title: string;
  detail: string;
}

/** The home sections still on mock data until their features exist. */
export interface UnbuiltHomeSections {
  goals: YearGoals;
  activity: ActivityItem[];
}
