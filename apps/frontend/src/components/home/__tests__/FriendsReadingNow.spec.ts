// @req F-SOC-04
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import router from '@/router';
import type { ApiFriendReadingNow } from '@/services/api';
import FriendsReadingNow from '../FriendsReadingNow.vue';

const api = vi.hoisted(() => ({
  getFriendsReadingNow: vi.fn<() => Promise<ApiFriendReadingNow[]>>(),
}));
vi.mock('@/services/api', async (original) => ({
  ...(await original<typeof import('@/services/api')>()),
  ...api,
}));

const ANA: ApiFriendReadingNow = {
  userId: 'ana',
  displayName: 'Ana Sousa',
  username: 'ana_s',
  photoUrl: null,
  book: { id: 'dune', title: 'Dune', coverUrl: null },
  startedAt: '2026-12-11T10:00:00Z',
};

const mountList = async () => {
  const wrapper = mount(FriendsReadingNow, { global: { plugins: [router] } });
  await flushPromises();
  return wrapper;
};

describe('FriendsReadingNow', () => {
  beforeEach(() => {
    api.getFriendsReadingNow.mockReset();
  });

  it('shows each friend reading now with their initials, name and book', async () => {
    api.getFriendsReadingNow.mockResolvedValue([ANA]);
    const wrapper = await mountList();

    const item = wrapper.get('.reading-now li');
    expect(item.text()).toContain('AS');
    expect(item.text()).toContain('Ana Sousa');
    expect(item.get('cite').text()).toBe('Dune');
    expect(item.get('a').attributes('href')).toBe('/users/ana_s');
  });

  it('shows the friend picture when they have one', async () => {
    api.getFriendsReadingNow.mockResolvedValue([{ ...ANA, photoUrl: 'https://img/ana.jpg' }]);
    const wrapper = await mountList();

    expect(wrapper.get('img').attributes('src')).toBe('https://img/ana.jpg');
  });

  it('shows an empty state when no friend is reading', async () => {
    api.getFriendsReadingNow.mockResolvedValue([]);
    const wrapper = await mountList();

    expect(wrapper.find('.reading-now').exists()).toBe(false);
    expect(wrapper.text()).toContain('None of your friends is reading right now.');
  });

  it('shows a short message when the list fails to load', async () => {
    api.getFriendsReadingNow.mockRejectedValue(new Error('boom'));
    const wrapper = await mountList();

    expect(wrapper.text()).toContain('We could not load your friends right now.');
  });
});
