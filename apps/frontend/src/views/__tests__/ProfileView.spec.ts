// @req F-PROF-01 F-READ-04 F-GRP-04 F-PROF-02 F-SOC-01 F-GAM-01 F-RET-01 F-READ-05 F-READ-02
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import router from '@/router';
import {
  ApiError,
  type ApiBadgeCatalogueEntry,
  type ApiChallengeGroup,
  type ApiChallengeGroupDetail,
  type ApiFriend,
  type ApiLibraryItem,
  type ApiMe,
  type ApiProfileReview,
  type ApiReadingStats,
  type ApiRecap,
  type ApiRecapList,
  type ApiStreak,
  type ApiUserProfile,
} from '@/services/api';
import type { FolderSummary } from '@/types/library';
import ProfileView from '../ProfileView.vue';

const getReadingStats = vi.hoisted(() => vi.fn<() => Promise<ApiReadingStats>>());
const getStreak = vi.hoisted(() => vi.fn<() => Promise<ApiStreak>>());
const EMPTY_READING_STATS: ApiReadingStats = {
  totalMinutes: 0,
  sessionsCount: 0,
  readingSpeed: {
    pagesPerMinute: null,
    displayPagesPerMinute: null,
    eligibleSessions: 0,
    additionalSessionsRequired: 5,
  },
};

const AVAILABLE_READING_STATS: ApiReadingStats = {
  totalMinutes: 150,
  sessionsCount: 5,
  readingSpeed: {
    pagesPerMinute: 0.8,
    displayPagesPerMinute: 0.8,
    eligibleSessions: 5,
    additionalSessionsRequired: 0,
  },
};

const ME: ApiMe = {
  id: 'me-id',
  email: 'eleanor@example.com',
  username: 'eleanorreads',
  displayName: 'Eleanor Whitmore',
  timezone: 'Europe/Lisbon',
  photoUrl: null,
  profileVisibility: 'public',
  createdAt: '2026-03-01T10:00:00.000Z',
};

const api = vi.hoisted(() => ({
  getMe: vi.fn<() => Promise<ApiMe>>(),
  getBadges: vi.fn<() => Promise<ApiBadgeCatalogueEntry[]>>(),
  getUserProfile: vi.fn<(username: string) => Promise<ApiUserProfile>>(),
  getUserReviews: vi.fn<(userId: string) => Promise<ApiProfileReview[]>>(async () => []),
  getUserLibrary: vi.fn<() => Promise<ApiLibraryItem[]>>(async () => []),
  getLibraryFolders: vi.fn<() => Promise<FolderSummary[]>>(async () => []),
  getUserGroups: vi.fn<() => Promise<ApiChallengeGroup[]>>(async () => []),
  getChallengeGroup: vi.fn<(id: string) => Promise<ApiChallengeGroupDetail>>(),
  getFriendList: vi.fn<() => Promise<ApiFriend[]>>(async () => []),
  removeFriend: vi.fn<(userId: string) => Promise<void>>(async () => {}),
  updateMe: vi.fn<(payload: { profileVisibility: 'public' | 'private' }) => Promise<ApiMe>>(),
  getRecaps: vi.fn<() => Promise<ApiRecapList>>(async () => ({ monthly: [], yearly: [] })),
  getRecap: vi.fn<(period: string) => Promise<ApiRecap>>(),
  getReadingGoals: vi.fn<(year?: number) => Promise<unknown[]>>(async () => []),
}));

vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  getReadingStats,
  getStreak,
  ...api,
}));

function mountView() {
  return mount(ProfileView, { global: { plugins: [router] } });
}

const item = (
  id: string,
  title: string,
  status: ApiLibraryItem['status'],
  updatedAt: string,
  folderIds: string[] = [],
): ApiLibraryItem => ({
  id: `li-${id}`,
  book: {
    id,
    title,
    authors: ['Jane Austen'],
    description: null,
    isbn13: null,
    pageCount: 400,
    coverUrl: id === 'emma' ? 'https://covers.example/emma.jpg' : null,
  },
  status,
  currentPage: status === 'finished' ? 400 : 100,
  updatedAt,
  folderIds,
});

beforeEach(() => {
  api.getMe.mockResolvedValue(ME);
  api.getBadges.mockResolvedValue([]);
  api.getUserProfile.mockResolvedValue({
    bio: 'Usually somewhere between a cup of tea and one more chapter.',
  } as ApiUserProfile);
});

describe('ProfileView reader and books', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows the signed-in reader on the bookplate', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    const wrapper = mountView();
    await flushPromises();

    expect(api.getUserProfile).toHaveBeenCalledWith('eleanorreads');
    expect(wrapper.get('.name').text()).toBe('Eleanor Whitmore');
    expect(wrapper.text()).toContain('@eleanorreads');
    expect(wrapper.text()).toContain('one more chapter');
    expect(wrapper.text()).toContain('Public profile');
  });

  it('displays the badge name and earned date on my profile', async () => {
    const earnedAt = '2026-11-14T00:15:00.000Z';
    api.getBadges.mockResolvedValueOnce([
      {
        id: 'first-book',
        name: 'First Book',
        description: 'Finish one book.',
        earnedAt,
        progress: 2,
        target: 1,
        unit: 'books',
      },
    ]);

    const wrapper = mountView();
    await flushPromises();

    const section = wrapper.get('section[aria-labelledby="achievements-title"]');
    expect(api.getBadges).toHaveBeenCalledOnce();
    expect(section.get('h2').text()).toBe('Badges and achievements');
    expect(section.get('h3').text()).toBe('First Book');
    expect(section.get('time').text()).toBe('14 Nov 2026');
    expect(section.get('time').attributes('datetime')).toBe(earnedAt);
    expect(section.text()).not.toContain('2/1');
  });

  it('displays the unlock condition and live progress for an unearned badge', async () => {
    api.getBadges.mockResolvedValueOnce([
      {
        id: 'week-warrior',
        name: 'Week Warrior',
        description: 'Reach a seven-day reading streak.',
        earnedAt: null,
        progress: 4,
        target: 7,
        unit: 'days',
      },
    ]);

    const wrapper = mountView();
    await flushPromises();

    const section = wrapper.get('section[aria-labelledby="achievements-title"]');
    expect(section.get('h3').text()).toBe('Week Warrior');
    expect(section.text()).toContain('Reach a seven-day reading streak.');
    expect(section.text()).toContain('4/7 days');
    expect(section.find('time').exists()).toBe(false);
  });

  it('uses the opaque secret placeholder with a generic icon and no details', async () => {
    api.getBadges.mockResolvedValueOnce([
      { id: 'opaque-slot-a', name: '???', earnedAt: null },
      { id: 'opaque-slot-b', name: '???', earnedAt: null },
      { id: 'opaque-slot-c', name: '???', earnedAt: null },
    ]);

    const wrapper = mountView();
    await flushPromises();

    const cards = wrapper.findAll('section[aria-labelledby="achievements-title"] li');
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      expect(card.text()).toBe('???');
      expect(card.get('svg.locked-icon').attributes('aria-hidden')).toBe('true');
      expect(card.find('img, .note, .progress, time').exists()).toBe(false);
    }
  });

  it('shows the icon, condition and earned date supplied by the API after a secret unlocks', async () => {
    const iconUrl =
      'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E';
    const earnedAt = '2026-11-14T00:15:00.000Z';
    api.getBadges.mockResolvedValueOnce([
      {
        id: 'sample-award',
        name: 'Sample award',
        description: 'Complete the sample milestone.',
        icon: 'sample',
        iconUrl,
        earnedAt,
        progress: 1,
        target: 1,
        unit: 'sessions',
      },
    ]);

    const wrapper = mountView();
    await flushPromises();

    const card = wrapper.get('section[aria-labelledby="achievements-title"] li.earned');
    expect(card.get('h3').text()).toBe('Sample award');
    expect(card.get('img').attributes('src')).toBe(iconUrl);
    expect(card.text()).toContain('Complete the sample milestone.');
    expect(card.get('time').text()).toBe('14 Nov 2026');
    expect(card.get('time').attributes('datetime')).toBe(earnedAt);
    expect(card.find('.locked-icon, .progress').exists()).toBe(false);
  });

  it('switches the profile to private from the bookplate (F-PROF-02)', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    api.updateMe.mockResolvedValueOnce({ ...ME, profileVisibility: 'private' });
    const wrapper = mountView();
    await flushPromises();

    await wrapper.get('button.privacy').trigger('click');
    await flushPromises();

    expect(api.updateMe).toHaveBeenCalledWith({ profileVisibility: 'private' });
    expect(wrapper.get('button.privacy').text()).toContain('Private, friends only');
  });

  it('closes the profile editor once the bio is saved (F-PROF-01)', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    api.updateMe.mockResolvedValueOnce({ ...ME, bio: 'New bio' } as ApiMe);
    const wrapper = mountView();
    await flushPromises();

    await wrapper.get('button.edit-button').trigger('click');
    expect(wrapper.find('.editor').exists()).toBe(true);

    await wrapper.get('#profile-bio').setValue('New bio');
    await wrapper.get('form.bio').trigger('submit');
    await flushPromises();

    expect(api.updateMe).toHaveBeenCalledWith({ bio: 'New bio' });
    expect(wrapper.find('.editor').exists()).toBe(false);
  });

  it('keeps the visibility and says so when the switch fails', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    api.updateMe.mockRejectedValueOnce(new Error('offline'));
    const wrapper = mountView();
    await flushPromises();

    await wrapper.get('button.privacy').trigger('click');
    await flushPromises();

    expect(wrapper.get('button.privacy').text()).toContain('Public profile');
    expect(wrapper.get('[role="alert"]').text()).toContain(
      'could not change who sees your profile',
    );
  });

  it('shows an error instead of a mock reader when the profile cannot be loaded', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    api.getMe.mockRejectedValueOnce(new Error('offline'));
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('.band').exists()).toBe(false);
    expect(wrapper.get('[role="alert"]').text()).toContain('We could not load your profile');
  });

  it('builds currently reading, the shelf, recently added and folders from the library', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    api.getUserLibrary.mockResolvedValueOnce([
      item('emma', 'Emma', 'in-progress', '2026-11-16T00:00:00Z', ['f1']),
      item('persuasion', 'Persuasion', 'finished', '2026-11-10T00:00:00Z', ['f1']),
      item('sense', 'Sense and Sensibility', 'not-started', '2026-11-01T00:00:00Z'),
    ]);
    api.getLibraryFolders.mockResolvedValueOnce([{ id: 'f1', name: 'Austen', count: 2 }]);
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.text()).toContain('Emma');
    expect(wrapper.get('.shelf-section .count').text()).toBe('1 finished');
    expect(wrapper.get('.spine').attributes('aria-label')).toBe('Persuasion by Jane Austen');
    expect(wrapper.findAll('.cover-grid li')).toHaveLength(3);
    expect(wrapper.get('.folders').text()).toContain('Austen');
    expect(wrapper.get('.folders').text()).toContain('2 books');
    // A real cover image is used when the catalogue has one.
    expect(wrapper.find('img[src="https://covers.example/emma.jpg"]').exists()).toBe(true);
  });

  it('shows the empty states for a reader with no books', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.get('.shelf-section .count').text()).toBe('0 finished');
    expect(wrapper.findAll('.cover-grid li')).toHaveLength(0);
  });
});

describe('ProfileView reading statistics', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows the minutes and sessions from the reading stats API', async () => {
    getReadingStats.mockResolvedValueOnce({
      ...EMPTY_READING_STATS,
      totalMinutes: 40,
      sessionsCount: 1,
    });
    const wrapper = mountView();
    await flushPromises();

    const readingTime = wrapper.get('.reading-time');
    expect(readingTime.get('.number').text()).toBe('40');
    expect(readingTime.text()).toContain('minutes');
    expect(readingTime.get('.sessions').text()).toBe('across 1 session');
  });

  it('shows the empty hint when no session has been finished', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    const wrapper = mountView();
    await flushPromises();

    const readingTime = wrapper.get('.reading-time');
    expect(readingTime.get('.number').text()).toBe('0');
    expect(readingTime.find('.sessions').exists()).toBe(false);
    expect(readingTime.text()).toContain('Start a reading session');
    expect(wrapper.get('.reading-speed .hint').text()).toBe(
      'Log 5 more reading sessions with pages to unlock your reading speed.',
    );
  });

  it('shows an empty reading time and an error, not mock data, when the API is unreachable', async () => {
    getReadingStats.mockRejectedValueOnce(new Error('offline'));
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.get('.reading-time .number').text()).toBe('0');
    expect(wrapper.find('.reading-time .sessions').exists()).toBe(false);
    expect(wrapper.get('[role="alert"]').text()).toContain('reading stats could not be loaded');
    const speed = wrapper.get('.reading-speed');
    expect(speed.text()).toContain('Reading speed could not be loaded.');
    expect(speed.find('.number').exists()).toBe(false);
    expect(speed.text()).not.toContain('unlock');
  });

  it('shows the available personal reading speed from the API', async () => {
    getReadingStats.mockResolvedValueOnce(AVAILABLE_READING_STATS);
    const wrapper = mountView();
    await flushPromises();

    const speed = wrapper.get('.reading-speed');
    expect(speed.get('h3').text()).toBe('Reading speed');
    expect(speed.get('.number').text()).toBe('0.8');
    expect(speed.get('.speed-value').text()).toBe('0.8 pages/minute');
    expect(speed.text()).not.toContain('unlock');
  });

  it.each([
    [3, 2, 'Log 2 more reading sessions with pages to unlock your reading speed.'],
    [4, 1, 'Log 1 more reading session with pages to unlock your reading speed.'],
  ])(
    'uses the remaining count for %i eligible sessions',
    async (eligibleSessions, additionalSessionsRequired, message) => {
      getReadingStats.mockResolvedValueOnce({
        totalMinutes: 240,
        sessionsCount: 8,
        readingSpeed: {
          pagesPerMinute: null,
          displayPagesPerMinute: null,
          eligibleSessions,
          additionalSessionsRequired,
        },
      });
      const wrapper = mountView();
      await flushPromises();

      const speed = wrapper.get('.reading-speed');
      expect(speed.get('h3').text()).toBe('Reading speed');
      expect(speed.get('.hint').text()).toBe(message);
      expect(speed.find('.number').exists()).toBe(false);
    },
  );

  it('keeps the profile skeleton until reading statistics load', async () => {
    let resolveStats!: (stats: ApiReadingStats) => void;
    getReadingStats.mockReturnValueOnce(
      new Promise<ApiReadingStats>((resolve) => {
        resolveStats = resolve;
      }),
    );
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.get('.page-skeleton[role="status"]').text()).toContain('Loading your profile');
    expect(wrapper.find('.reading-speed').exists()).toBe(false);

    resolveStats(AVAILABLE_READING_STATS);
    await flushPromises();
    expect(wrapper.find('.page-skeleton').exists()).toBe(false);
    expect(wrapper.get('.reading-speed .number').text()).toBe('0.8');
  });

  it('fetches updated statistics when returning to the profile after a reading session', async () => {
    getReadingStats.mockResolvedValueOnce(AVAILABLE_READING_STATS).mockResolvedValueOnce({
      totalMinutes: 180,
      sessionsCount: 6,
      readingSpeed: {
        pagesPerMinute: 165 / 180,
        displayPagesPerMinute: 0.92,
        eligibleSessions: 6,
        additionalSessionsRequired: 0,
      },
    });
    const placeholder = { template: '<p />' };
    const testRouter = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/profile', name: 'profile', component: ProfileView },
        { path: '/session/:bookId', name: 'active-session', component: placeholder },
        { path: '/library', name: 'library', component: placeholder },
        { path: '/library/:bookId', name: 'book-detail', component: placeholder },
        { path: '/groups', name: 'groups', component: placeholder },
        { path: '/explore', name: 'explore', component: placeholder },
      ],
    });
    await testRouter.push('/profile');
    const wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [testRouter] } });
    await flushPromises();
    expect(wrapper.get('.reading-speed .number').text()).toBe('0.8');
    expect(getReadingStats).toHaveBeenCalledTimes(1);

    await testRouter.push('/session/b1');
    await flushPromises();
    expect(wrapper.find('.reading-speed').exists()).toBe(false);

    await testRouter.push('/profile');
    await flushPromises();
    expect(getReadingStats).toHaveBeenCalledTimes(2);
    expect(wrapper.get('.reading-time .number').text()).toBe('180');
    expect(wrapper.get('.reading-time .sessions').text()).toBe('across 6 sessions');
    expect(wrapper.get('.reading-speed .number').text()).toBe('0.92');
    wrapper.unmount();
  });
});

describe('ProfileView reviews', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('lists the books I reviewed with their rating', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    api.getUserReviews.mockResolvedValueOnce([
      {
        book: { id: 'b1', title: 'Dune', coverUrl: null },
        rating: 4,
        comment: 'Great world building',
        updatedAt: '2026-11-13T00:00:00Z',
      },
    ]);
    const wrapper = mountView();
    await flushPromises();

    expect(api.getUserReviews).toHaveBeenCalledWith('me-id');
    const section = wrapper.get('.profile-reviews');
    expect(section.text()).toContain('Dune');
    expect(section.text()).toContain('Great world building');
    expect(section.get('.stars').attributes('aria-label')).toBe('4 out of 5');
  });

  it('hides the section when the reviews cannot be loaded', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    api.getUserReviews.mockRejectedValueOnce(new ApiError('This profile is private', 403));
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('.profile-reviews').exists()).toBe(false);
  });
});

describe('ProfileView logged-in user and streak', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('displays the logged-in user profile details in the bookplate', async () => {
    api.getMe.mockResolvedValueOnce({
      id: 'logged-in-user-id',
      email: 'reader@example.com',
      username: 'book_lover',
      displayName: 'Book Lover',
      timezone: 'Europe/Lisbon',
      photoUrl: null,
      profileVisibility: 'public',
      createdAt: '2026-05-15T12:00:00Z',
    });
    api.getUserProfile.mockResolvedValueOnce({ bio: 'Avid sci-fi reader' } as ApiUserProfile);
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.get('.plate .name').text()).toBe('Book Lover');
    expect(wrapper.get('.plate .secondary').text()).toContain('@book_lover');
    expect(wrapper.get('.plate .secondary').text()).toContain('reading since May 2026');
    expect(wrapper.get('.plate .bio').text()).toBe('Avid sci-fi reader');
    expect(wrapper.get('.plate .avatar').text()).toBe('BL');
  });

  it('renders the streak calendar from the streak API', async () => {
    const days = Array.from({ length: 28 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      read: i >= 20, // last 8 days read
    }));

    getStreak.mockResolvedValueOnce({
      current: 8,
      longest: 15,
      readToday: true,
      lastReadDate: '2026-11-28',
      streakType: 'daily',
      freezesLeft: 0,
      days,
    });

    const wrapper = mountView();
    await flushPromises();

    const streakEl = wrapper.get('.streak');
    expect(streakEl.get('.count').text()).toBe('8 days in a row');
    expect(streakEl.get('.best').text()).toBe('Best 15 days');
    // Streak freeze is not built yet, so the profile does not mention it.
    expect(streakEl.text()).not.toContain('freeze');
    const readDays = wrapper.findAll('.streak .day.read');
    expect(readDays.length).toBe(8);
  });

  it('shows an error and empty streak, not mock data, when the API fails', async () => {
    api.getMe.mockRejectedValueOnce(new Error('Network error'));
    getStreak.mockRejectedValueOnce(new Error('Network error'));

    const wrapper = mountView();
    await flushPromises();

    // No made-up reader or streak is shown in place of real data.
    expect(wrapper.find('.plate').exists()).toBe(false);
    expect(wrapper.get('[role="alert"]').text()).toContain('could not load your profile');
    expect(wrapper.get('.streak .unavailable').text()).toContain('could not be loaded');
    expect(wrapper.findAll('.streak .day.read').length).toBe(0);
  });

  it('shows no error when everything loads', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    getStreak.mockResolvedValueOnce({
      current: 0,
      longest: 0,
      readToday: false,
      lastReadDate: null,
      streakType: 'daily',
      freezesLeft: 0,
      days: [],
    });
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.get('.plate .name').text()).toBe('Eleanor Whitmore');
  });
});

describe('ProfileView challenges won', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  const finished = (id: string, status: ApiChallengeGroup['status'], top: string) =>
    ({
      id,
      status,
      standings: [
        { userId: top, score: 50 },
        { userId: top === 'me-id' ? 'ana' : 'me-id', score: 10 },
      ],
    }) as unknown as ApiChallengeGroupDetail;

  it('counts the finished challenges the reader won', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    const groups = [
      finished('g1', 'completed', 'me-id'),
      finished('g2', 'completed', 'me-id'),
      finished('g3', 'completed', 'ana'),
      finished('g4', 'active', 'me-id'),
    ];
    api.getUserGroups.mockResolvedValueOnce(groups as unknown as ApiChallengeGroup[]);
    api.getChallengeGroup.mockImplementation(async (id) => groups.find((g) => g.id === id)!);

    const wrapper = mountView();
    await flushPromises();

    expect(api.getChallengeGroup).not.toHaveBeenCalledWith('g4');
    expect(wrapper.get('.challenges').text()).toContain('2 challenges won');
  });

  it('shows no wins when the groups cannot be loaded', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    api.getUserGroups.mockRejectedValueOnce(new Error('offline'));

    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.get('.challenges').text()).toContain('No challenges won yet');
  });
});

describe('ProfileView friends (F-SOC-01)', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows the reader’s friends inside the profile', async () => {
    getReadingStats.mockResolvedValueOnce(EMPTY_READING_STATS);
    api.getFriendList.mockResolvedValueOnce([
      { userId: 'u-ana', displayName: 'Ana Silva', username: 'ana.silva' },
    ]);
    const wrapper = mountView();
    await flushPromises();

    expect(api.getFriendList).toHaveBeenCalledOnce();
    expect(wrapper.get('#friends-title').text()).toBe('Friends');
    expect(wrapper.get('.friend').text()).toContain('Ana Silva');
    expect(wrapper.get('.friend').text()).toContain('@ana.silva');
  });
});

describe('ProfileView recaps (F-RET-01)', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows the newest recap, a month that is over, and links to it', async () => {
    getReadingStats.mockResolvedValueOnce({
      totalMinutes: 0,
      sessionsCount: 0,
      readingSpeed: {
        pagesPerMinute: null,
        displayPagesPerMinute: null,
        eligibleSessions: 0,
        additionalSessionsRequired: 5,
      },
    });
    api.getRecaps.mockResolvedValueOnce({
      monthly: [
        {
          period: '2026-11',
          kind: 'month',
          booksFinished: 1,
          countedMinutes: 90,
          freshStart: false,
        },
        { period: '2026-10', kind: 'month', booksFinished: 0, countedMinutes: 0, freshStart: true },
      ],
      yearly: [],
    });
    api.getRecap.mockResolvedValueOnce({
      period: '2026-11',
      kind: 'month',
      firstDay: '2026-11-01',
      lastDay: '2026-11-30',
      freshStart: false,
      booksFinished: [
        {
          id: 'emma',
          title: 'Emma',
          authors: ['Jane Austen'],
          coverUrl: null,
          finishedOn: '2026-11-09',
          rating: 5,
        },
      ],
      pagesRead: 120,
      countedMinutes: 90,
      readingDays: 3,
      readingDates: [],
      longestStreak: 2,
      longestSessionMinutes: 40,
      averageRating: 5,
      topRatedBook: null,
      challengesJoined: 0,
      challengesWon: 0,
      badges: [],
    });
    const wrapper = mountView();
    await flushPromises();

    expect(api.getRecap).toHaveBeenCalledWith('2026-11');
    expect(wrapper.get('#recap-title-2026-11').text()).toBe('November recap');
    expect(wrapper.text()).toContain('1 book, 1 h 30 min read');
    expect(wrapper.get('.recap .card-link').attributes('href')).toBe('/profile/recaps/2026-11');
    expect(wrapper.findAll('section.recap')).toHaveLength(1);
  });

  it('on 1 January also shows the recap of the year that just ended', async () => {
    getReadingStats.mockResolvedValueOnce({
      totalMinutes: 0,
      sessionsCount: 0,
      readingSpeed: {
        pagesPerMinute: null,
        displayPagesPerMinute: null,
        eligibleSessions: 0,
        additionalSessionsRequired: 5,
      },
    });
    api.getRecaps.mockResolvedValueOnce({
      monthly: [
        {
          period: '2026-12',
          kind: 'month',
          booksFinished: 2,
          countedMinutes: 300,
          freshStart: false,
        },
      ],
      yearly: [
        {
          period: '2026',
          kind: 'year',
          booksFinished: 24,
          countedMinutes: 4300,
          freshStart: false,
        },
      ],
    });
    const base = {
      freshStart: false,
      booksFinished: [],
      pagesRead: 0,
      readingDays: 0,
      readingDates: [],
      longestStreak: 0,
      longestSessionMinutes: 0,
      averageRating: null,
      topRatedBook: null,
      challengesJoined: 0,
      challengesWon: 0,
      badges: [],
    };
    api.getRecap.mockImplementation(async (period: string) =>
      period === '2026'
        ? {
            ...base,
            period,
            kind: 'year',
            firstDay: '2026-01-01',
            lastDay: '2026-12-31',
            countedMinutes: 4300,
            challengesWon: 2,
          }
        : {
            ...base,
            period,
            kind: 'month',
            firstDay: '2026-12-01',
            lastDay: '2026-12-31',
            countedMinutes: 300,
          },
    );
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.get('#recap-title-2026-12').text()).toBe('December recap');
    expect(wrapper.get('#recap-title-2026').text()).toBe('2026 recap');
    expect(wrapper.text()).toContain('71 h 40 min read, 2 challenges won');
    expect(wrapper.get('#recap-title-2026 .card-link').attributes('href')).toBe(
      '/profile/recaps/2026',
    );
    expect(wrapper.findAll('a[href="/profile/recaps"]')).toHaveLength(1);
    api.getRecap.mockReset();
  });

  it('keeps the empty recap card before the first recap or when it cannot be loaded', async () => {
    getReadingStats.mockResolvedValueOnce({
      totalMinutes: 0,
      sessionsCount: 0,
      readingSpeed: {
        pagesPerMinute: null,
        displayPagesPerMinute: null,
        eligibleSessions: 0,
        additionalSessionsRequired: 5,
      },
    });
    api.getRecaps.mockRejectedValueOnce(new Error('offline'));
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.get('#recap-title-none').text()).toBe('Monthly recap');
    expect(api.getRecap).not.toHaveBeenCalled();
  });
});

describe('ProfileView reading goals (#263)', () => {
  it("shows this year's goals as the last section of the profile", async () => {
    const wrapper = mountView();
    await flushPromises();

    const sections = wrapper.findAll('section');
    expect(sections[sections.length - 1]!.attributes('aria-labelledby')).toBe('goals-title');
    expect(api.getReadingGoals).toHaveBeenCalledWith(new Date().getUTCFullYear());
  });
});
