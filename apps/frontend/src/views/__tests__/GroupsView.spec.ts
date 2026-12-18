// @req F-GRP-01 F-NOT-01
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import router from '@/router';
import type {
  ApiBookClub,
  ApiChallengeGroup,
  ApiDiscoverableGroup,
  ApiGroupInvite,
  ApiPendingInvite,
} from '@/services/api';

const getPendingInvites = vi.hoisted(() => vi.fn<() => Promise<ApiPendingInvite[]>>());
const answerInvite = vi.hoisted(() =>
  vi.fn<(inviteId: string, answer: 'accept' | 'decline') => Promise<ApiGroupInvite>>(),
);
const getUserBookClubs = vi.hoisted(() => vi.fn<() => Promise<ApiBookClub[]>>());
const getUserGroups = vi.hoisted(() => vi.fn<() => Promise<ApiChallengeGroup[]>>());
const getDiscoverableGroups = vi.hoisted(() => vi.fn<() => Promise<ApiDiscoverableGroup[]>>());
const joinGroup = vi.hoisted(() => vi.fn<(groupId: string) => Promise<void>>());

vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  getPendingInvites,
  answerInvite,
  getDiscoverableGroups,
  joinGroup,
  getUserBookClubs,
  getUserGroups,
}));

const club: ApiBookClub = {
  id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380c01',
  name: 'Sunday Classics',
  description: '',
  adminId: 'maya',
  members: [],
  round: {
    id: 'r1',
    number: 1,
    startDate: '2026-11-04',
    deadline: '2026-12-04',
    outcome: 'active',
    finished: 0,
    expected: 3,
    daysLeft: 30,
    book: { id: 'emma', title: 'Emma', authors: [], pageCount: 474, coverUrl: null },
  },
  createdAt: '2026-11-04T10:00:00Z',
};

const invite: ApiPendingInvite = {
  id: 'i1',
  groupId: club.id,
  inviteeId: 'me',
  inviterId: 'maya',
  status: 'pending',
  createdAt: '2026-11-04T10:00:00Z',
  groupName: 'Sunday Classics',
  groupKind: 'book-club',
  inviterName: 'Maya Laurent',
};
const challenge: ApiChallengeGroup = {
  id: 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a07',
  name: 'Winter Minutes',
  description: '',
  adminId: 'me',
  status: 'active',
  challenge: {
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    winMetric: 'minutes',
    metricGoal: 0,
  },
  members: [
    { userId: 'me', role: 'admin', joinedAt: '2026-11-01T10:00:00Z' },
    { userId: 'maya', role: 'member', joinedAt: '2026-11-01T10:00:00Z' },
  ],
  createdAt: '2026-11-01T10:00:00Z',
};

const discoverableChallenge: ApiDiscoverableGroup = {
  id: 'public-challenge-1',
  name: 'Morning Pages',
  description: '',
  kind: 'challenge',
  coverUrl: null,
  memberCount: 2,
  createdAt: '2026-11-02T10:00:00Z',
  challenge: {
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    winMetric: 'minutes',
    metricGoal: 0,
    status: 'active',
  },
  round: null,
};

const discoverableClub: ApiDiscoverableGroup = {
  id: 'public-club-1',
  name: 'Sunday Classics',
  description: '',
  kind: 'book-club',
  coverUrl: null,
  memberCount: 3,
  createdAt: '2026-11-03T10:00:00Z',
  challenge: null,
  round: { number: 2, startDate: '2026-11-10', deadline: '2026-12-10' },
};
import GroupsView from '../GroupsView.vue';

function mountView() {
  return mount(GroupsView, { global: { plugins: [router] } });
}

async function mountLoaded() {
  const wrapper = mountView();
  await flushPromises();
  return wrapper;
}

/** Challenges and clubs in every status: 2 active, 1 coming up, 2 completed. */
function useGroups() {
  getUserGroups.mockResolvedValue([
    challenge,
    { ...challenge, id: 'scheduled-1', name: 'Spring Pages', status: 'scheduled' },
    { ...challenge, id: 'completed-1', name: 'October Sprint', status: 'completed' },
  ]);
  getUserBookClubs.mockResolvedValue([
    club,
    {
      ...club,
      id: 'completed-club',
      name: 'Classics',
      round: { ...club.round, outcome: 'completed' },
    },
  ]);
  getPendingInvites.mockResolvedValue([]);
}

describe('GroupsView', () => {
  beforeEach(() => {
    getDiscoverableGroups.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it('focuses the specific invite even before the group is in the reader’s list', async () => {
    getUserGroups.mockResolvedValue([]);
    getUserBookClubs.mockResolvedValue([]);
    getPendingInvites.mockResolvedValue([{ ...invite, id: 'other' }, invite]);
    answerInvite.mockResolvedValue({} as ApiGroupInvite);
    const navigation = createRouter({
      history: createMemoryHistory(),
      routes: router.options.routes,
    });
    await navigation.push({ name: 'groups', query: { invite: invite.id } });
    const wrapper = mount(GroupsView, {
      global: { plugins: [navigation] },
      attachTo: document.body,
    });
    try {
      await flushPromises();
      expect(wrapper.findAll('article')).toHaveLength(0);
      const target = wrapper.get(`#group-invite-${invite.id}`);
      expect(document.activeElement).toBe(target.element);
      await target.get('button').trigger('click');
      await flushPromises();
      expect(answerInvite).toHaveBeenCalledWith(invite.id, 'accept');

      getPendingInvites.mockResolvedValue([]);
      await navigation.push({ name: 'groups', query: { invite: 'removed' } });
      await flushPromises();
      const status = wrapper.get('#group-invite-status');
      expect(status.text()).toBe('This invitation is no longer pending.');
      expect(document.activeElement).toBe(status.element);
    } finally {
      wrapper.unmount();
    }
  });

  it('shows the plate and the reader groups from the API by status', async () => {
    useGroups();
    const wrapper = await mountLoaded();

    expect(wrapper.get('h1').text()).toBe('Groups');
    expect(wrapper.findAll('article')).toHaveLength(5);
    const sections = wrapper.findAll('.group-section h2').map((h) => h.text());
    expect(sections).toEqual(['Active', 'Coming up', 'Completed']);
    expect(wrapper.text()).toContain('2 active');
  });

  it('shows no mock groups or invitation', async () => {
    getUserGroups.mockResolvedValue([]);
    getUserBookClubs.mockResolvedValue([]);
    getPendingInvites.mockResolvedValue([]);
    const wrapper = await mountLoaded();

    expect(wrapper.findAll('article')).toHaveLength(0);
    expect(wrapper.find('.invites').exists()).toBe(false);
    expect(wrapper.text()).toContain('No groups here yet.');
  });

  it('shows an error instead of groups when the API cannot be reached', async () => {
    getUserGroups.mockRejectedValue(new Error('offline'));
    getUserBookClubs.mockResolvedValue([]);
    getPendingInvites.mockResolvedValue([]);
    const wrapper = await mountLoaded();

    expect(wrapper.findAll('article')).toHaveLength(0);
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'We could not load your groups. Please refresh the page.',
    );
  });

  it('still lists the groups when the invite list cannot be read', async () => {
    getUserGroups.mockResolvedValue([challenge]);
    getUserBookClubs.mockResolvedValue([]);
    getPendingInvites.mockRejectedValue(new Error('offline'));
    const wrapper = await mountLoaded();

    expect(wrapper.findAll('article')).toHaveLength(1);
    expect(wrapper.text()).toContain('Winter Minutes');
    expect(wrapper.find('.invites').exists()).toBe(false);
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it('filters by kind', async () => {
    useGroups();
    const wrapper = await mountLoaded();
    const tab = (label: string) =>
      wrapper.findAll('.page-tab').find((b) => b.text().startsWith(label))!;

    await tab('Challenges').trigger('click');
    expect(wrapper.findAll('article')).toHaveLength(3);
    expect(tab('Challenges').attributes('aria-pressed')).toBe('true');

    await tab('Book clubs').trigger('click');
    expect(wrapper.findAll('article')).toHaveLength(2);
    expect(wrapper.text()).not.toContain('Winter Minutes');
  });

  it('links to the create page and to each group', async () => {
    useGroups();
    const wrapper = await mountLoaded();
    const hrefs = wrapper.findAll('a').map((a) => a.attributes('href'));

    expect(hrefs).toContain('/groups/new');
    expect(hrefs).toContain(`/groups/${challenge.id}`);
    expect(hrefs).toContain(`/groups/${club.id}`);
  });

  it('accepts a real invite and lists the joined book club', async () => {
    getUserGroups.mockResolvedValue([]);
    getUserBookClubs.mockResolvedValueOnce([]).mockResolvedValueOnce([club]);
    getPendingInvites.mockResolvedValue([invite]);
    answerInvite.mockResolvedValue({} as ApiGroupInvite);
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.text()).toContain('Maya Laurent invited you to a book club');
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Accept')!
      .trigger('click');
    await flushPromises();

    expect(answerInvite).toHaveBeenCalledWith('i1', 'accept');
    expect(wrapper.text()).not.toContain('Maya Laurent invited you to a book club');
    expect(wrapper.get('[role="status"]').text()).toBe('You joined Sunday Classics.');
    expect(wrapper.findAll('article')).toHaveLength(1);
    expect(wrapper.text()).toContain('0 of 3 finished');
  });

  it('lists the reader challenges from the API', async () => {
    getUserGroups.mockResolvedValue([challenge]);
    getUserBookClubs.mockResolvedValue([]);
    getPendingInvites.mockResolvedValue([]);
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.findAll('article')).toHaveLength(1);
    expect(wrapper.findAll('article')[0]!.text()).toContain('Winter Minutes');
    expect(wrapper.text()).toContain('1 active');
  });

  it('declines a real invite without loading the groups again', async () => {
    getUserGroups.mockResolvedValue([]);
    getUserBookClubs.mockResolvedValue([]);
    getPendingInvites.mockResolvedValue([invite]);
    answerInvite.mockResolvedValue({} as ApiGroupInvite);
    const wrapper = mountView();
    await flushPromises();

    await wrapper
      .findAll('.invite')[0]!
      .findAll('button')
      .find((b) => b.text() === 'Decline')!
      .trigger('click');
    await flushPromises();

    expect(answerInvite).toHaveBeenCalledWith('i1', 'decline');
    expect(getUserBookClubs).toHaveBeenCalledOnce();
    expect(wrapper.text()).not.toContain('Maya Laurent invited you to a book club');
    expect(wrapper.get('[role="status"]').text()).toBe('You declined Sunday Classics.');
  });

  it('puts the public group search at the top of the page', async () => {
    useGroups();
    getPendingInvites.mockResolvedValue([invite]);
    const wrapper = await mountLoaded();

    const first = wrapper.get('.page-column').element.firstElementChild;
    expect(first?.classList.contains('discover')).toBe(true);
    expect(first?.querySelector('#discover-search')).not.toBeNull();
  });

  it('lists public groups the reader can join with kind, member count and dates', async () => {
    getUserGroups.mockResolvedValue([]);
    getUserBookClubs.mockResolvedValue([]);
    getPendingInvites.mockResolvedValue([]);
    getDiscoverableGroups.mockResolvedValue([discoverableChallenge, discoverableClub]);
    const wrapper = await mountLoaded();

    const cards = wrapper.findAll('.discover-card');
    expect(cards).toHaveLength(2);
    expect(cards[0]!.text()).toContain('Morning Pages');
    expect(cards[0]!.text()).toContain('Challenge · 2 members');
    expect(cards[0]!.text()).toContain('1–30 November 2026');
    expect(cards[0]!.text()).toContain('minutes challenge');
    expect(cards[1]!.text()).toContain('Sunday Classics');
    expect(cards[1]!.text()).toContain('Book club · 3 members');
    expect(cards[1]!.text()).toContain('10 November – 10 December 2026');
    expect(cards[1]!.text()).toContain('Round 2');
    const hrefs = cards.map((card) => card.find('a').attributes('href'));
    expect(hrefs).toEqual([
      `/groups/${discoverableChallenge.id}`,
      `/groups/${discoverableClub.id}`,
    ]);
  });

  it('searches discoverable groups by name', async () => {
    getUserGroups.mockResolvedValue([]);
    getUserBookClubs.mockResolvedValue([]);
    getPendingInvites.mockResolvedValue([]);
    getDiscoverableGroups.mockResolvedValue([discoverableChallenge, discoverableClub]);
    const wrapper = await mountLoaded();

    await wrapper.get('#discover-search').setValue('morning');

    expect(wrapper.findAll('.discover-card')).toHaveLength(1);
    expect(wrapper.find('.discover-card').text()).toContain('Morning Pages');
    expect(wrapper.text()).not.toContain('Sunday Classics');
  });

  it('joins a public group and adds it to the reader groups', async () => {
    getUserGroups.mockResolvedValueOnce([]).mockResolvedValueOnce([challenge]);
    getUserBookClubs.mockResolvedValue([]);
    getPendingInvites.mockResolvedValue([]);
    getDiscoverableGroups.mockResolvedValue([
      { ...discoverableChallenge, id: challenge.id, name: 'Winter Minutes' },
    ]);
    joinGroup.mockResolvedValue();
    const wrapper = await mountLoaded();

    const join = wrapper
      .findAll('.discover-card button')
      .find((button) => button.text() === 'Join')!;
    await join.trigger('click');
    await flushPromises();

    expect(joinGroup).toHaveBeenCalledWith(challenge.id);
    expect(wrapper.get('[role="status"]').text()).toBe('You joined Winter Minutes.');
    expect(wrapper.find('.discover-card').exists()).toBe(false);
    expect(wrapper.text()).toContain('Winter Minutes');
    expect(wrapper.text()).toContain('1 active');
  });

  it('keeps the group discoverable and shows the error when joining fails', async () => {
    getUserGroups.mockResolvedValue([]);
    getUserBookClubs.mockResolvedValue([]);
    getPendingInvites.mockResolvedValue([]);
    getDiscoverableGroups.mockResolvedValue([discoverableChallenge]);
    joinGroup.mockRejectedValue(new Error('Only invited readers can join this group'));
    const wrapper = await mountLoaded();

    await wrapper.get('.discover-card button').trigger('click');
    await flushPromises();

    expect(wrapper.find('.discover-card').exists()).toBe(true);
    expect(wrapper.text()).toContain('Only invited readers can join this group');
  });

  it('still lists the reader groups when public groups cannot be read', async () => {
    getUserGroups.mockResolvedValue([challenge]);
    getUserBookClubs.mockResolvedValue([]);
    getPendingInvites.mockResolvedValue([]);
    getDiscoverableGroups.mockRejectedValue(new Error('offline'));
    const wrapper = await mountLoaded();

    expect(wrapper.text()).toContain('Winter Minutes');
    expect(wrapper.text()).toContain('We could not load public groups. Please refresh the page.');
  });

  it('keeps the invite and shows the error when answering fails', async () => {
    getUserGroups.mockResolvedValue([]);
    getUserBookClubs.mockResolvedValue([]);
    getPendingInvites.mockResolvedValue([invite]);
    answerInvite.mockRejectedValue(new Error('Invite expired'));
    const wrapper = mountView();
    await flushPromises();

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Accept')!
      .trigger('click');
    await flushPromises();

    expect(wrapper.get('[role="status"]').text()).toBe('Invite expired');
    expect(wrapper.text()).toContain('Maya Laurent invited you to a book club');
  });
});
