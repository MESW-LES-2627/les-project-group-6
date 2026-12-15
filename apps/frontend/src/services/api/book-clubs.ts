// Book clubs: rounds, polls and the book page's clubs.
import type {
  BookClubDetail,
  GroupMember,
  GroupPrivacy,
  GroupStatus,
  GroupSummary,
  LeaderboardEntry,
  PastResult,
} from '@/types/groups';
import type { BookDetail } from '@/types/library';
import { formatLongDate, initialsOf } from '@/utils/groups';
import { getJson, id, sendJson } from './http';
import { type ApiBook, authorLine } from './library';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export type ApiRoundOutcome = 'active' | 'completed' | 'not-completed';

export interface ApiClubBook {
  id: string;
  title: string;
  authors: string[];
  pageCount: number | null;
  coverUrl: string | null;
}

export interface ApiRound {
  id: string;
  number: number;
  startDate: string;
  deadline: string;
  outcome: ApiRoundOutcome;
  finished: number;
  expected: number;
  daysLeft: number;
  book: ApiClubBook | null;
}

export interface ApiBookClub {
  id: string;
  name: string;
  description: string;
  adminId: string;
  privacy?: GroupPrivacy;
  members: { userId: string; role: 'admin' | 'member'; joinedAt: string }[];
  round: ApiRound;
  createdAt: string;
  /** The group's uploaded cover (#217); null shows the default cover. */
  coverUrl?: string | null;
}

export interface ApiClubStanding {
  userId: string;
  displayName: string;
  username: string;
  /** Profile picture (F-PROF-01); null shows the initials. */
  photoUrl?: string | null;
  role: string;
  minutes: number;
  currentPage: number;
  percent: number;
  finished: boolean;
}

export interface ApiPoll {
  id: string;
  status: 'open' | 'closed';
  closesAt: string;
  anonymous: boolean;
  proposals: {
    id: string;
    bookId: string;
    title: string;
    authors: string[];
    proposedBy: { userId: string; displayName: string } | null;
    votes: number;
  }[];
  yourVote: string | null;
  voted: number;
  total: number;
}

export interface ApiBookClubDetail extends ApiBookClub {
  standings: ApiClubStanding[];
  history: ApiRound[];
  poll: ApiPoll | null;
}

export interface CreateBookClubPayload {
  name: string;
  description?: string;
  bookId: string;
  deadline: string;
  privacy?: GroupPrivacy;
}

const OUTCOME_LABELS: Record<ApiRoundOutcome, string> = {
  active: 'Active',
  completed: 'Completed',
  'not-completed': 'Not completed',
};

function clubStatus(round: ApiRound): GroupStatus {
  return round.outcome === 'active' ? 'active' : 'completed';
}

export function mapApiClubToSummary(club: ApiBookClub): GroupSummary {
  const { round } = club;
  const title = round.book?.title ?? 'the club book';
  const total = round.expected || club.members.length;
  return {
    id: club.id,
    name: club.name,
    kind: 'book-club',
    status: clubStatus(round),
    privacy: club.privacy ?? 'invite-only',
    headline: `${round.finished} of ${total} finished`,
    progress: total ? Math.round((round.finished / total) * 100) : 0,
    detail:
      round.outcome === 'active'
        ? `Reading ${title} · ${round.daysLeft} ${round.daysLeft === 1 ? 'day' : 'days'} left`
        : `Round ${round.number} ${OUTCOME_LABELS[round.outcome].toLowerCase()} · ${title}`,
    meta: `Deadline ${formatLongDate(round.deadline)} · Every member must finish`,
    memberInitials: [],
    memberCount: club.members.length,
    coverUrl: club.coverUrl ?? null,
    book: round.book
      ? {
          title: round.book.title,
          author: authorLine(round.book.authors),
          cover: round.book.coverUrl ?? '',
        }
      : undefined,
  };
}

function closesLabel(iso: string): string {
  const date = new Date(iso);
  return `${formatLongDate(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`).replace(/ \d{4}$/, '')} at ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Builds the club page from the API; `meId` is the reader viewing it. */
export function mapApiClubToDetail(club: ApiBookClubDetail, meId: string): BookClubDetail {
  const { round } = club;
  const book = round.book;
  const pages = book?.pageCount ?? 0;
  const admin = club.standings.find((s) => s.userId === club.adminId);
  const members: GroupMember[] = club.standings.map((s) => ({
    id: s.userId,
    name: s.displayName,
    initials: initialsOf(s.displayName),
    handle: s.username,
    photoUrl: s.photoUrl ?? null,
  }));
  const leaderboard: LeaderboardEntry[] = club.standings.map((s, i) => ({
    member: members[i]!,
    rank: i + 1,
    score: `${s.minutes} min`,
    note: s.finished ? 'Finished' : `${s.percent}% · In progress`,
    progress: s.percent,
    finished: s.finished,
  }));
  const me = club.standings.find((s) => s.userId === meId);
  const history: PastResult[] = club.history
    .slice(0, -1)
    .reverse()
    .map((r) => ({
      label: `Round ${r.number} · ${OUTCOME_LABELS[r.outcome]}`,
      summary: `${r.book?.title ?? 'Unknown book'} · ${r.finished} of ${r.expected} finished`,
      note: `${formatLongDate(r.startDate)} to ${formatLongDate(r.deadline)}`,
    }));
  const poll = club.poll;

  return {
    id: club.id,
    name: club.name,
    coverUrl: club.coverUrl ?? null,
    privacy: club.privacy ?? 'invite-only',
    title: club.name,
    subtitle:
      club.description ||
      (book
        ? `Round ${round.number}: ${book.title}${book.authors.length ? ` by ${authorLine(book.authors)}` : ''}.`
        : ''),
    round: {
      label: `Round ${round.number} · ${OUTCOME_LABELS[round.outcome]}`,
      book: {
        id: book?.id ?? '',
        title: book?.title ?? 'Unknown book',
        author: authorLine(book?.authors),
        pages,
        cover: book?.coverUrl ?? '',
      },
    },
    finished: { count: round.finished, total: round.expected },
    deadline: formatLongDate(round.deadline),
    daysLeft:
      round.outcome === 'active'
        ? `${round.daysLeft} ${round.daysLeft === 1 ? 'day' : 'days'} to turn the last page`
        : `Round ${OUTCOME_LABELS[round.outcome].toLowerCase()}`,
    yourProgress: { page: me?.finished ? pages : (me?.currentPage ?? 0), pages },
    leaderboard,
    messages: [],
    voting: poll
      ? {
          status: poll.status,
          closes: closesLabel(poll.closesAt),
          options: poll.proposals.map((p) => ({
            id: p.id,
            title: p.title,
            author: p.proposedBy
              ? `Proposed by ${p.proposedBy.displayName}`
              : authorLine(p.authors),
            votes: p.votes,
          })),
          yourVote: poll.yourVote,
          voted: poll.voted,
          total: poll.total,
          anonymous: poll.anonymous,
        }
      : null,
    members,
    adminName: admin?.displayName ?? 'The admin',
    isAdmin: club.adminId === meId,
    roundOver: round.outcome !== 'active',
    history,
  };
}

/**
 * The book page's details from the catalogue book, with the reader's club when one of
 * their active rounds reads it.
 */
function moderationOf(book: ApiBook): BookDetail['moderation'] {
  if (!book.moderationStatus || book.moderationStatus === 'approved') return undefined;
  return book.moderationStatus === 'rejected'
    ? { state: 'rejected', reason: book.moderationReason ?? null }
    : { state: 'in-review' };
}

export function mapApiBookToDetail(book: ApiBook, clubs: readonly ApiBookClub[] = []): BookDetail {
  const club = clubs.find((c) => c.round.outcome === 'active' && c.round.book?.id === book.id);
  return {
    tagline: authorLine(book.authors),
    synopsis: book.description ?? '',
    edition: { isbn: book.isbn13, genres: book.genres ?? [], subjects: book.subjects ?? [] },
    genres: (book.genres ?? []).slice(0, 3),
    moderation: moderationOf(book),
    club: club
      ? {
          groupId: club.id,
          name: club.name,
          roundLabel: `Round ${club.round.number}`,
          memberCount: club.members.length,
          deadlineLabel: formatLongDate(club.round.deadline),
        }
      : undefined,
  };
}

export async function createBookClub(payload: CreateBookClubPayload): Promise<ApiBookClub> {
  return sendJson('POST', '/groups/book-clubs', payload, 'Failed to create club');
}

export async function getBookClub(groupId: string): Promise<ApiBookClubDetail> {
  return getJson(`/groups/book-clubs/${id(groupId)}`, 'Failed to load club');
}

export async function getUserBookClubs(): Promise<ApiBookClub[]> {
  return getJson('/me/book-clubs', 'Failed to load book clubs');
}

export async function startNextRound(
  groupId: string,
  payload: { bookId: string; deadline: string },
): Promise<ApiBookClub> {
  return sendJson(
    'POST',
    `/groups/book-clubs/${id(groupId)}/rounds`,
    payload,
    'Failed to start the round',
  );
}

export async function openPoll(
  groupId: string,
  payload: { closesAt: string; anonymous: boolean },
): Promise<ApiPoll> {
  return sendJson(
    'POST',
    `/groups/book-clubs/${id(groupId)}/poll`,
    payload,
    'Failed to open the vote',
  );
}

export async function proposeBook(groupId: string, bookId: string): Promise<ApiPoll> {
  return sendJson(
    'POST',
    `/groups/book-clubs/${id(groupId)}/poll/proposals`,
    { bookId },
    'Failed to propose',
  );
}

export async function voteForProposal(groupId: string, proposalId: string): Promise<ApiPoll> {
  return sendJson(
    'PUT',
    `/groups/book-clubs/${id(groupId)}/poll/vote`,
    { proposalId },
    'Failed to vote',
  );
}
