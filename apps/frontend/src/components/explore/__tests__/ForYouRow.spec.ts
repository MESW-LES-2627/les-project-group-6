// @req F-EXP-06
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiBook, ApiForYou } from '@/services/api';
import ForYouRow from '../ForYouRow.vue';

const api = vi.hoisted(() => ({ getForYou: vi.fn<() => Promise<ApiForYou>>() }));
vi.mock('@/services/api', async (original) => ({
  ...(await original<typeof import('@/services/api')>()),
  ...api,
}));

const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', component: { template: '<p />' } },
    { path: '/library/:bookId', name: 'book-detail', component: { template: '<p />' } },
  ],
});

const book = (id: string, title: string): ApiBook => ({
  id,
  title,
  authors: ['J.R.R. Tolkien'],
  description: null,
  isbn13: null,
  pageCount: 300,
  coverUrl: null,
  genres: ['Fantasy'],
});

const mountRow = () => mount(ForYouRow, { global: { plugins: [router] } });

describe('ForYouRow', () => {
  beforeEach(() => {
    api.getForYou.mockReset();
  });

  it('shows skeleton cards while loading', () => {
    api.getForYou.mockReturnValue(new Promise(() => {}));
    const wrapper = mountRow();
    expect(wrapper.text()).toContain('For you');
    expect(wrapper.find('[aria-busy="true"], .skeleton, [role="status"]').exists()).toBe(true);
  });

  it('shows personal picks with the reason for each', async () => {
    api.getForYou.mockResolvedValue({
      source: 'personal',
      items: [
        {
          book: book('b1', 'The Hobbit'),
          score: 0.9,
          reasons: [{ kind: 'author', label: 'J.R.R. Tolkien' }],
        },
        { book: book('b2', 'Eragon'), score: 0.5, reasons: [{ kind: 'theme', label: 'dragons' }] },
        {
          book: book('b3', 'Mistborn'),
          score: 0.4,
          reasons: [{ kind: 'genre', label: 'Fantasy' }],
        },
      ],
    });
    const wrapper = mountRow();
    await flushPromises();

    expect(wrapper.find('h2').text()).toBe('For you');
    expect(wrapper.findAll('.reason').map((r) => r.text())).toEqual([
      'More from J.R.R. Tolkien',
      'Similar themes: dragons',
      'Because you read Fantasy',
    ]);
    expect(wrapper.text()).not.toContain('Rate a few books');
  });

  it('shows trending books to start with on fallback', async () => {
    api.getForYou.mockResolvedValue({
      source: 'fallback',
      items: [{ book: book('b1', 'Dune'), score: 0, reasons: [] }],
    });
    const wrapper = mountRow();
    await flushPromises();

    expect(wrapper.find('h2').text()).toBe('Start here');
    expect(wrapper.text()).toContain('Rate a few books to get personal picks');
    expect(wrapper.text()).toContain('Dune');
    expect(wrapper.find('.reason').exists()).toBe(false);
  });

  it('hides the row when it cannot load', async () => {
    api.getForYou.mockRejectedValue(new Error('down'));
    const wrapper = mountRow();
    await flushPromises();

    expect(wrapper.find('section').exists()).toBe(false);
  });
});
