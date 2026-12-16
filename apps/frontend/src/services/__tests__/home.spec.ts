// @req F-HOME-01
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  ApiBook,
  ApiBookClub,
  ApiChallengeGroup,
  ApiChallengeGroupDetail,
  ApiIncomingRequest,
  ApiLibraryItem,
  ApiPendingInvite,
  ApiReadingSession,
} from '@/services/api';
import { home } from '../home';

const api = vi.hoisted(() => ({
  getUserLibrary: vi.fn<() => Promise<ApiLibraryItem[]>>(),
  getActiveReadingSession: vi.fn<() => Promise<ApiReadingSession | null>>(),
  getBook: vi.fn<(id: string) => Promise<ApiBook>>(),
  getUserBookClubs: vi.fn<() => Promise<ApiBookClub[]>>(),
  getUserGroups: vi.fn<() => Promise<ApiChallengeGroup[]>>(),
  getChallengeGroup: vi.fn<(id: string) => Promise<ApiChallengeGroupDetail>>(),
  getFriendRequests: vi.fn<() => Promise<ApiIncomingRequest[]>>(),
  getPendingInvites: vi.fn<() => Promise<ApiPendingInvite[]>>(),
  acceptFriendRequest: vi.fn<(id: string) => Promise<unknown>>(),
  declineFriendRequest: vi.fn<(id: string) => Promise<void>>(),
  answerInvite: vi.fn<(id: string, answer: 'accept' | 'decline') => Promise<unknown>>(),
}));
vi.mock('@/services/api', async (original) => ({
  ...(await original<typeof import('@/services/api')>()),
  ...api,
}));

const BOOK: ApiBook = {
  id: 'emma',
  title: 'Emma',
  authors: ['Jane Austen'],
  description: null,
  isbn13: null,
  pageCount: 474,
  coverUrl: null,
};

const EMMA: ApiLibraryItem = {
  id: 'li-emma',
  book: BOOK,
  status: 'in-progress',
  currentPage: 120,
  updatedAt: '2026-12-10T10:00:00Z',
};

const SESSION_ON = (bookId: string): ApiReadingSession => ({
  id: 's1',
  userId: 'me',
  bookId,
  startedAt: '2026-12-15T09:00:00Z',
  endedAt: null,
  elapsedSeconds: 600,
  countedMinutes: 10,
});

const SPRINT: ApiChallengeGroupDetail = {
  id: 'sprint',
  name: 'December Sprint',
  description: '',
  adminId: 'me',
  status: 'active',
  challenge: {
    startDate: '2026-12-01',
    endDate: '2099-12-31',
    winMetric: 'minutes',
    metricGoal: 0,
  },
  members: [{ userId: 'me', role: 'admin', joinedAt: '2026-12-01T00:00:00Z' }],
  createdAt: '2026-12-01T00:00:00Z',
  standings: [
    { userId: 'me', displayName: 'Me', username: 'me', role: 'admin', score: 60, books: [] },
  ],
};

const club = (id: string, outcome: ApiBookClub['round']['outcome']): ApiBookClub => ({
  id,
  name: id,
  description: '',
  adminId: 'maya',
  members: [],
  round: {
    id: `${id}-r1`,
    number: 1,
    startDate: '2026-12-01',
    deadline: '2026-12-31',
    outcome,
    finished: 0,
    expected: 3,
    daysLeft: 16,
    book: { id: 'emma', title: 'Emma', authors: ['Jane Austen'], pageCount: 474, coverUrl: null },
  },
  createdAt: '2026-12-01T00:00:00Z',
});

beforeEach(() => {
  api.getUserLibrary.mockResolvedValue([EMMA]);
  api.getActiveReadingSession.mockResolvedValue(null);
  api.getUserBookClubs.mockResolvedValue([]);
  api.getBook.mockResolvedValue({ ...BOOK, id: 'dune', title: 'Dune' });
  api.getUserGroups.mockResolvedValue([]);
  api.getChallengeGroup.mockResolvedValue(SPRINT);
  api.getFriendRequests.mockResolvedValue([]);
  api.getPendingInvites.mockResolvedValue([]);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('home facade: bedside', () => {
  it('shows the book in progress and no session card when nothing is running', async () => {
    const result = await home.bedside();

    expect(result.book?.id).toBe('emma');
    expect(result.libraryEmpty).toBe(false);
    expect(result.sessionCard).toBeNull();
  });

  it('still shows the bedside when the book clubs cannot be loaded', async () => {
    api.getUserBookClubs.mockRejectedValue(new Error('down'));

    await expect(home.bedside()).resolves.toMatchObject({ libraryEmpty: false });
  });

  it('uses the shelved book for the session card without fetching it', async () => {
    api.getActiveReadingSession.mockResolvedValue(SESSION_ON('emma'));

    const card = await (await home.bedside()).sessionCard;

    expect(card?.title).toBe('Emma');
    expect(api.getBook).not.toHaveBeenCalled();
  });

  it('fetches the session book when it is no longer on the shelf', async () => {
    api.getActiveReadingSession.mockResolvedValue(SESSION_ON('dune'));

    const card = await (await home.bedside()).sessionCard;

    expect(api.getBook).toHaveBeenCalledWith('dune');
    expect(card?.title).toBe('Dune');
  });

  it('keeps the session card when the book cannot be fetched', async () => {
    api.getActiveReadingSession.mockResolvedValue(SESSION_ON('dune'));
    api.getBook.mockRejectedValue(new Error('gone'));

    const card = await (await home.bedside()).sessionCard;

    expect(card).toMatchObject({ bookId: 'dune', title: 'Your current book' });
  });
});

describe('home facade: groups', () => {
  it('loads the standings of running challenges only, and active club rounds', async () => {
    api.getUserGroups.mockResolvedValue([SPRINT, { ...SPRINT, id: 'old', status: 'completed' }]);
    api.getUserBookClubs.mockResolvedValue([club('classics', 'active'), club('done', 'completed')]);

    const result = await home.groups('me');

    expect(api.getChallengeGroup).toHaveBeenCalledTimes(1);
    expect(api.getChallengeGroup).toHaveBeenCalledWith('sprint');
    expect(result.challenges.map((c) => c.id)).toEqual(['sprint']);
    expect(result.clubs.map((c) => c.id)).toEqual(['classics']);
  });
});

describe('home facade: requests and answers', () => {
  it('shows nothing to answer when the requests cannot be loaded', async () => {
    api.getFriendRequests.mockRejectedValue(new Error('down'));
    api.getPendingInvites.mockRejectedValue(new Error('down'));

    await expect(home.requests()).resolves.toEqual({ friendRequests: [], invitations: [] });
  });

  it('accepts or declines a friend request with the matching endpoint', async () => {
    await home.answerFriendRequest('fr1', true);
    await home.answerFriendRequest('fr2', false);

    expect(api.acceptFriendRequest).toHaveBeenCalledWith('fr1');
    expect(api.declineFriendRequest).toHaveBeenCalledWith('fr2');
  });

  it('answers a group invite', async () => {
    await home.answerGroupInvite('inv1', false);

    expect(api.answerInvite).toHaveBeenCalledWith('inv1', 'decline');
  });
});
