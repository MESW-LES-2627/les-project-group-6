// @req F-SOC-03
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import router from '@/router';
import type { ApiActivityEvent, ApiActivityPage } from '@/services/api';
import FriendActivity from '../FriendActivity.vue';

const api = vi.hoisted(() => ({
  getFriendsActivity: vi.fn<(cursor?: string | null) => Promise<ApiActivityPage>>(),
}));
vi.mock('@/services/api', async (original) => ({
  ...(await original<typeof import('@/services/api')>()),
  ...api,
}));

const event = (n: number, overrides: Partial<ApiActivityEvent> = {}): ApiActivityEvent => ({
  id: `review-added:${n}`,
  kind: 'review-added',
  occurredAt: new Date().toISOString(),
  actor: { id: 'ana-id', username: 'ana', displayName: 'Ana Silva', photoUrl: null },
  book: { id: `book-${n}`, title: `Book ${n}`, coverUrl: null },
  rating: 4,
  ...overrides,
});

const mountFeed = async () => {
  const wrapper = mount(FriendActivity, { global: { plugins: [router] } });
  await flushPromises();
  return wrapper;
};

describe('FriendActivity', () => {
  beforeEach(() => api.getFriendsActivity.mockReset());

  it('shows "Ana reviewed Dune" with the rating', async () => {
    api.getFriendsActivity.mockResolvedValue({
      events: [event(1, { book: { id: 'dune', title: 'Dune', coverUrl: null } })],
      nextCursor: null,
    });
    const wrapper = await mountFeed();

    const item = wrapper.find('li');
    expect(item.find('.activity-title').text()).toBe('Ana Silva reviewed Dune');
    expect(item.find('.stars').attributes('aria-label')).toBe('4 out of 5 stars');
    expect(item.find('.stars').text()).toBe('★★★★☆');
    expect(item.find('a.actor').attributes('href')).toBe('/users/ana');
  });

  it('shows "Ana finished Dune" without stars', async () => {
    api.getFriendsActivity.mockResolvedValue({
      events: [
        event(1, {
          id: 'book-finished:1',
          kind: 'book-finished',
          rating: null,
          book: { id: 'dune', title: 'Dune', coverUrl: null },
        }),
      ],
      nextCursor: null,
    });
    const wrapper = await mountFeed();

    expect(wrapper.find('.activity-title').text()).toBe('Ana Silva finished Dune');
    expect(wrapper.find('.stars').exists()).toBe(false);
  });

  it('loads more with the cursor and appends the older events', async () => {
    api.getFriendsActivity
      .mockResolvedValueOnce({
        events: Array.from({ length: 10 }, (_, i) => event(i)),
        nextCursor: 'c1',
      })
      .mockResolvedValueOnce({ events: [event(10)], nextCursor: null });
    const wrapper = await mountFeed();
    expect(wrapper.findAll('li')).toHaveLength(10);

    await wrapper.find('button.load-more').trigger('click');
    await flushPromises();

    expect(api.getFriendsActivity).toHaveBeenLastCalledWith('c1');
    expect(wrapper.findAll('li')).toHaveLength(11);
    expect(wrapper.find('button.load-more').exists()).toBe(false);
  });

  it('shows an empty state when friends have no events', async () => {
    api.getFriendsActivity.mockResolvedValue({ events: [], nextCursor: null });
    const wrapper = await mountFeed();

    expect(wrapper.find('.empty').text()).toContain('Nothing from your friends yet');
    expect(wrapper.find('ul').exists()).toBe(false);
  });

  it('shows an error with a retry when the request fails', async () => {
    api.getFriendsActivity
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ events: [event(1)], nextCursor: null });
    const wrapper = await mountFeed();
    expect(wrapper.find('[role="alert"]').text()).toContain('Could not load');

    await wrapper.find('.text-button').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('li')).toHaveLength(1);
  });
});
