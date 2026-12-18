// Challenge groups, leaving a group, invites (any group) and reader-added books in a challenge (#178).
import type {
  ChallengeDetail,
  DiscoverableGroup,
  GroupPrivacy,
  GroupStatus,
  GroupSummary,
  LeaderboardEntry,
  WinMetric,
} from '@/types/groups';
import type { SessionGroup } from '@/types/session';
import { formatLongDate, formatPeriod, initialsOf } from '@/utils/groups';
import type { ApiBookClub } from './book-clubs';
import { JSON_HEADERS, apiFetch, ensureOk, errorMessage, getJson, id, sendJson } from './http';
import type { ApiGroupInvite, ApiPendingInvite } from './social';

export interface ApiChallengeGroup {
  id: string;
  name: string;
  description: string;
  adminId: string;
  privacy?: GroupPrivacy;
  status: GroupStatus;
  challenge: { startDate: string; endDate: string; winMetric: WinMetric; metricGoal: number };
  members: { userId: string; role: 'admin' | 'member'; joinedAt: string }[];
  createdAt: string;
  /** The group's uploaded cover (#217); null shows the default cover. */
  coverUrl?: string | null;
}

export interface ApiStanding {
  userId: string;
  displayName: string;
  username: string;
  /** Profile picture (F-PROF-01); null shows the initials. */
  photoUrl?: string | null;
  role: string;
  /** In the unit of the win metric; null when the server does not score the metric. */
  score: number | null;
  /** What the score was read in, highest first; `minutes` holds the metric's unit. */
  books: { bookId: string; title: string; coverUrl: string | null; minutes: number }[];
}

export interface ApiChallengeGroupDetail extends ApiChallengeGroup {
  standings: ApiStanding[];
}

/** A public group on the discovery list: the reader is not a member yet. */
export interface ApiDiscoverableGroup {
  id: string;
  name: string;
  description: string;
  kind: 'challenge' | 'book-club';
  coverUrl: string | null;
  memberCount: number;
  createdAt: string;
  challenge: {
    startDate: string;
    endDate: string;
    winMetric: WinMetric;
    metricGoal: number;
    status: GroupStatus;
  } | null;
  round: { number: number; startDate: string; deadline: string } | null;
}

export interface CreateChallengeGroupPayload {
  name: string;
  description?: string;
  startDate: string;
  durationDays: number;
  winMetric: WinMetric;
  privacy?: GroupPrivacy;
}

const METRIC_LABELS: Record<WinMetric, string> = {
  minutes: 'Minutes',
  pages: 'Pages',
  books: 'Books',
};

/** How each metric's score reads: singular and plural unit, and what it counts. */
const METRIC_UNITS: Record<WinMetric, { one: string; many: string; note: string }> = {
  minutes: { one: 'min', many: 'min', note: 'Completed session time only' },
  pages: { one: 'page', many: 'pages', note: 'Pages recorded when a session stops' },
  books: { one: 'book', many: 'books', note: 'Books finished in the period' },
};

function withUnit(metric: WinMetric, value: number): string {
  const unit = METRIC_UNITS[metric];
  return `${value} ${value === 1 ? unit.one : unit.many}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function durationDays(group: ApiChallengeGroup): number {
  const { startDate, endDate } = group.challenge;
  return Math.round((Date.parse(endDate) - Date.parse(startDate)) / DAY_MS) + 1;
}

function daysLeftUntil(endDate: string, now: Date): number {
  const end = Date.parse(`${endDate}T23:59:59Z`);
  return Math.max(0, Math.ceil((end - now.getTime()) / DAY_MS));
}

function daysLeft(group: ApiChallengeGroup, now: Date): number {
  return daysLeftUntil(group.challenge.endDate, now);
}

function periodDays(startDate: string, endDate: string): number {
  return Math.round((Date.parse(endDate) - Date.parse(startDate)) / DAY_MS) + 1;
}

/** Turns a discoverable group from the API into the card's text lines. */
export function mapApiDiscoverableToCard(
  group: ApiDiscoverableGroup,
  now = new Date(),
): DiscoverableGroup {
  if (group.challenge) {
    const { startDate, endDate, winMetric, status } = group.challenge;
    const metric = METRIC_LABELS[winMetric].toLowerCase();
    const left = daysLeftUntil(endDate, now);
    return {
      id: group.id,
      name: group.name,
      kind: group.kind,
      memberCount: group.memberCount,
      coverUrl: group.coverUrl,
      dates: formatPeriod(startDate, periodDays(startDate, endDate)),
      detail:
        status === 'scheduled'
          ? `Starts ${formatLongDate(startDate)} · ${metric} challenge`
          : `${metric} challenge · ${left} ${left === 1 ? 'day' : 'days'} left`,
    };
  }
  const round = group.round;
  return {
    id: group.id,
    name: group.name,
    kind: group.kind,
    memberCount: group.memberCount,
    coverUrl: group.coverUrl,
    dates: round ? formatPeriod(round.startDate, periodDays(round.startDate, round.deadline)) : '',
    detail: round ? `Round ${round.number}` : 'Book club',
  };
}

export function mapApiGroupToSummary(group: ApiChallengeGroup, now = new Date()): GroupSummary {
  const days = durationDays(group);
  const left = daysLeft(group, now);
  const elapsed = group.status === 'active' ? days - left : group.status === 'completed' ? days : 0;
  const metric = METRIC_LABELS[group.challenge.winMetric].toLowerCase();

  return {
    id: group.id,
    name: group.name,
    kind: 'challenge',
    status: group.status,
    privacy: group.privacy ?? 'invite-only',
    headline: group.status === 'scheduled' ? 'Starts soon' : `${metric} challenge`,
    progress: Math.round((elapsed / days) * 100),
    detail:
      group.status === 'scheduled'
        ? `Starts ${group.challenge.startDate}`
        : group.status === 'active'
          ? `${left} ${left === 1 ? 'day' : 'days'} left`
          : 'Results are frozen',
    meta: `${formatPeriod(group.challenge.startDate, days)} · counted ${metric} · ${group.members.length} ${group.members.length === 1 ? 'member' : 'members'}`,
    memberInitials: [],
    memberCount: group.members.length,
    coverUrl: group.coverUrl ?? null,
  };
}

/**
 * The reader's groups that a session on this book counts towards: every active challenge
 * (any book counts) and the book clubs whose active round reads this book.
 */
export function sessionGroupsFor(
  bookId: string,
  challenges: readonly ApiChallengeGroup[],
  clubs: readonly ApiBookClub[],
): SessionGroup[] {
  const fromChallenges = challenges
    .filter((group) => group.status === 'active')
    .map((group) => ({
      id: group.id,
      name: group.name,
      description: `Any book · ${formatPeriod(group.challenge.startDate, durationDays(group))}`,
      note: `Counted ${METRIC_LABELS[group.challenge.winMetric].toLowerCase()} from finished sessions.`,
    }));
  const fromClubs = clubs
    .filter((club) => club.round.outcome === 'active' && club.round.book?.id === bookId)
    .map((club) => ({
      id: club.id,
      name: club.name,
      description: `Round ${club.round.number} · deadline ${formatLongDate(club.round.deadline)}`,
      note: 'Only time on the round book counts for this club.',
    }));
  return [...fromChallenges, ...fromClubs];
}

/** Builds the challenge page from the API; `meId` is the reader viewing it. */
export function mapApiGroupToChallengeDetail(
  group: ApiChallengeGroupDetail,
  meId: string,
  now = new Date(),
): ChallengeDetail {
  const days = durationDays(group);
  const left = daysLeft(group, now);
  const tracked = group.standings.every((s) => s.score !== null);
  const metric = group.challenge.winMetric;

  const members = group.standings.map((s) => ({
    id: s.userId,
    name: s.displayName,
    initials: initialsOf(s.displayName),
    handle: s.username,
    photoUrl: s.photoUrl ?? null,
  }));

  // Tied scores share a rank; the next distinct score gets the next rank.
  let rank = 0;
  let previous: number | null = null;
  const leaderboard: LeaderboardEntry[] = group.standings.map((s, i) => {
    if (s.score !== previous) rank += 1;
    previous = s.score;
    return {
      member: members[i]!,
      rank,
      score: tracked && s.score !== null ? withUnit(metric, s.score) : '—',
      note: s.role === 'admin' ? 'Admin' : 'Member',
      books: s.books.map((b) => ({
        bookId: b.bookId,
        title: b.title,
        coverUrl: b.coverUrl ?? null,
        score: withUnit(metric, b.minutes),
      })),
    };
  });

  const me = leaderboard.find((e) => e.member.id === meId);

  return {
    id: group.id,
    name: group.name,
    coverUrl: group.coverUrl ?? null,
    privacy: group.privacy ?? 'invite-only',
    tagline: group.description || 'Any book counts. Make time for the page.',
    metric: {
      label: METRIC_LABELS[metric],
      note: tracked ? METRIC_UNITS[metric].note : 'Scores for this metric are coming soon',
    },
    period: {
      label: formatPeriod(group.challenge.startDate, days),
      note: `${days} days · ends ${group.challenge.endDate}`,
    },
    standing: {
      label: me ? `#${me.rank} · ${me.score}` : '—',
      note: tracked ? 'Counted from finished reading sessions' : 'Not tracked yet',
    },
    remaining: {
      label: group.status === 'scheduled' ? 'Not started' : `${left} days`,
      note:
        group.status === 'completed'
          ? 'Completed · results frozen'
          : `${group.status[0]!.toUpperCase()}${group.status.slice(1)}`,
    },
    leaderboard,
    messages: [],
    members,
    history: [],
    rules: [{ label: 'Simple timer', on: true }],
    rulesNote:
      'Any catalogue book counts during the competition period; a book you added yourself counts only for you, once the admin allows it, and other members see only its title. Only reading done after you joined counts. Only finished reading sessions count; cancelled sessions never do.',
  };
}

export async function createChallengeGroup(
  payload: CreateChallengeGroupPayload,
): Promise<ApiChallengeGroup> {
  const response = await apiFetch('/groups/challenges', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(
      await errorMessage(response, `Failed to create group: HTTP ${response.status}`),
    );
  }

  return response.json() as Promise<ApiChallengeGroup>;
}

export async function getChallengeGroup(groupId: string): Promise<ApiChallengeGroupDetail> {
  const response = await apiFetch(`/groups/challenges/${encodeURIComponent(groupId)}`);

  if (!response.ok) {
    throw new Error(`Failed to load group: HTTP ${response.status}`);
  }

  return response.json() as Promise<ApiChallengeGroupDetail>;
}

export async function getUserGroups(): Promise<ApiChallengeGroup[]> {
  const response = await apiFetch('/me/groups');

  if (!response.ok) {
    throw new Error(`Failed to load groups: HTTP ${response.status}`);
  }

  return response.json() as Promise<ApiChallengeGroup[]>;
}

/** Public groups the reader is not a member of, optionally filtered by name. */
export async function getDiscoverableGroups(search = ''): Promise<ApiDiscoverableGroup[]> {
  const term = search.trim();
  const query = term ? `?q=${encodeURIComponent(term)}` : '';
  return getJson(`/groups/discover${query}`, 'Failed to load public groups');
}

/** A reader joins a public group (F-GRP-01). Invite-only groups answer 403. */
export async function joinGroup(groupId: string): Promise<void> {
  await ensureOk(
    await apiFetch(`/groups/${id(groupId)}/join`, { method: 'POST' }),
    'Failed to join the group',
  );
}

/** The reader leaves the group (F-GRP-01). The admin gets 409 while others remain. */
export async function leaveGroup(groupId: string): Promise<void> {
  await ensureOk(
    await apiFetch(`/groups/${id(groupId)}/members/me`, { method: 'DELETE' }),
    'Failed to leave the group',
  );
}

export async function inviteToGroup(groupId: string, inviteeId: string): Promise<ApiGroupInvite> {
  return sendJson('POST', `/groups/${id(groupId)}/invites`, { inviteeId }, 'Failed to invite');
}

/** The group's unanswered invites; only its admin may read them. */
export async function getGroupInvites(groupId: string): Promise<ApiGroupInvite[]> {
  return getJson(`/groups/${id(groupId)}/invites`, 'Failed to load group invites');
}

export async function getPendingInvites(): Promise<ApiPendingInvite[]> {
  return getJson('/me/group-invites', 'Failed to load invites');
}

export async function answerInvite(
  inviteId: string,
  answer: 'accept' | 'decline',
): Promise<ApiGroupInvite> {
  return sendJson('POST', `/group-invites/${id(inviteId)}/${answer}`, {}, `Failed to ${answer}`);
}

/** A reader-added book in a request: only what its reader typed in. */
export interface ApiRequestedBook {
  bookId: string;
  title: string;
  authors: string[];
  description: string | null;
}

export type ApiBookRequestStatus = 'requested' | 'approved' | 'rejected';

export interface ApiBookRequest {
  bookId: string;
  status: ApiBookRequestStatus;
}

/** One of the reader's own requests in a challenge, with where it stands. */
export interface ApiMyBookRequest {
  bookId: string;
  title: string;
  authors: string[];
  status: ApiBookRequestStatus;
}

/** The reader's added books they may still ask the challenge to count. */
export async function getRequestableBooks(groupId: string): Promise<ApiRequestedBook[]> {
  return getJson(`/groups/${id(groupId)}/book-requests/options`, 'Failed to load your books');
}

/** The reader's own requests in the challenge, newest first. */
export async function getMyBookRequests(groupId: string): Promise<ApiMyBookRequest[]> {
  return getJson(`/groups/${id(groupId)}/book-requests/mine`, 'Failed to load your requests');
}

export async function requestGroupBook(groupId: string, bookId: string): Promise<ApiBookRequest> {
  return sendJson(
    'POST',
    `/groups/${id(groupId)}/book-requests`,
    { bookId },
    'Failed to send the request',
  );
}

/** The requests waiting for an answer; only the admin may read them. */
export async function getBookRequests(groupId: string): Promise<ApiRequestedBook[]> {
  return getJson(`/groups/${id(groupId)}/book-requests`, 'Failed to load book requests');
}

export async function answerBookRequest(
  groupId: string,
  bookId: string,
  answer: 'approve' | 'reject',
): Promise<ApiBookRequest> {
  return sendJson(
    'POST',
    `/groups/${id(groupId)}/book-requests/${id(bookId)}/${answer}`,
    {},
    `Failed to ${answer} the request`,
  );
}
