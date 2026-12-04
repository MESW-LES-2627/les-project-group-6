// @req F-READ-01 F-GRP-04
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMemoryHistory, createRouter } from 'vue-router';

import type { ApiBook, ApiReadingSession } from '@/services/api';
import ActiveSessionView from '../ActiveSessionView.vue';

const BOOK_ID = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a01';
const SESSION_ID = 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a01';

// A fake server: it keeps one running session per reader, as the backend does,
// so mounting the view again behaves like a page reload.
const server = vi.hoisted(() => ({
  session: null as ApiReadingSession | null,
  elapsedSeconds: 0,
}));

const api = vi.hoisted(() => ({
  getActiveReadingSession: vi.fn<() => Promise<import('@/services/api').ApiReadingSession | null>>(
    async () => null,
  ),
  getUserLibrary: vi.fn<() => Promise<unknown[]>>(),
  getUserGroups: vi.fn<() => Promise<unknown[]>>(),
  getUserBookClubs: vi.fn<() => Promise<unknown[]>>(),
  getBook: vi.fn<(bookId: string) => Promise<ApiBook>>(),
  startReadingSession: vi.fn<(bookId: string) => Promise<ApiReadingSession>>(),
  finishReadingSession:
    vi.fn<(sessionId: string, endPage?: number) => Promise<ApiReadingSession>>(),
  cancelReadingSession: vi.fn<(sessionId: string) => Promise<void>>(),
}));

vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  ...api,
}));

const book: ApiBook = {
  id: BOOK_ID,
  title: 'Emma',
  authors: [],
  description: null,
  isbn13: null,
  pageCount: 474,
  coverUrl: null,
};

// Stub pages: finishing or cancelling navigates away, and the app router would
// lazy-load real views after the test file is torn down.
const Stub = { template: '<div />' };
const router = createRouter({
  history: createMemoryHistory(),
  routes: ['library', 'book-detail', 'profile', 'active-session'].map((name) => ({
    name,
    path:
      name === 'book-detail'
        ? '/library/:bookId'
        : name === 'active-session'
          ? '/session/:bookId'
          : `/${name}`,
    component: Stub,
  })),
});

function mountView() {
  return mount(ActiveSessionView, {
    props: { bookId: BOOK_ID },
    global: { plugins: [router] },
  });
}

describe('ActiveSessionView with a server session', () => {
  beforeEach(() => {
    api.getActiveReadingSession.mockImplementation(async () =>
      server.session ? { ...server.session, elapsedSeconds: server.elapsedSeconds } : null,
    );
    server.session = null;
    server.elapsedSeconds = 0;
    // Not in the library yet: the book comes from the catalogue.
    api.getUserLibrary.mockResolvedValue([]);
    api.getUserGroups.mockResolvedValue([]);
    api.getUserBookClubs.mockResolvedValue([]);
    api.getBook.mockResolvedValue(book);
    api.startReadingSession.mockImplementation(async (bookId: string) => {
      server.session ??= {
        id: SESSION_ID,
        userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        bookId,
        startedAt: '2026-10-31T10:00:00.000Z',
        endedAt: null,
        elapsedSeconds: 0,
        countedMinutes: 0,
      };
      return { ...server.session, elapsedSeconds: server.elapsedSeconds };
    });
    api.finishReadingSession.mockImplementation(async () => ({
      ...server.session!,
      endedAt: '2026-11-19T11:05:00.000Z',
      elapsedSeconds: 65 * 60 + 12,
      countedMinutes: 65,
    }));
    api.cancelReadingSession.mockResolvedValue(undefined);
    // Stopping on the start page asks first; these tests confirm unless they say otherwise.
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('starts a session on the server when the page opens', async () => {
    const wrapper = mountView();
    await flushPromises();

    expect(api.startReadingSession).toHaveBeenCalledWith(BOOK_ID);
    expect(wrapper.get('.timer-time').text()).toBe('00:00:00');
    wrapper.unmount();
  });

  it('reuses the same session after a page reload, with the server elapsed time', async () => {
    const first = mountView();
    await flushPromises();
    first.unmount();

    server.elapsedSeconds = 12 * 60 + 5;
    const reloaded = mountView();
    await flushPromises();

    expect(api.startReadingSession).toHaveBeenCalledTimes(1);
    expect(reloaded.get('.timer-time').text()).toBe('00:12:05');

    await reloaded.get('.timer-button--stop').trigger('click');
    await flushPromises();
    expect(api.finishReadingSession).toHaveBeenCalledWith(SESSION_ID, 0);
    await reloaded.get('.summary-done').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('profile');
    reloaded.unmount();
  });

  it('opens an already running session without sending a start request', async () => {
    server.session = {
      id: SESSION_ID,
      userId: 'reader',
      bookId: BOOK_ID,
      startedAt: '2026-11-27T09:00:00Z',
      endedAt: null,
      elapsedSeconds: 0,
      countedMinutes: 0,
    };
    server.elapsedSeconds = 125;
    const wrapper = mountView();
    await flushPromises();
    expect(api.startReadingSession).not.toHaveBeenCalled();
    expect(wrapper.get('.timer-time').text()).toBe('00:02:05');
    await wrapper.get('.timer-button--stop').trigger('click');
    await flushPromises();
    expect(api.finishReadingSession).toHaveBeenCalledWith(SESSION_ID, 0);
    wrapper.unmount();
  });

  it('opens the running book even when the URL points at another book', async () => {
    const runningBookId = 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a02';
    server.session = {
      id: SESSION_ID,
      userId: 'reader',
      bookId: runningBookId,
      startedAt: '2026-11-27T09:00:00Z',
      endedAt: null,
      elapsedSeconds: 0,
      countedMinutes: 0,
    };
    api.getBook.mockResolvedValue({ ...book, id: runningBookId, title: 'Dune' });
    const wrapper = mountView();
    await flushPromises();
    expect(api.getBook).toHaveBeenCalledWith(runningBookId);
    expect(api.startReadingSession).not.toHaveBeenCalled();
    expect(wrapper.get('.session-book-title').text()).toBe('Dune');
    expect(router.currentRoute.value.path).toBe(`/session/${runningBookId}`);
    wrapper.unmount();
  });

  it('does not attempt a start when it cannot check the existing session', async () => {
    api.getActiveReadingSession.mockRejectedValue(new Error('Could not check the running session'));
    const wrapper = mountView();
    await flushPromises();
    expect(api.startReadingSession).not.toHaveBeenCalled();
    expect(wrapper.get('[role="alert"]').text()).toContain('Could not check the running session');
    wrapper.unmount();
  });

  it('shows a summary of the finished session before leaving', async () => {
    const wrapper = mountView();
    await flushPromises();

    await wrapper.get('.timer-button--stop').trigger('click');
    await flushPromises();

    expect(wrapper.get('#summary-title').text()).toBe('Emma');
    expect(wrapper.get('.summary-duration').text()).toBe('1 h 05 min');
    expect(wrapper.get('.summary-counted').text()).toBe('65 minutes');
    expect(wrapper.find('.summary-note').exists()).toBe(false);
    expect(wrapper.find('.timer-button--stop').exists()).toBe(false);
    wrapper.unmount();
  });

  it('says when a session was too short to count', async () => {
    api.finishReadingSession.mockImplementation(async () => ({
      ...server.session!,
      endedAt: '2026-11-19T10:00:40.000Z',
      elapsedSeconds: 40,
      countedMinutes: 0,
    }));
    const wrapper = mountView();
    await flushPromises();

    await wrapper.get('.timer-button--stop').trigger('click');
    await flushPromises();

    expect(wrapper.get('.summary-duration').text()).toBe('Under a minute');
    expect(wrapper.get('.summary-note').text()).toContain('counted 0 minutes');
    wrapper.unmount();
  });

  it('cancels the session after confirmation and saves nothing', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const wrapper = mountView();
    await flushPromises();

    await wrapper.get('.timer-button--cancel').trigger('click');
    await flushPromises();

    expect(api.cancelReadingSession).toHaveBeenCalledWith(SESSION_ID);
    expect(router.currentRoute.value.name).toBe('book-detail');
    expect(api.finishReadingSession).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('keeps the session running when the cancel is not confirmed', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const wrapper = mountView();
    await flushPromises();

    await wrapper.get('.timer-button--cancel').trigger('click');
    await flushPromises();

    expect(api.cancelReadingSession).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('shows the server error when another session is running', async () => {
    api.startReadingSession.mockRejectedValue(
      new Error('Only one reading session can run at a time; finish the active one first'),
    );
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.get('.session-error').text()).toContain('Only one reading session');
    wrapper.unmount();
  });

  it('shows the error and stays on the page when finishing fails', async () => {
    api.finishReadingSession.mockRejectedValue(new Error('Could not save the session'));
    await router.push('/library');
    const wrapper = mountView();
    await flushPromises();

    await wrapper.get('.timer-button--stop').trigger('click');
    await flushPromises();

    expect(wrapper.get('.session-error').text()).toContain('Could not save the session');
    expect(router.currentRoute.value.name).toBe('library');
    wrapper.unmount();
  });

  describe('end page (F-GRP-04)', () => {
    const pageInput = (wrapper: ReturnType<typeof mountView>) =>
      wrapper.get<HTMLInputElement>('input.field-input');

    it('sends the current page as the end page', async () => {
      const confirm = vi.spyOn(window, 'confirm');
      const wrapper = mountView();
      await flushPromises();

      await pageInput(wrapper).setValue('60');
      await wrapper.get('.timer-button--stop').trigger('click');
      await flushPromises();

      expect(api.finishReadingSession).toHaveBeenCalledWith(SESSION_ID, 60);
      expect(confirm).not.toHaveBeenCalled();
      wrapper.unmount();
    });

    it('asks before finishing on the start page and keeps running when cancelled', async () => {
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
      const wrapper = mountView();
      await flushPromises();

      await wrapper.get('.timer-button--stop').trigger('click');
      await flushPromises();

      expect(confirm).toHaveBeenCalledWith(
        'Finish without updating your page? This session will count 0 pages.',
      );
      expect(api.finishReadingSession).not.toHaveBeenCalled();
      expect(wrapper.find('.timer-button--stop').exists()).toBe(true);
      wrapper.unmount();
    });

    it('does not cap the page when the book has no page count', async () => {
      api.getBook.mockResolvedValue({ ...book, pageCount: null });
      api.getUserLibrary.mockResolvedValue([
        {
          id: 'entry',
          book: { ...book, pageCount: null },
          status: 'in-progress',
          currentPage: 250,
          updatedAt: '2026-11-27T09:00:00Z',
        },
      ]);
      api.startReadingSession.mockImplementation(async (bookId: string) => ({
        id: SESSION_ID,
        userId: 'reader',
        bookId,
        startedAt: '2026-10-31T10:00:00.000Z',
        endedAt: null,
        elapsedSeconds: 0,
        countedMinutes: 0,
        startPage: 250,
      }));
      const wrapper = mountView();
      await flushPromises();
      expect(pageInput(wrapper).element.value).toBe('250');

      await pageInput(wrapper).setValue('312');
      expect(pageInput(wrapper).element.value).toBe('312');
      await wrapper.get('.timer-button--stop').trigger('click');
      await flushPromises();

      expect(api.finishReadingSession).toHaveBeenCalledWith(SESSION_ID, 312);
      wrapper.unmount();
    });

    const libraryEntry = (status: 'in-progress' | 'finished', currentPage: number) => ({
      id: 'entry',
      book,
      status,
      currentPage,
      updatedAt: '2026-11-27T09:00:00Z',
    });
    const runningOn = (startPage: number | null) =>
      api.startReadingSession.mockImplementation(async (bookId: string) => ({
        id: SESSION_ID,
        userId: 'reader',
        bookId,
        startedAt: '2026-10-31T10:00:00.000Z',
        endedAt: null,
        elapsedSeconds: 0,
        countedMinutes: 0,
        startPage,
      }));

    it('keeps the entered end page when group information arrives late', async () => {
      let resolveGroups!: (groups: unknown[]) => void;
      api.getUserGroups.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveGroups = resolve;
        }),
      );
      api.getUserLibrary.mockResolvedValue([libraryEntry('in-progress', 100)]);
      runningOn(100);
      const wrapper = mountView();
      try {
        await flushPromises();
        expect(pageInput(wrapper).element.value).toBe('100');

        await pageInput(wrapper).setValue('130');
        resolveGroups([]);
        await flushPromises();
        expect(pageInput(wrapper).element.value).toBe('130');

        await wrapper.get('.timer-button--stop').trigger('click');
        await flushPromises();
        expect(api.finishReadingSession).toHaveBeenCalledWith(SESSION_ID, 130);
      } finally {
        wrapper.unmount();
      }
    });

    it('re-reading a finished book starts the page field from the server start page', async () => {
      api.getUserLibrary.mockResolvedValue([libraryEntry('finished', 474)]);
      runningOn(0);
      const wrapper = mountView();
      await flushPromises();

      expect(pageInput(wrapper).element.value).toBe('0');
      await pageInput(wrapper).setValue('35');
      await wrapper.get('.timer-button--stop').trigger('click');
      await flushPromises();

      expect(api.finishReadingSession).toHaveBeenCalledWith(SESSION_ID, 35);
      wrapper.unmount();
    });

    it('a session from before pages were tracked hides the page counter and does not check the page', async () => {
      const confirm = vi.spyOn(window, 'confirm');
      api.getUserLibrary.mockResolvedValue([libraryEntry('in-progress', 40)]);
      runningOn(null);
      const wrapper = mountView();
      await flushPromises();

      expect(wrapper.find('.progress-note').exists()).toBe(false);
      expect(wrapper.get('.legacy-note').text()).toBe(
        'This session started before pages were tracked, so it counts 0 pages.',
      );
      await pageInput(wrapper).setValue('30');
      await wrapper.get('.timer-button--stop').trigger('click');
      await flushPromises();

      expect(wrapper.find('.page-error').exists()).toBe(false);
      expect(confirm).not.toHaveBeenCalled();
      expect(api.finishReadingSession).toHaveBeenCalledWith(SESSION_ID, 30);
      wrapper.unmount();
    });

    it('keeps the clock running when the reader cancels the stop', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      vi.spyOn(window, 'confirm').mockReturnValue(false);
      const wrapper = mountView();
      await flushPromises();

      await wrapper.get('.timer-button--stop').trigger('click');
      vi.advanceTimersByTime(3000);
      await flushPromises();

      expect(api.finishReadingSession).not.toHaveBeenCalled();
      expect(wrapper.get('.timer-time').text()).toBe('00:00:03');
      wrapper.unmount();
      vi.useRealTimers();
    });

    it('shows an error under the page field and sends nothing when the page is below the start', async () => {
      api.startReadingSession.mockImplementation(async (bookId: string) => ({
        id: SESSION_ID,
        userId: 'reader',
        bookId,
        startedAt: '2026-10-31T10:00:00.000Z',
        endedAt: null,
        elapsedSeconds: 0,
        countedMinutes: 0,
        startPage: 40,
      }));
      const wrapper = mountView();
      await flushPromises();
      expect(pageInput(wrapper).element.value).toBe('40');

      await pageInput(wrapper).setValue('30');
      await wrapper.get('.timer-button--stop').trigger('click');
      await flushPromises();

      expect(api.finishReadingSession).not.toHaveBeenCalled();
      expect(wrapper.get('.page-error').text()).toBe(
        'Your page cannot be lower than the page you started on (40).',
      );

      await pageInput(wrapper).setValue('41');
      expect(wrapper.find('.page-error').exists()).toBe(false);
      wrapper.unmount();
    });
  });
});
