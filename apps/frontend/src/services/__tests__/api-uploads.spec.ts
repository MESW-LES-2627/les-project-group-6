// @req F-GRP-01 F-GRP-02 F-BOOK-02
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/services/auth', () => ({
  authProvider: { accessToken: async () => null },
  isAuthConfigured: () => false,
}));

import * as api from '../api';

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
const ticket = { bucket: 'b', path: 'p/1.png', token: 't' };
const request = { contentType: 'image/png', size: 10 };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function lastCall() {
  const [url, init] = fetchMock.mock.lastCall!;
  return { url, method: init?.method, body: init?.body ? JSON.parse(init.body as string) : null };
}

beforeEach(() => {
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('upload tickets', () => {
  it('asks for a chat upload ticket', async () => {
    fetchMock.mockResolvedValue(json(ticket, 201));
    await expect(api.requestChatUpload('g 1', request)).resolves.toEqual(ticket);
    expect(lastCall()).toEqual({
      url: '/api/groups/g%201/chat/uploads',
      method: 'POST',
      body: request,
    });
  });

  it('asks for a group cover ticket', async () => {
    fetchMock.mockResolvedValue(json(ticket, 201));
    await expect(api.requestGroupCoverUpload('g1', request)).resolves.toEqual(ticket);
    expect(lastCall()).toEqual({
      url: '/api/groups/g1/cover/uploads',
      method: 'POST',
      body: request,
    });
  });

  it('asks for a book cover ticket', async () => {
    fetchMock.mockResolvedValue(json(ticket, 201));
    await expect(api.requestBookCoverUpload(request)).resolves.toEqual(ticket);
    expect(lastCall()).toEqual({ url: '/api/book/cover-uploads', method: 'POST', body: request });
  });

  it('shows the server message when the ticket is refused', async () => {
    fetchMock.mockResolvedValue(json({ error: 'Only the admin can change the cover' }, 403));
    await expect(api.requestGroupCoverUpload('g1', request)).rejects.toMatchObject({
      message: 'Only the admin can change the cover',
      status: 403,
    });
  });
});

describe('group cover', () => {
  it('saves the uploaded path and returns the cover link', async () => {
    fetchMock.mockResolvedValue(json({ coverUrl: 'https://cdn/c.png' }));
    await expect(api.setGroupCover('g1', 'p/1.png')).resolves.toBe('https://cdn/c.png');
    expect(lastCall()).toEqual({
      url: '/api/groups/g1/cover',
      method: 'PUT',
      body: { path: 'p/1.png' },
    });
  });

  it('rejects with 404 when the file was not uploaded', async () => {
    fetchMock.mockResolvedValue(json({ error: 'File not uploaded' }, 404));
    await expect(api.setGroupCover('g1', 'p/1.png')).rejects.toMatchObject({ status: 404 });
  });

  it('removes the cover', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await api.removeGroupCover('g1');
    expect(lastCall()).toEqual({ url: '/api/groups/g1/cover', method: 'DELETE', body: null });
  });
});

describe('payloads with pictures', () => {
  it('sends the image path with a chat message', async () => {
    fetchMock.mockResolvedValue(json({ id: 'm1' }, 201));
    await api.sendGroupMessage('g1', { clientId: 'c1', body: '', imagePath: 'g1/x.png' });
    expect(lastCall().body).toEqual({ clientId: 'c1', body: '', imagePath: 'g1/x.png' });
  });

  it('sends the cover path with a new book', async () => {
    fetchMock.mockResolvedValue(json({ id: 'b1' }, 201));
    await api.addBook({ title: 'Diary', coverPath: 'u1/cover.png' });
    expect(lastCall().body).toEqual({ title: 'Diary', coverPath: 'u1/cover.png' });
  });

  it('maps the group cover into summaries', () => {
    const group = {
      id: 'g1',
      name: 'Sprint',
      description: '',
      adminId: 'u1',
      status: 'active' as const,
      challenge: {
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        winMetric: 'minutes' as const,
        metricGoal: 0,
      },
      members: [],
      createdAt: '',
    };
    expect(api.mapApiGroupToSummary({ ...group, coverUrl: 'c.png' }).coverUrl).toBe('c.png');
    expect(api.mapApiGroupToSummary(group).coverUrl).toBeNull();
    expect(
      api.mapApiGroupToChallengeDetail({ ...group, coverUrl: 'c.png', standings: [] }, 'u1')
        .coverUrl,
    ).toBe('c.png');
  });
});
