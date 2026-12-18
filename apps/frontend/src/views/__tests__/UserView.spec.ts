// @req F-PROF-01 F-PROF-02 F-SOC-01 F-SOC-02 F-READ-04 F-GAM-01 F-READ-02
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import {
  ApiError,
  type ApiEarnedBadge,
  type ApiFriendship,
  type ApiLibraryItem,
  type ApiProfileReview,
  type ApiStreak,
  type ApiUserProfile,
} from '@/services/api';
import UserView from '../UserView.vue';

const api = vi.hoisted(() => ({
  getUserProfile: vi.fn<(username: string) => Promise<ApiUserProfile>>(),
  getUserReviews: vi.fn<(userId: string) => Promise<ApiProfileReview[]>>(async () => []),
  sendFriendRequest: vi.fn<(targetUserId: string) => Promise<ApiFriendship>>(),
  acceptFriendRequest: vi.fn<(id: string) => Promise<ApiFriendship>>(),
  declineFriendRequest: vi.fn<(id: string) => Promise<void>>(),
  removeFriend: vi.fn<(userId: string) => Promise<void>>(),
}));

vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  ...api,
}));

const ME = 'f0eebc99-9c0b-4ef8-bb6d-6bb9bd380a99';
vi.mock('@/stores/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores/session')>()),
  session: { state: { me: { id: 'f0eebc99-9c0b-4ef8-bb6d-6bb9bd380a99' } } },
}));

function libraryItem(
  id: string,
  title: string,
  status: ApiLibraryItem['status'],
  currentPage: number,
): ApiLibraryItem {
  return {
    id: `entry-${id}`,
    book: {
      id,
      title,
      authors: ['Some Author'],
      description: null,
      isbn13: null,
      pageCount: 400,
      coverUrl: null,
    },
    status,
    currentPage,
    updatedAt: '2026-11-20T10:00:00.000Z',
    folderIds: [],
    tagIds: [],
  };
}

function createTestRouter() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/profile', name: 'profile', component: { template: '<div>Profile</div>' } },
      { path: '/users/:username', name: 'user-profile', component: UserView, props: true },
      { path: '/explore', name: 'explore', component: { template: '<div>Explore</div>' } },
      { path: '/library/:bookId', name: 'book-detail', component: { template: '<div>Book</div>' } },
    ],
  });
  return router;
}

async function mountView(username = 'alice_reads', router = createTestRouter()) {
  await router.push(`/users/${username}`);
  return mount(UserView, {
    props: { username },
    global: { plugins: [router] },
  });
}

/** The streak as `GET /users/:username` returns it: 28 days ending today, `read` in days ago. */
function apiStreak(
  current: number,
  longest: number,
  readToday: boolean,
  read: number[],
): ApiStreak {
  const today = new Date();
  const days = Array.from({ length: 28 }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (27 - i));
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { date, read: read.includes(27 - i) };
  });
  return {
    current,
    longest,
    readToday,
    lastReadDate: null,
    streakType: 'daily',
    freezesLeft: 0,
    days,
  };
}

const firstBook: ApiEarnedBadge = {
  id: 'first-book',
  name: 'First Book',
  description: 'Finish one book.',
  earnedAt: '2026-11-14T00:15:00.000Z',
};

const mockProfile: ApiUserProfile = {
  id: 'u-123',
  username: 'alice_reads',
  displayName: 'Alice Wonderland',
  photoUrl: null,
  bio: 'Curious reader in wonderlands.',
  timezone: 'Europe/Lisbon',
  profileVisibility: 'public',
  createdAt: '2026-03-01T12:00:00.000Z',
  isSelf: false,
  isVisible: true,
  friendshipStatus: 'none',
  friendRequestId: null,
  streak: apiStreak(5, 12, true, [0, 1, 2, 3, 4, 9]),
  books: [],
  badges: [],
  totalMinutes: 180,
  sessionsCount: 6,
};

describe('UserView', () => {
  beforeEach(() => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('redirects to /profile when viewing oneself (isSelf = true)', async () => {
    const router = createTestRouter();
    await router.push('/users/alice_reads');
    const replaceSpy = vi.spyOn(router, 'replace');

    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      isSelf: true,
    });

    await mountView('alice_reads', router);
    await flushPromises();

    expect(replaceSpy).toHaveBeenCalledWith({ name: 'profile' });
  });

  it('displays user not found when username does not exist (404)', async () => {
    api.getUserProfile.mockRejectedValueOnce(new ApiError('User not found', 404));

    const wrapper = await mountView('nobody');
    await flushPromises();

    expect(wrapper.text()).toContain('User not found');
    expect(wrapper.text()).toContain('@nobody');
  });

  it('displays public user profile with name, streak, reading time and Add friend button', async () => {
    api.getUserProfile.mockResolvedValueOnce({ ...mockProfile });
    api.getUserReviews.mockResolvedValueOnce([
      {
        book: {
          id: 'b-1',
          title: 'Pride and Prejudice',
          coverUrl: null,
        },
        rating: 5,
        comment: 'A masterpiece.',
        updatedAt: '2026-03-10T10:00:00.000Z',
      },
    ]);

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    expect(wrapper.get('.name').text()).toBe('Alice Wonderland');
    expect(wrapper.get('.secondary').text()).toContain('@alice_reads');
    expect(wrapper.get('.bio').text()).toBe('Curious reader in wonderlands.');

    // Reading stats & streak
    expect(wrapper.find('.reading-time').exists()).toBe(true);
    expect(wrapper.get('.reading-time .number').text()).toBe('180');
    expect(wrapper.find('.reading-speed').exists()).toBe(false);
    expect(wrapper.find('.streak').exists()).toBe(true);
    expect(wrapper.get('.streak .count').text()).toBe('5 days in a row');
    expect(wrapper.get('.streak .note').text()).toBe('Alice read today.');

    // Reviews
    expect(wrapper.find('.profile-reviews').exists()).toBe(true);
    expect(wrapper.text()).toContain('Pride and Prejudice');

    // Add friend button
    const addBtn = wrapper.find('.action-button.primary');
    expect(addBtn.exists()).toBe(true);
    expect(addBtn.text()).toBe('Add friend');
  });

  // #193: the calendar used to be made up from the streak count, lighting today for a reader
  // who had not read yet and hiding every reading day outside the current run.
  it('draws the reading days the API returns, with today open until the reader reads', async () => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      friendshipStatus: 'friends',
      streak: apiStreak(4, 9, false, [1, 2, 3, 4, 10, 11, 20]),
    });

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    const days = wrapper.findAll('.streak .days li');
    expect(days).toHaveLength(28);
    expect(wrapper.findAll('.streak .day.read')).toHaveLength(7);
    expect(wrapper.findAll('.streak .band.run')).toHaveLength(4);
    expect(days.slice(-1)[0]!.get('.day').classes()).not.toContain('read');
    expect(days.slice(-2)[0]!.get('.day').classes()).toContain('run');
    expect(wrapper.get('.streak .note').text()).toBe('Last read yesterday.');
  });

  it('shows the books a friend is reading and has finished, without my Continue button', async () => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      friendshipStatus: 'friends',
      books: [
        libraryItem('b-1', 'Dune', 'in-progress', 120),
        libraryItem('b-2', 'Emma', 'finished', 400),
      ],
    });

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    expect(wrapper.get('.reading').text()).toContain('Dune');
    expect(wrapper.get('.reading').text()).toContain('p. 120 of 400');
    expect(wrapper.find('.reading .continue').exists()).toBe(false);
    expect(wrapper.get('.shelf-section .count').text()).toBe('1 finished');
  });

  it('says so when a friend has no book in progress or finished', async () => {
    api.getUserProfile.mockResolvedValueOnce({ ...mockProfile, friendshipStatus: 'friends' });

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    expect(wrapper.get('.reading').text()).toContain("Alice isn't reading a book right now.");
    expect(wrapper.get('.shelf-section').text()).toContain("Alice hasn't finished a book yet");
    expect(wrapper.find('.reading .button').exists()).toBe(false);
  });

  it('shows only earned badges on a private profile visible to an accepted friend', async () => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      profileVisibility: 'private',
      friendshipStatus: 'friends',
      badges: [firstBook],
    });

    const wrapper = await mountView();
    await flushPromises();

    const section = wrapper.get('section[aria-labelledby="achievements-title"]');
    expect(section.findAll('li')).toHaveLength(1);
    expect(section.get('h3').text()).toBe('First Book');
    expect(section.get('time').text()).toBe('14 Nov 2026');
    expect(section.text()).not.toContain(firstBook.description);
  });

  it('hides badges with the reading stats when the reader keeps their stats from me (#287)', async () => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      friendshipStatus: 'friends',
      hiddenParts: ['stats'],
      badges: [firstBook],
    });

    const wrapper = await mountView();
    await flushPromises();

    expect(wrapper.find('section[aria-labelledby="achievements-title"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('Reading stats');
  });

  it('shows an earned secret badge and omits locked slots on another reader’s visible profile', async () => {
    const iconUrl =
      'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E';
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      badges: [
        {
          id: 'sample-award',
          name: 'Sample award',
          description: 'Complete the sample milestone.',
          earnedAt: firstBook.earnedAt,
          icon: 'sample',
          iconUrl,
        },
        // Simulate a stray catalogue entry in a response that should only contain awards.
        { id: 'opaque-slot-a', name: '???', earnedAt: null },
        { id: 'opaque-slot-b', name: '???', earnedAt: null },
      ],
    } as ApiUserProfile);

    const wrapper = await mountView();
    await flushPromises();

    const section = wrapper.get('section[aria-labelledby="achievements-title"]');
    expect(section.findAll('li')).toHaveLength(1);
    expect(section.text()).not.toContain('???');
    expect(section.get('h3').text()).toBe('Sample award');
    expect(section.get('img').attributes('src')).toBe(iconUrl);
    expect(section.text()).toContain('Complete the sample milestone.');
    expect(section.get('time').attributes('datetime')).toBe(firstBook.earnedAt);
  });

  it('shows my own rating under a friend review of a book we both rated', async () => {
    api.getUserProfile.mockResolvedValueOnce({ ...mockProfile, friendshipStatus: 'friends' });
    const review = (id: string, title: string, rating: number): ApiProfileReview => ({
      book: { id, title, coverUrl: null },
      rating,
      comment: null,
      updatedAt: '2026-11-10T10:00:00.000Z',
    });
    api.getUserReviews.mockImplementation(async (userId: string) =>
      userId === ME
        ? [review('b-1', 'Emma', 3)]
        : [review('b-1', 'Emma', 5), review('b-2', 'Dune', 4)],
    );

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    const items = wrapper.findAll('.profile-reviews .item');
    expect(items).toHaveLength(2);
    expect(items[0]!.get('.mine').text()).toContain('You gave it');
    expect(items[0]!.get('.mine .stars').attributes('aria-label')).toBe('3 out of 5');
    expect(items[1]!.find('.mine').exists()).toBe(false);
    api.getUserReviews.mockReset();
    api.getUserReviews.mockImplementation(async () => []);
  });

  it('sends a friend request when Add friend is clicked', async () => {
    api.getUserProfile.mockResolvedValueOnce({ ...mockProfile, friendshipStatus: 'none' });
    api.sendFriendRequest.mockResolvedValueOnce({
      id: 'freq-1',
      requesterId: 'viewer-1',
      addresseeId: 'u-123',
      status: 'pending',
      createdAt: '2026-11-14T00:00:00.000Z',
      respondedAt: null,
    });

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    const addBtn = wrapper.get('.action-button.primary');
    await addBtn.trigger('click');
    await flushPromises();

    expect(api.sendFriendRequest).toHaveBeenCalledWith('u-123');
    expect(wrapper.text()).toContain('Friend request sent');
  });

  it('displays pending sent request status', async () => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      friendshipStatus: 'pending_sent',
      friendRequestId: 'freq-1',
    });

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    expect(wrapper.find('.status-badge.pending').exists()).toBe(true);
    expect(wrapper.text()).toContain('Friend request sent');
  });

  it('allows accepting a pending received friend request', async () => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      friendshipStatus: 'pending_received',
      friendRequestId: 'freq-2',
    });
    api.acceptFriendRequest.mockResolvedValueOnce({
      id: 'freq-2',
      requesterId: 'u-123',
      addresseeId: 'viewer-1',
      status: 'accepted',
      createdAt: '2026-11-14T00:00:00.000Z',
      respondedAt: '2026-11-14T00:01:00.000Z',
    });

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    expect(wrapper.text()).toContain('Accept request');
    expect(wrapper.text()).toContain('Decline');

    // After accepting, the profile is loaded again for the streak and books it now shows.
    api.getUserProfile.mockResolvedValueOnce({ ...mockProfile, friendshipStatus: 'friends' });
    const acceptBtn = wrapper.get('.action-button.primary');
    await acceptBtn.trigger('click');
    await flushPromises();

    expect(api.acceptFriendRequest).toHaveBeenCalledWith('freq-2');
    expect(wrapper.text()).toContain('Friends');
    expect(wrapper.get('.streak .count').text()).toBe('5 days in a row');
  });

  it('allows declining a pending received friend request', async () => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      friendshipStatus: 'pending_received',
      friendRequestId: 'freq-2',
    });
    api.declineFriendRequest.mockResolvedValueOnce();

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    const declineBtn = wrapper.get('.action-button.secondary');
    await declineBtn.trigger('click');
    await flushPromises();

    expect(api.declineFriendRequest).toHaveBeenCalledWith('freq-2');
    expect(wrapper.text()).toContain('Add friend');
  });

  it('displays confirmed friends and allows removing friend after confirming', async () => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      friendshipStatus: 'friends',
    });
    // #287: after removing, the page asks again what a stranger may see.
    api.getUserProfile.mockResolvedValueOnce(mockProfile);
    api.removeFriend.mockResolvedValueOnce();

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    expect(wrapper.text()).toContain('Friends');

    const removeBtn = wrapper.get('.remove-friend-button');
    await removeBtn.trigger('click');
    await flushPromises();

    expect(window.confirm).toHaveBeenCalledWith('Remove Alice Wonderland from your friends?');
    expect(api.removeFriend).toHaveBeenCalledWith('u-123');
    expect(wrapper.text()).toContain('Add friend');
  });

  it('does not remove a friend when the reader cancels the confirmation', async () => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      friendshipStatus: 'friends',
    });
    vi.mocked(window.confirm).mockReturnValue(false);

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    await wrapper.get('.remove-friend-button').trigger('click');
    await flushPromises();

    expect(api.removeFriend).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Friends');
  });

  it('displays private profile message and hides activity when isVisible is false', async () => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      profileVisibility: 'private',
      isVisible: false,
      friendshipStatus: 'none',
      totalMinutes: 0,
      sessionsCount: 0,
      streak: null,
      books: null,
      // The visibility flag must win even if the payload contains badge data.
      badges: [firstBook],
    });

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    expect(wrapper.find('.private-card').exists()).toBe(true);
    expect(wrapper.text()).toContain('This profile is private');
    expect(wrapper.text()).toContain('Send a friend request to @alice_reads');

    // Stats and reviews are hidden
    expect(wrapper.find('.reading-time').exists()).toBe(false);
    expect(wrapper.find('.reading-speed').exists()).toBe(false);
    expect(wrapper.find('.streak').exists()).toBe(false);
    expect(wrapper.find('.profile-reviews').exists()).toBe(false);
    expect(wrapper.find('section[aria-labelledby="achievements-title"]').exists()).toBe(false);
  });

  it('shows the error and retries when the profile fails to load', async () => {
    api.getUserProfile.mockRejectedValueOnce(new Error('Server unavailable'));
    api.getUserProfile.mockResolvedValueOnce({ ...mockProfile });

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    expect(wrapper.get('.state-title').text()).toBe('Unable to load profile');
    expect(wrapper.get('.error-text').text()).toBe('Server unavailable');

    await wrapper.get('.retry-button').trigger('click');
    await flushPromises();

    expect(api.getUserProfile).toHaveBeenCalledTimes(2);
    expect(wrapper.get('.name').text()).toBe('Alice Wonderland');
  });

  it('uses a generic message for a non-Error failure', async () => {
    api.getUserProfile.mockRejectedValueOnce('boom');

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    expect(wrapper.get('.error-text').text()).toBe('Failed to load user profile');
  });

  it('shows the profile without reviews when the reviews fail to load', async () => {
    api.getUserProfile.mockResolvedValueOnce({ ...mockProfile });
    api.getUserReviews.mockRejectedValueOnce(new Error('offline'));

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    expect(wrapper.get('.name').text()).toBe('Alice Wonderland');
    expect(wrapper.text()).not.toContain('Pride and Prejudice');
  });

  it('uses the first two letters of a one-word name as initials', async () => {
    api.getUserProfile.mockResolvedValueOnce({ ...mockProfile, displayName: 'alice' });

    const wrapper = await mountView('alice_reads');
    await flushPromises();

    expect(wrapper.text()).toContain('AL');
  });

  it('loads the new profile when the username changes', async () => {
    api.getUserProfile.mockResolvedValueOnce({ ...mockProfile });
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      id: 'u-456',
      username: 'bob',
      displayName: 'Bob Builder',
    });

    const wrapper = await mountView('alice_reads');
    await flushPromises();
    await wrapper.setProps({ username: 'bob' });
    await flushPromises();

    expect(api.getUserProfile).toHaveBeenLastCalledWith('bob');
    expect(wrapper.get('.name').text()).toBe('Bob Builder');
  });

  it.each([
    ['sendFriendRequest', 'none', null, '.action-button.primary'],
    ['acceptFriendRequest', 'pending_received', 'freq-2', '.action-button.primary'],
    ['declineFriendRequest', 'pending_received', 'freq-2', '.action-button.secondary'],
    ['removeFriend', 'friends', null, '.remove-friend-button'],
  ] as const)('shows the error when %s fails', async (method, status, requestId, selector) => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      friendshipStatus: status,
      friendRequestId: requestId,
    });
    api[method].mockRejectedValueOnce(new Error(`${method} failed`));

    const wrapper = await mountView('alice_reads');
    await flushPromises();
    await wrapper.get(selector).trigger('click');
    await flushPromises();

    expect(wrapper.get('.action-error').text()).toBe(`${method} failed`);
  });

  it.each([
    ['sendFriendRequest', 'none', null, '.action-button.primary', 'Failed to send friend request'],
    [
      'acceptFriendRequest',
      'pending_received',
      'freq-2',
      '.action-button.primary',
      'Failed to accept friend request',
    ],
    [
      'declineFriendRequest',
      'pending_received',
      'freq-2',
      '.action-button.secondary',
      'Failed to decline friend request',
    ],
    ['removeFriend', 'friends', null, '.remove-friend-button', 'Failed to remove friend'],
  ] as const)(
    'shows a generic message when %s fails without an Error',
    async (method, status, requestId, selector, message) => {
      api.getUserProfile.mockResolvedValueOnce({
        ...mockProfile,
        friendshipStatus: status,
        friendRequestId: requestId,
      });
      api[method].mockRejectedValueOnce('nope');

      const wrapper = await mountView('alice_reads');
      await flushPromises();
      await wrapper.get(selector).trigger('click');
      await flushPromises();

      expect(wrapper.get('.action-error').text()).toBe(message);
    },
  );

  it('still becomes friends when the reviews fail to load after accepting', async () => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      isVisible: false,
      friendshipStatus: 'pending_received',
      friendRequestId: 'freq-2',
    });
    api.acceptFriendRequest.mockResolvedValueOnce({
      id: 'freq-2',
      requesterId: 'u-123',
      addresseeId: 'viewer-1',
      status: 'accepted',
      createdAt: '2026-11-14T00:00:00.000Z',
      respondedAt: '2026-11-14T00:01:00.000Z',
    });
    api.getUserReviews.mockRejectedValueOnce(new Error('offline'));

    const wrapper = await mountView('alice_reads');
    await flushPromises();
    api.getUserProfile.mockRejectedValueOnce(new Error('offline'));
    await wrapper.get('.action-button.primary').trigger('click');
    await flushPromises();

    expect(wrapper.find('.remove-friend-button').exists()).toBe(true);
    expect(wrapper.find('.private-card').exists()).toBe(false);
  });

  it('hides a private profile again after removing the friend', async () => {
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      profileVisibility: 'private',
      friendshipStatus: 'friends',
    });
    api.getUserProfile.mockResolvedValueOnce({
      ...mockProfile,
      profileVisibility: 'private',
      isVisible: false,
      hiddenParts: ['books', 'stats', 'reviews', 'friendsList'],
      streak: null,
      books: null,
    });
    api.removeFriend.mockResolvedValueOnce();

    const wrapper = await mountView('alice_reads');
    await flushPromises();
    expect(wrapper.find('.private-card').exists()).toBe(false);

    await wrapper.get('.remove-friend-button').trigger('click');
    await flushPromises();

    expect(wrapper.find('.private-card').exists()).toBe(true);
    expect(wrapper.find('.profile-reviews').exists()).toBe(false);
  });

  describe("each part follows the reader's privacy (#287)", () => {
    it('shows the books but hides stats and reviews the reader keeps from strangers', async () => {
      api.getUserProfile.mockResolvedValueOnce({
        ...mockProfile,
        profileVisibility: 'private',
        hiddenParts: ['stats', 'reviews', 'friendsList'],
        books: [libraryItem('b1', 'Dune', 'finished', 400)],
        streak: null,
        totalMinutes: 0,
        sessionsCount: 0,
      });

      const wrapper = await mountView('alice_reads');
      await flushPromises();

      expect(wrapper.find('.private-card').exists()).toBe(false);
      expect(wrapper.text()).toContain('Dune');
      expect(wrapper.find('.streak').exists()).toBe(false);
      expect(wrapper.find('.reading-time').exists()).toBe(false);
      expect(wrapper.find('[aria-label="Reading stats"]').exists()).toBe(true);
      expect(wrapper.find('[aria-label="Reviews"]').text()).toContain(
        'Alice only shares their ratings and reviews with friends.',
      );
      // Reviews the reader hides are not even asked for.
      expect(api.getUserReviews).not.toHaveBeenCalledWith('u-123');
    });

    it('hides the books but shows stats and reviews', async () => {
      api.getUserProfile.mockResolvedValueOnce({
        ...mockProfile,
        friendshipStatus: 'friends',
        hiddenParts: ['books'],
        books: null,
      });

      const wrapper = await mountView('alice_reads');
      await flushPromises();

      expect(wrapper.find('.streak').exists()).toBe(true);
      expect(wrapper.find('.reading-time').exists()).toBe(true);
      expect(wrapper.find('[aria-label="Books"]').text()).toContain(
        'Alice keeps their books and shelves to themselves.',
      );
      expect(api.getUserReviews).toHaveBeenCalledWith('u-123');
    });

    it("shows the reader's friends when they share them, read-only", async () => {
      api.getUserProfile.mockResolvedValueOnce({
        ...mockProfile,
        friends: [{ userId: 'u-rui', displayName: 'Rui Costa', username: 'rui' }],
      });

      const wrapper = await mountView('alice_reads');
      await flushPromises();

      const friends = wrapper.get('[aria-labelledby="friends-title"]');
      expect(friends.text()).toContain('Rui Costa');
      expect(friends.find('button').exists()).toBe(false);
    });

    it('shows a lock card when the friends list is hidden from me', async () => {
      api.getUserProfile.mockResolvedValueOnce({
        ...mockProfile,
        hiddenParts: ['friendsList'],
        friends: null,
      });

      const wrapper = await mountView('alice_reads');
      await flushPromises();

      expect(wrapper.find('[aria-labelledby="friends-title"]').exists()).toBe(false);
      expect(wrapper.get('[aria-label="Friends"]').text()).toContain(
        'Alice only shares their friends list with friends.',
      );
    });

    it('tells a friend when the whole profile is kept to the reader', async () => {
      api.getUserProfile.mockResolvedValueOnce({
        ...mockProfile,
        friendshipStatus: 'friends',
        isVisible: false,
        hiddenParts: ['books', 'stats', 'reviews', 'friendsList'],
        streak: null,
        books: null,
      });

      const wrapper = await mountView('alice_reads');
      await flushPromises();

      expect(wrapper.find('.private-card').text()).toContain(
        '@alice_reads keeps their reading activity and reviews to themselves.',
      );
    });

    it('hides the whole profile when it cannot be reloaded after removing the friend', async () => {
      api.getUserProfile.mockResolvedValueOnce({
        ...mockProfile,
        friendshipStatus: 'friends',
      });
      api.getUserProfile.mockRejectedValueOnce(new Error('offline'));
      api.removeFriend.mockResolvedValueOnce();

      const wrapper = await mountView('alice_reads');
      await flushPromises();
      await wrapper.get('.remove-friend-button').trigger('click');
      await flushPromises();

      expect(wrapper.find('.private-card').exists()).toBe(true);
    });
  });
});
