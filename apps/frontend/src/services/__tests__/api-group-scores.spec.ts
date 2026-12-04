// @req F-GRP-04 F-GRP-03 F-BOOK-02
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/services/auth', () => ({
  authProvider: { accessToken: async () => null },
  isAuthConfigured: () => false,
}));

import * as api from '../api';
import type { ApiChallengeGroupDetail, ApiStanding } from '../api';
import type { WinMetric } from '@/types/groups';

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('finishReadingSession', () => {
  it('sends the end page as JSON', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ id: 's1', pagesRead: 30 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(api.finishReadingSession('s1', 120)).resolves.toMatchObject({ pagesRead: 30 });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/reading-sessions/s1/finish');
    expect(init!.method).toBe('PATCH');
    expect(new Headers(init!.headers).get('Content-Type')).toBe('application/json');
    expect(JSON.parse(init!.body as string)).toEqual({ endPage: 120 });
  });

  it('sends no body without an end page', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    await api.finishReadingSession('s1');
    expect(fetchMock.mock.calls[0]![1]!.body).toBeUndefined();
  });
});

describe('challenge scores per metric', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const standing = (userId: string, score: number, books: ApiStanding['books']): ApiStanding => ({
    userId,
    displayName: userId.toUpperCase(),
    username: userId,
    role: 'member',
    score,
    books,
  });
  const detail = (winMetric: WinMetric, standings: ApiStanding[]): ApiChallengeGroupDetail => ({
    id: 'g1',
    name: 'November',
    description: '',
    adminId: 'ana',
    status: 'active',
    challenge: { startDate: '2026-11-01', endDate: '2026-11-30', winMetric, metricGoal: 0 },
    members: [],
    createdAt: '2026-11-01T00:00:00Z',
    standings,
  });

  it('maps book IDs and nullable covers while formatting page scores', () => {
    const emmaCover = 'https://covers.example.com/emma.jpg';
    const page = api.mapApiGroupToChallengeDetail(
      detail('pages', [
        standing('ana', 120, [
          { bookId: 'b1', title: 'Emma', coverUrl: emmaCover, minutes: 119 },
          { bookId: 'b2', title: 'The Lost Notebook', coverUrl: null, minutes: 1 },
        ]),
      ]),
      'ana',
      now,
    );

    expect(page.leaderboard[0]!.score).toBe('120 pages');
    expect(page.leaderboard[0]!.books).toEqual([
      { bookId: 'b1', title: 'Emma', coverUrl: emmaCover, score: '119 pages' },
      { bookId: 'b2', title: 'The Lost Notebook', coverUrl: null, score: '1 page' },
    ]);
    expect(page.metric).toEqual({ label: 'Pages', note: 'Pages recorded when a session stops' });
    expect(page.standing.label).toBe('#1 · 120 pages');
  });

  it('shows books finished with their unit', () => {
    const page = api.mapApiGroupToChallengeDetail(
      detail('books', [
        standing('ana', 2, [
          { bookId: 'b1', title: 'Dune', coverUrl: null, minutes: 1 },
          { bookId: 'b2', title: 'Emma', coverUrl: null, minutes: 1 },
        ]),
        standing('ben', 1, [{ bookId: 'b1', title: 'Dune', coverUrl: null, minutes: 1 }]),
      ]),
      'ben',
      now,
    );

    expect(page.leaderboard.map((e) => e.score)).toEqual(['2 books', '1 book']);
    expect(page.leaderboard[1]!.books).toEqual([
      { bookId: 'b1', title: 'Dune', coverUrl: null, score: '1 book' },
    ]);
    expect(page.metric.note).toBe('Books finished in the period');
  });

  it('says that only reading after joining counts', () => {
    const page = api.mapApiGroupToChallengeDetail(detail('minutes', []), 'ana', now);
    expect(page.rulesNote).toContain('Only reading done after you joined counts');
  });
});
