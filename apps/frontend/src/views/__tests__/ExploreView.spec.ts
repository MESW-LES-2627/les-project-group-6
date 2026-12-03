// @req F-EXP-01 F-EXP-04 F-SOC-02 F-BOOK-02
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiBook, ApiExplore, UserSearchResult } from '@/services/api';
import ExploreView from '../ExploreView.vue';

const api = vi.hoisted(() => ({
  getExplore: vi.fn<() => Promise<ApiExplore>>(),
  searchBooks: vi.fn<(query: string, signal?: AbortSignal) => Promise<ApiBook[]>>(),
  searchUsers: vi.fn<(query: string, signal?: AbortSignal) => Promise<UserSearchResult[]>>(),
  addBook: vi.fn<(book: { title: string }) => Promise<ApiBook>>(),
  addToLibrary: vi.fn<(bookId: string) => Promise<void>>(),
}));
vi.mock('@/services/api', async (original) => ({
  ...(await original<typeof import('@/services/api')>()),
  ...api,
}));

const book = (id: string, title: string): ApiBook => ({
  authors: [],
  id,
  title,
  description: null,
  isbn13: null,
  pageCount: 300,
  coverUrl: null,
});

async function mountView(path = '/explore', options: { attachTo?: HTMLElement } = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/explore', name: 'explore', component: ExploreView },
      { path: '/library/:bookId', name: 'book-detail', component: { template: '<p />' } },
      { path: '/users/:username', name: 'user-profile', component: { template: '<p />' } },
    ],
  });
  await router.push(path);
  const wrapper = mount(
    { template: '<RouterView />' },
    { global: { plugins: [router] }, attachTo: options.attachTo },
  );
  await flushPromises();
  return { wrapper, router };
}

const tab = (wrapper: VueWrapper, label: string) =>
  wrapper.findAll('.page-tab').find((t) => t.text() === label)!;

const pedro: UserSearchResult = {
  id: 'u1',
  username: 'pedro_reads',
  displayName: 'Pedro Silva',
  photoUrl: null,
  bio: 'Literature enthusiast.',
  profileVisibility: 'public',
};

const resultTab = (wrapper: VueWrapper, label: 'Books' | 'Readers') =>
  wrapper.findAll('[role="tab"]').find((t) => t.text().startsWith(label))!;
const panel = (wrapper: VueWrapper, id: 'books' | 'readers') => wrapper.get(`#result-panel-${id}`);

describe('ExploreView', () => {
  beforeEach(() => {
    api.getExplore.mockReset().mockResolvedValue({
      trending: [
        { book: book('b1', 'Circe'), readers: 3 },
        { book: book('b2', 'Emma'), readers: 1 },
      ],
      mostReadThisWeek: [{ book: book('b3', 'Dune'), minutes: 320 }],
      suggestions: [],
    });
    api.searchBooks.mockReset().mockResolvedValue([book('b3', 'Dune')]);
    api.searchUsers.mockReset().mockResolvedValue([]);
  });

  it('shows trending books first and most read on the other tab', async () => {
    const { wrapper } = await mountView();

    expect(wrapper.get('h1').text()).toBe('Follow your curiosity.');
    expect(wrapper.findAll('.cards h3').map((h) => h.text())).toEqual(['Circe', 'Emma']);
    expect(wrapper.text()).toContain('3 readers added it');
    expect(wrapper.text()).toContain('1 reader added it');
    expect(wrapper.get('.tag-highlight').text()).toBe('#1 Trending');
    expect(wrapper.get('.cards a').attributes('href')).toBe('/library/b1');

    await tab(wrapper, 'Most read this week').trigger('click');

    expect(wrapper.findAll('.cards h3').map((h) => h.text())).toEqual(['Dune']);
    expect(wrapper.text()).toContain('320 min read');
    expect(wrapper.get('.tag-highlight').text()).toBe('#1 This week');
  });

  it('suggests books on the Trending tab while nothing is trending', async () => {
    api.getExplore.mockResolvedValue({
      trending: [],
      mostReadThisWeek: [],
      suggestions: [book('b4', 'Middlemarch'), book('b5', 'Beloved')],
    });
    const { wrapper } = await mountView();

    expect(wrapper.text()).toContain('Nothing is trending this week yet');
    expect(wrapper.findAll('.cards h3').map((h) => h.text())).toEqual(['Middlemarch', 'Beloved']);
    expect(wrapper.text()).toContain('A pick to start with');
    expect(wrapper.find('.tag-highlight').exists()).toBe(false);

    await tab(wrapper, 'Most read this week').trigger('click');
    expect(wrapper.find('.cards').exists()).toBe(false);
    expect(wrapper.text()).toContain('No reading logged this week yet.');
  });

  it('shows empty states when nobody read or added a book', async () => {
    api.getExplore.mockResolvedValue({ trending: [], mostReadThisWeek: [], suggestions: [] });
    const { wrapper } = await mountView();

    expect(wrapper.text()).toContain('No books added this week yet.');
    await tab(wrapper, 'Most read this week').trigger('click');
    expect(wrapper.text()).toContain('No reading logged this week yet.');
  });

  it('offers to try again when the lists fail to load', async () => {
    api.getExplore.mockRejectedValueOnce(new Error('down'));
    const { wrapper } = await mountView();

    expect(wrapper.text()).toContain("Couldn't load trending books.");
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Try again')!
      .trigger('click');
    await flushPromises();

    expect(api.getExplore).toHaveBeenCalledTimes(2);
    expect(wrapper.findAll('.cards h3')).toHaveLength(2);
  });

  it('searches from the bar, keeps the query in the URL and clears it', async () => {
    const { wrapper, router } = await mountView();

    await wrapper.get('input[type="search"]').setValue('Dune');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.query.q).toBe('Dune');
    expect(api.searchBooks).toHaveBeenCalledWith('Dune', expect.any(AbortSignal));
    expect(wrapper.get('.results').text()).toContain('Dune');
    expect(wrapper.find('.cards').exists()).toBe(true);

    await wrapper.get('.results .link-button').trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.query.q).toBeUndefined();
    expect(wrapper.find('.results').exists()).toBe(false);
    expect((wrapper.get('input[type="search"]').element as HTMLInputElement).value).toBe('');
  });

  it('runs the search from the URL on load', async () => {
    const { wrapper } = await mountView('/explore?q=Dune');

    expect(api.searchBooks).toHaveBeenCalledWith('Dune', expect.any(AbortSignal));
    expect((wrapper.get('input[type="search"]').element as HTMLInputElement).value).toBe('Dune');
    expect(wrapper.get('.results').text()).toContain('1 result');
  });

  describe('while typing', () => {
    // Only timers are faked: flushPromises relies on setImmediate.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const input = (wrapper: VueWrapper) => wrapper.get('input[type="search"]');
    const typed = (wrapper: VueWrapper) => (input(wrapper).element as HTMLInputElement).value;
    async function wait(ms: number) {
      vi.advanceTimersByTime(ms);
      await flushPromises();
    }

    it('searches once, 300 ms after the last keystroke, replacing the URL', async () => {
      const { wrapper, router } = await mountView();
      const replace = vi.spyOn(router, 'replace');

      await input(wrapper).setValue('du');
      await input(wrapper).setValue('dun');
      await wait(299);
      expect(api.searchBooks).not.toHaveBeenCalled();

      await wait(1);
      expect(replace).toHaveBeenCalledTimes(1);
      expect(router.currentRoute.value.query.q).toBe('dun');
      expect(api.searchBooks).toHaveBeenCalledTimes(1);
      expect(api.searchBooks).toHaveBeenCalledWith('dun', expect.any(AbortSignal));
      expect(wrapper.get('.results').text()).toContain('Dune');
    });

    it('cancels an older search and keeps the newest results', async () => {
      let resolveOld!: (books: ApiBook[]) => void;
      api.searchBooks
        .mockImplementationOnce(() => new Promise((resolve) => (resolveOld = resolve)))
        .mockResolvedValueOnce([book('b3', 'Dune')]);
      const { wrapper } = await mountView();

      await input(wrapper).setValue('dun');
      await wait(300);
      await input(wrapper).setValue('dune');
      await wait(300);

      expect(api.searchBooks.mock.calls[0]![1]!.aborted).toBe(true);
      resolveOld([book('b9', 'The Dunes of Mars')]);
      await flushPromises();

      expect(wrapper.get('.results').text()).toContain('Dune');
      expect(wrapper.get('.results').text()).not.toContain('The Dunes of Mars');
    });

    it('shows no error when an older search is aborted by a newer one', async () => {
      const abortable = (signal?: AbortSignal) =>
        new Promise<never>((_, reject) =>
          signal?.addEventListener('abort', () =>
            reject(new DOMException('The operation was aborted.', 'AbortError')),
          ),
        );
      api.searchBooks
        .mockImplementationOnce((_q, signal) => abortable(signal))
        .mockResolvedValueOnce([book('b3', 'Dune')]);
      api.searchUsers
        .mockImplementationOnce((_q, signal) => abortable(signal))
        .mockResolvedValueOnce([pedro]);
      const { wrapper } = await mountView();

      await input(wrapper).setValue('dun');
      await wait(300);
      await input(wrapper).setValue('dune');
      await wait(300);

      expect(api.searchBooks.mock.calls[0]![1]!.aborted).toBe(true);
      expect(api.searchUsers.mock.calls[0]![1]!.aborted).toBe(true);
      expect(panel(wrapper, 'books').text()).toContain('Dune');
      expect(panel(wrapper, 'books').text()).not.toContain('Search is unavailable');
      expect(panel(wrapper, 'readers').text()).toContain('Pedro Silva');
      expect(panel(wrapper, 'readers').text()).not.toContain('Reader search is unavailable');
    });

    it('hides the results under 2 characters but keeps what was typed', async () => {
      const { wrapper, router } = await mountView('/explore?q=dune');

      await input(wrapper).setValue('d');
      await wait(300);

      expect(router.currentRoute.value.query.q).toBeUndefined();
      expect(wrapper.find('.results').exists()).toBe(false);
      expect(typed(wrapper)).toBe('d');
    });

    it('searches at once on Enter and keeps it in the history', async () => {
      const { wrapper, router } = await mountView();
      const push = vi.spyOn(router, 'push');

      await input(wrapper).setValue('Dune');
      await wrapper.get('form').trigger('submit');
      await flushPromises();

      expect(push).toHaveBeenCalledWith({ name: 'explore', query: { q: 'Dune' } });
      expect(api.searchBooks).toHaveBeenCalledTimes(1);
      await wait(300);
      expect(api.searchBooks).toHaveBeenCalledTimes(1);
    });

    it('keeps a trailing space while typing', async () => {
      const { wrapper, router } = await mountView();

      await input(wrapper).setValue('dune ');
      await wait(300);

      expect(router.currentRoute.value.query.q).toBe('dune');
      expect(typed(wrapper)).toBe('dune ');
    });

    it('searches books and readers once each, 300 ms after the last keystroke', async () => {
      const { wrapper } = await mountView();

      await input(wrapper).setValue('dun');
      await input(wrapper).setValue('dune');
      await wait(299);
      expect(api.searchBooks).not.toHaveBeenCalled();
      expect(api.searchUsers).not.toHaveBeenCalled();

      await wait(1);
      expect(api.searchBooks).toHaveBeenCalledTimes(1);
      expect(api.searchBooks).toHaveBeenCalledWith('dune', expect.any(AbortSignal));
      expect(api.searchUsers).toHaveBeenCalledTimes(1);
      expect(api.searchUsers).toHaveBeenCalledWith('dune', expect.any(AbortSignal));
    });

    it('opens the Books tab for a new query', async () => {
      const { wrapper, router } = await mountView('/explore?q=dune&tab=readers');
      expect(resultTab(wrapper, 'Readers').attributes('aria-selected')).toBe('true');

      await input(wrapper).setValue('emma');
      await wait(300);

      expect(router.currentRoute.value.query).toEqual({ q: 'emma' });
      expect(resultTab(wrapper, 'Books').attributes('aria-selected')).toBe('true');
      expect(panel(wrapper, 'books').attributes('hidden')).toBeUndefined();
    });
  });

  it('adds a book no source knows and opens it from the library', async () => {
    api.searchBooks.mockResolvedValue([]);
    api.addBook.mockReset().mockResolvedValue(book('b9', "My grandmother's diary"));
    api.addToLibrary.mockReset().mockResolvedValue();
    const { wrapper, router } = await mountView("/explore?q=My grandmother's diary");

    await wrapper.get('.add-missing').trigger('click');
    await wrapper.get('.add-book form').trigger('submit');
    await flushPromises();

    expect(api.addBook).toHaveBeenCalledWith({ title: "My grandmother's diary" });
    expect(api.addToLibrary).toHaveBeenCalledWith('b9');
    expect(router.currentRoute.value.fullPath).toBe('/library/b9');
  });

  describe('Result tabs', () => {
    it('has exactly one search bar', async () => {
      const { wrapper } = await mountView();

      expect(wrapper.findAll('[role="search"]')).toHaveLength(1);
      expect(wrapper.find('[role="tablist"]').exists()).toBe(false);
    });

    it('shows both counts and selects Books', async () => {
      api.searchUsers.mockResolvedValue([pedro]);
      const { wrapper } = await mountView('/explore?q=dune');

      expect(wrapper.findAll('[role="tab"]').map((t) => t.text())).toEqual([
        'Books (1)',
        'Readers (1)',
      ]);
      expect(resultTab(wrapper, 'Books').attributes('aria-selected')).toBe('true');
      expect(resultTab(wrapper, 'Books').attributes('aria-controls')).toBe('result-panel-books');
      expect(panel(wrapper, 'books').attributes('role')).toBe('tabpanel');
      expect(panel(wrapper, 'books').text()).toContain('Dune');
      expect(panel(wrapper, 'readers').attributes('hidden')).toBeDefined();
    });

    it('shows … as the count while a search is loading', async () => {
      api.searchBooks.mockImplementation(() => new Promise(() => {}));
      api.searchUsers.mockImplementation(() => new Promise(() => {}));
      const { wrapper } = await mountView('/explore?q=dune');

      expect(resultTab(wrapper, 'Books').text()).toBe('Books (…)');
      expect(resultTab(wrapper, 'Readers').text()).toBe('Readers (…)');
    });

    it('shows readers without waiting for a slower book search', async () => {
      api.searchBooks.mockImplementation(() => new Promise(() => {}));
      api.searchUsers.mockResolvedValue([]);
      const { wrapper } = await mountView('/explore?q=dune&tab=readers');

      expect(resultTab(wrapper, 'Books').text()).toBe('Books (…)');
      expect(resultTab(wrapper, 'Readers').text()).toBe('Readers (0)');
      expect(panel(wrapper, 'readers').text()).toContain('No readers match "dune".');
    });

    it('shows readers on the Readers tab without searching again', async () => {
      api.searchUsers.mockResolvedValue([pedro]);
      const { wrapper, router } = await mountView('/explore?q=pedro');

      await resultTab(wrapper, 'Readers').trigger('click');
      await flushPromises();

      expect(router.currentRoute.value.query).toEqual({ q: 'pedro', tab: 'readers' });
      expect(resultTab(wrapper, 'Readers').attributes('aria-selected')).toBe('true');
      expect(panel(wrapper, 'readers').attributes('hidden')).toBeUndefined();
      expect(panel(wrapper, 'books').attributes('hidden')).toBeDefined();
      expect(panel(wrapper, 'readers').text()).toContain('Pedro Silva');
      expect(panel(wrapper, 'readers').text()).toContain('@pedro_reads');
      expect(api.searchBooks).toHaveBeenCalledTimes(1);
      expect(api.searchUsers).toHaveBeenCalledTimes(1);
    });

    it('opens the Readers tab from the URL', async () => {
      const { wrapper } = await mountView('/explore?q=pedro&tab=readers');

      expect(resultTab(wrapper, 'Readers').attributes('aria-selected')).toBe('true');
      expect(panel(wrapper, 'readers').attributes('hidden')).toBeUndefined();
    });

    it('shows an error in Readers while Books still shows results', async () => {
      api.searchUsers.mockRejectedValue(new Error('down'));
      const { wrapper } = await mountView('/explore?q=dune');

      expect(panel(wrapper, 'books').text()).toContain('Dune');
      expect(panel(wrapper, 'readers').text()).toContain('Reader search is unavailable right now.');
      expect(resultTab(wrapper, 'Books').text()).toBe('Books (1)');
      expect(resultTab(wrapper, 'Readers').text()).toBe('Readers');
    });

    it('shows no count on the Books tab when the book search fails', async () => {
      api.searchBooks.mockRejectedValue(new Error('down'));
      const { wrapper } = await mountView('/explore?q=dune');

      expect(resultTab(wrapper, 'Books').text()).toBe('Books');
      expect(resultTab(wrapper, 'Readers').text()).toBe('Readers (0)');
    });

    it('rewrites an old ?uq= link to ?q=', async () => {
      const { wrapper, router } = await mountView('/explore?uq=pedro');

      expect(router.currentRoute.value.query).toEqual({ q: 'pedro' });
      expect(api.searchUsers).toHaveBeenCalledWith('pedro', expect.any(AbortSignal));
      expect((wrapper.get('input[type="search"]').element as HTMLInputElement).value).toBe('pedro');
    });

    it('moves between tabs with the arrow, Home and End keys, moving focus', async () => {
      const { wrapper, router } = await mountView('/explore?q=dune', {
        attachTo: document.body,
      });
      const press = async (label: 'Books' | 'Readers', key: string) => {
        await resultTab(wrapper, label).trigger('keydown', { key });
        await flushPromises();
      };
      const focused = () => document.activeElement?.id;

      await press('Books', 'ArrowRight');
      expect(router.currentRoute.value.query.tab).toBe('readers');
      expect(focused()).toBe('result-tab-readers');
      await press('Readers', 'ArrowRight');
      expect(router.currentRoute.value.query.tab).toBeUndefined();
      expect(focused()).toBe('result-tab-books');
      await press('Books', 'ArrowLeft');
      expect(router.currentRoute.value.query.tab).toBe('readers');
      expect(focused()).toBe('result-tab-readers');
      await press('Readers', 'Home');
      expect(router.currentRoute.value.query.tab).toBeUndefined();
      expect(focused()).toBe('result-tab-books');
      await press('Books', 'End');
      expect(router.currentRoute.value.query.tab).toBe('readers');
      expect(focused()).toBe('result-tab-readers');
      expect(api.searchBooks).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    });

    it('moves from the pressed tab even before the URL has caught up', async () => {
      const { wrapper, router } = await mountView('/explore?q=dune', {
        attachTo: document.body,
      });
      const keydown = (label: 'Books' | 'Readers') =>
        resultTab(wrapper, label).element.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
        );

      // Two quick presses: the second lands on Readers before `?tab=readers` is applied.
      keydown('Books');
      keydown('Readers');
      await flushPromises();

      expect(router.currentRoute.value.query.tab).toBeUndefined();
      expect(document.activeElement?.id).toBe('result-tab-books');
      wrapper.unmount();
    });

    it('retries the same query on Enter and keeps the open tab', async () => {
      api.searchUsers.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce([pedro]);
      const { wrapper, router } = await mountView('/explore?q=pedro&tab=readers');
      expect(panel(wrapper, 'readers').text()).toContain('Reader search is unavailable right now.');

      await wrapper.get('form').trigger('submit');
      await flushPromises();

      expect(router.currentRoute.value.query).toEqual({ q: 'pedro', tab: 'readers' });
      expect(api.searchBooks).toHaveBeenCalledTimes(2);
      expect(api.searchUsers).toHaveBeenCalledTimes(2);
      expect(panel(wrapper, 'readers').text()).toContain('Pedro Silva');
    });

    it('clears the search from the Readers tab', async () => {
      const { wrapper, router } = await mountView('/explore?q=pedro&tab=readers');

      await panel(wrapper, 'readers').get('.link-button').trigger('click');
      await flushPromises();

      expect(router.currentRoute.value.query).toEqual({});
      expect(wrapper.find('[role="tablist"]').exists()).toBe(false);
    });
  });

  it('says search is unavailable when the book search fails', async () => {
    api.searchBooks.mockRejectedValue(new Error('down'));
    const { wrapper } = await mountView('/explore?q=Dune');

    expect(wrapper.get('.results').text()).toContain('Search is unavailable right now.');
    expect(wrapper.findAll('.results li')).toHaveLength(0);
  });

  async function openAddForm(wrapper: VueWrapper) {
    await wrapper.get('.add-missing').trigger('click');
  }

  describe('Add book entry (F-BOOK-02)', () => {
    const addEntry = (wrapper: VueWrapper) =>
      wrapper.findAll('.add-entry button').find((b) => b.text() === 'Add book');

    it('shows "Add book" next to the search bar before any search', async () => {
      const { wrapper } = await mountView();

      expect(addEntry(wrapper)?.exists()).toBe(true);
      expect(wrapper.find('.add-book').exists()).toBe(false);
    });

    it('opens an empty add form without a search and saves the book', async () => {
      api.addBook.mockReset().mockResolvedValue(book('b7', 'Zine'));
      api.addToLibrary.mockReset().mockResolvedValue();
      const { wrapper, router } = await mountView();

      await addEntry(wrapper)!.trigger('click');
      await flushPromises();

      const title = wrapper.get<HTMLInputElement>('#add-book-title-input');
      expect(title.element.value).toBe('');
      expect(addEntry(wrapper)).toBeUndefined();

      await title.setValue('Zine');
      await wrapper.get('.add-book form').trigger('submit');
      await flushPromises();

      expect(api.addBook).toHaveBeenCalledWith({ title: 'Zine' });
      expect(router.currentRoute.value.fullPath).toBe('/library/b7');
    });

    it('prefills the title with the search and brings the entry back on cancel', async () => {
      const { wrapper } = await mountView('/explore?q=Dune');

      await addEntry(wrapper)!.trigger('click');
      await flushPromises();
      expect(wrapper.get<HTMLInputElement>('#add-book-title-input').element.value).toBe('Dune');

      await wrapper
        .findAll('.add-book button')
        .find((b) => b.text() === 'Cancel')!
        .trigger('click');
      expect(wrapper.find('.add-book').exists()).toBe(false);
      expect(addEntry(wrapper)?.exists()).toBe(true);
    });
  });

  it('shows the error and stays on the page when adding a book fails', async () => {
    api.searchBooks.mockResolvedValue([]);
    api.addBook.mockReset().mockRejectedValue(new Error('That ISBN already exists'));
    api.addToLibrary.mockReset();
    const { wrapper, router } = await mountView('/explore?q=Diary');

    await openAddForm(wrapper);
    await wrapper.get('.add-book form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('.add-book').text()).toContain('That ISBN already exists');
    expect(api.addToLibrary).not.toHaveBeenCalled();
    expect(router.currentRoute.value.path).toBe('/explore');
  });

  it('falls back to a generic message when the add error has no text', async () => {
    api.searchBooks.mockResolvedValue([]);
    api.addBook.mockReset().mockRejectedValue(new Error(''));
    const { wrapper } = await mountView('/explore?q=Diary');

    await openAddForm(wrapper);
    await wrapper.get('.add-book form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('.add-book').text()).toContain("Couldn't add the book.");
  });

  it('closes the add form on cancel', async () => {
    api.searchBooks.mockResolvedValue([]);
    const { wrapper } = await mountView('/explore?q=Diary');

    await openAddForm(wrapper);
    expect(wrapper.find('.add-book').exists()).toBe(true);

    await wrapper
      .findAll('.add-book button')
      .find((b) => b.text() === 'Cancel')!
      .trigger('click');

    expect(wrapper.find('.add-book').exists()).toBe(false);
  });
});
