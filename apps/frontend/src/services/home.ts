// Facade for the home page (F-HOME-01). The page shows data from six features (library,
// reading sessions, groups, book clubs, social, explore) and the streak; this module is
// the one place that knows which endpoints feed each section, in what order they are
// called and which failures can be ignored. Each method returns data ready to show, so
// HomeView only renders. It calls `@/services/api`, so tests that mock that module still
// control every request.
import {
  acceptFriendRequest,
  answerInvite,
  declineFriendRequest,
  getActiveReadingSession,
  getBook,
  getChallengeGroup,
  getExplore,
  getFriendRequests,
  getPendingInvites,
  getStreak,
  getUserBookClubs,
  getUserGroups,
  getUserLibrary,
  type ApiLibraryItem,
  type ApiReadingSession,
  type ApiStreak,
} from '@/services/api';
import type {
  BedsideBook,
  ChallengeSummary,
  ClubSummary,
  HomeFriendRequest,
  HomeInvitation,
  HomeSession,
  TrendingBook,
} from '@/types/home';
import {
  pickBedside,
  toChallengeSummary,
  toClubSummary,
  toFriendRequest,
  toHomeSession,
  toInvitation,
  toTrending,
} from '@/utils/home';

export interface HomeBedside {
  /** The book to show at the top of the page; null when there is nothing to suggest. */
  book: BedsideBook | null;
  activeSession: ApiReadingSession | null;
  libraryEmpty: boolean;
  /**
   * The running session's card (#226), or null when no session runs. It resolves after
   * the bedside, so the page does not wait when the book has to be fetched.
   */
  sessionCard: Promise<HomeSession> | null;
}

export interface HomeGroups {
  challenges: ChallengeSummary[];
  clubs: ClubSummary[];
}

export interface HomeRequests {
  friendRequests: HomeFriendRequest[];
  invitations: HomeInvitation[];
}

/** The book being read, the reader's session and whether the library is empty. */
async function bedside(): Promise<HomeBedside> {
  const [library, active, myClubs] = await Promise.all([
    getUserLibrary(),
    getActiveReadingSession(),
    // A club round only suggests a book; the bedside still shows without it.
    getUserBookClubs().catch(() => []),
  ]);
  return {
    book: pickBedside(library, active, myClubs),
    activeSession: active,
    libraryEmpty: library.length === 0,
    sessionCard: active ? sessionCardFor(active, library) : null,
  };
}

// A session can run on a book that is no longer on the shelf: fetch it then, and still
// show the card without details if that fails.
async function sessionCardFor(
  active: ApiReadingSession,
  library: readonly ApiLibraryItem[],
): Promise<HomeSession> {
  const shelved = library.find((item) => item.book.id === active.bookId)?.book;
  const book = shelved ?? (await getBook(active.bookId).catch(() => null));
  return toHomeSession(active, book);
}

/** The reader's running challenges (with their standings) and active book-club rounds. */
async function groups(meId: string, now = new Date()): Promise<HomeGroups> {
  const [myGroups, myClubs] = await Promise.all([getUserGroups(), getUserBookClubs()]);
  const running = myGroups.filter((group) => group.status === 'active');
  // The group list has no standings, so each running challenge is loaded on its own.
  const details = await Promise.all(running.map((group) => getChallengeGroup(group.id)));
  return {
    challenges: details.map((detail) => toChallengeSummary(detail, meId, now)),
    clubs: myClubs.filter((club) => club.round.outcome === 'active').map(toClubSummary),
  };
}

/** Friend requests and group invites to answer. Never fails: a failure shows nothing. */
async function requests(): Promise<HomeRequests> {
  const [incoming, invites] = await Promise.all([
    friendRequests().catch(() => []),
    invitations().catch(() => []),
  ]);
  return { friendRequests: incoming, invitations: invites };
}

async function friendRequests(): Promise<HomeFriendRequest[]> {
  return (await getFriendRequests()).map(toFriendRequest);
}

async function invitations(): Promise<HomeInvitation[]> {
  return (await getPendingInvites()).map(toInvitation);
}

/** The reader's streak and last days (#148). */
function streak(): Promise<ApiStreak> {
  return getStreak();
}

/** The top trending books. */
async function trending(): Promise<TrendingBook[]> {
  return toTrending(await getExplore());
}

/** Accepts or declines a friend request. */
async function answerFriendRequest(requestId: string, accept: boolean): Promise<void> {
  if (accept) await acceptFriendRequest(requestId);
  else await declineFriendRequest(requestId);
}

/** Accepts or declines a group invite. */
async function answerGroupInvite(inviteId: string, accept: boolean): Promise<void> {
  await answerInvite(inviteId, accept ? 'accept' : 'decline');
}

export const home = {
  bedside,
  groups,
  requests,
  friendRequests,
  invitations,
  streak,
  trending,
  answerFriendRequest,
  answerGroupInvite,
};
