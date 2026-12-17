// @req F-RET-01
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import router from '@/router';
import type { ApiRecapList } from '@/services/api';
import RecapsView from '../RecapsView.vue';

const getRecaps = vi.hoisted(() => vi.fn<() => Promise<ApiRecapList>>());

vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  getRecaps,
}));

function mountView() {
  return mount(RecapsView, { global: { plugins: [router] } });
}

describe('RecapsView', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('lays out each year as twelve months, and each month with a recap opens it', async () => {
    getRecaps.mockResolvedValueOnce({
      monthly: [
        {
          period: '2026-11',
          kind: 'month',
          booksFinished: 3,
          countedMinutes: 860,
          freshStart: false,
        },
        { period: '2026-10', kind: 'month', booksFinished: 0, countedMinutes: 0, freshStart: true },
        {
          period: '2025-12',
          kind: 'month',
          booksFinished: 1,
          countedMinutes: 45,
          freshStart: false,
        },
      ],
    });
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.findAll('.year-title').map((h) => h.text())).toEqual(['2026', '2025']);
    expect(wrapper.findAll('.tile')).toHaveLength(24);

    const november = wrapper.get('a[href="/profile/recaps/2026-11"]');
    expect(november.attributes('aria-label')).toBe('November 2026: 3 books, 14 h 20 min read');
    expect(november.text()).toContain('3');
    expect(november.text()).toContain('books');

    const october = wrapper.get('a[href="/profile/recaps/2026-10"]');
    expect(october.text()).toContain('Fresh start');
    expect(wrapper.findAll('a.tile-link')).toHaveLength(3);
    expect(wrapper.text()).toContain('December 2026: no recap');
  });

  it('says when the first recap is still to come', async () => {
    getRecaps.mockResolvedValueOnce({ monthly: [] });
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.text()).toContain('Your first recap arrives at the end of the month.');
    expect(wrapper.find('.year').exists()).toBe(false);
  });

  it('says when the recaps cannot be loaded', async () => {
    getRecaps.mockRejectedValueOnce(new Error('offline'));
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toContain('We could not load your recaps.');
  });
});
