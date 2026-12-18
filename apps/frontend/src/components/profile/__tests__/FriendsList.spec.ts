// @req F-SOC-01 F-PROF-01
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import router from '@/router';
import type { ApiFriend } from '@/services/api';

const getFriendList = vi.hoisted(() => vi.fn<() => Promise<ApiFriend[]>>());
const removeFriend = vi.hoisted(() => vi.fn<(userId: string) => Promise<void>>());

vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  getFriendList,
  removeFriend,
}));

import FriendsList from '../FriendsList.vue';

const ANA: ApiFriend = {
  userId: 'u-ana',
  displayName: 'Ana Silva',
  username: 'ana.silva',
};
const JOAO: ApiFriend = {
  userId: 'u-joao',
  displayName: 'João Pereira',
  username: 'joao.pereira',
};

async function mountLoaded() {
  const wrapper = mount(FriendsList, { global: { plugins: [router] } });
  await flushPromises();
  return wrapper;
}

describe('FriendsList', () => {
  beforeEach(() => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  it('lists each friend with their name and username', async () => {
    getFriendList.mockResolvedValue([ANA, JOAO]);
    const wrapper = await mountLoaded();

    expect(wrapper.get('h2').text()).toBe('Friends');
    const rows = wrapper.findAll('.friend');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.text()).toContain('Ana Silva');
    expect(rows[0]!.text()).toContain('@ana.silva');
    expect(rows[1]!.text()).toContain('João Pereira');
    expect(rows[1]!.text()).toContain('@joao.pereira');
  });

  it('opens a friend profile from their name', async () => {
    getFriendList.mockResolvedValue([ANA, JOAO]);
    const wrapper = await mountLoaded();

    const ana = wrapper.findAll('.name').find((link) => link.text() === 'Ana Silva')!;
    expect(ana.attributes('href')).toBe('/users/ana.silva');
  });

  it('asks before removing a friend and announces that she left the list', async () => {
    getFriendList.mockResolvedValue([ANA, JOAO]);
    removeFriend.mockResolvedValue();
    const wrapper = await mountLoaded();

    await wrapper.get('[aria-label="Remove Ana Silva from your friends"]').trigger('click');
    await flushPromises();

    expect(window.confirm).toHaveBeenCalledWith('Remove Ana Silva from your friends?');
    expect(removeFriend).toHaveBeenCalledExactlyOnceWith('u-ana');
    const rows = wrapper.findAll('.friend');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.text()).toContain('João Pereira');
    expect(wrapper.get('[role="status"]').text()).toBe(
      'Ana Silva is no longer in your friends list.',
    );
  });

  it('keeps the friend when the reader cancels the confirmation', async () => {
    getFriendList.mockResolvedValue([ANA, JOAO]);
    vi.mocked(window.confirm).mockReturnValue(false);
    const wrapper = await mountLoaded();

    await wrapper.get('[aria-label="Remove Ana Silva from your friends"]').trigger('click');
    await flushPromises();

    expect(removeFriend).not.toHaveBeenCalled();
    expect(wrapper.findAll('.friend')).toHaveLength(2);
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
  });

  it('keeps the friend and shows the error when removing fails', async () => {
    getFriendList.mockResolvedValue([ANA]);
    removeFriend.mockRejectedValue(new Error('Failed to remove friend'));
    const wrapper = await mountLoaded();

    await wrapper.get('[aria-label="Remove Ana Silva from your friends"]').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Ana Silva');
    expect(wrapper.get('[role="alert"]').text()).toBe('Failed to remove friend');
  });

  it('invites the reader to Explore when there are no friends yet', async () => {
    getFriendList.mockResolvedValue([]);
    const wrapper = await mountLoaded();

    expect(wrapper.text()).toContain('No friends yet');
    expect(wrapper.text()).toContain('Find people in Explore');
    expect(wrapper.find('.friend-list').exists()).toBe(false);
    const link = wrapper.findAll('a').find((a) => a.text() === 'Find people in Explore')!;
    expect(link.attributes('href')).toBe('/explore');
  });

  it('shows an error instead of an empty list when the API cannot be reached', async () => {
    getFriendList.mockRejectedValue(new Error('offline'));
    const wrapper = await mountLoaded();

    expect(wrapper.get('[role="alert"]').text()).toBe(
      'We could not load your friends. Please refresh the page.',
    );
    expect(wrapper.text()).not.toContain('No friends yet');
  });

  describe("on another reader's profile (#287)", () => {
    it('shows the friends it is given, read-only, without asking the API', async () => {
      const wrapper = mount(FriendsList, {
        props: { of: 'Rui', friends: [ANA, JOAO] },
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(getFriendList).not.toHaveBeenCalled();
      expect(wrapper.findAll('.friend')).toHaveLength(2);
      expect(wrapper.text()).toContain('Ana Silva');
      expect(wrapper.find('button').exists()).toBe(false);
      expect(wrapper.text()).not.toContain('Find people in Explore');
    });

    it('says so when the reader has no friends', async () => {
      const wrapper = mount(FriendsList, {
        props: { of: 'Rui', friends: [] },
        global: { plugins: [router] },
      });
      await flushPromises();

      expect(wrapper.text()).toContain('Rui has no friends here yet.');
      expect(wrapper.find('.empty-state').exists()).toBe(false);
    });
  });
});
