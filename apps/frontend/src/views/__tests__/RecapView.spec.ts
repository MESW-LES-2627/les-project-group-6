// @req F-RET-01
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import router from '@/router';
import { ApiError, type ApiRecap, type ApiRecapList } from '@/services/api';
import RecapView from '../RecapView.vue';

const api = vi.hoisted(() => ({
  getRecap: vi.fn<(period: string) => Promise<ApiRecap>>(),
  getRecaps: vi.fn<() => Promise<ApiRecapList>>(),
}));

vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  ...api,
}));

const book = (id: string, title: string, finishedOn: string, rating: number | null) => ({
  id,
  title,
  authors: ['Jane Austen'],
  coverUrl: null,
  finishedOn,
  rating,
});

const NOVEMBER: ApiRecap = {
  period: '2026-11',
  kind: 'month',
  firstDay: '2026-11-01',
  lastDay: '2026-11-30',
  freshStart: false,
  booksFinished: [
    book('emma', 'Emma', '2026-11-09', 5),
    book('persuasion', 'Persuasion', '2026-11-20', 4),
  ],
  pagesRead: 840,
  countedMinutes: 860,
  readingDays: 12,
  readingDates: ['2026-11-01', '2026-11-02', '2026-11-03'],
  longestStreak: 6,
  longestSessionMinutes: 70,
  averageRating: 4.5,
  topRatedBook: book('emma', 'Emma', '2026-11-09', 5),
  challengesJoined: 3,
  challengesWon: 1,
  badges: [],
};

const YEAR: ApiRecap = {
  ...NOVEMBER,
  period: '2026',
  kind: 'year',
  firstDay: '2026-01-01',
  lastDay: '2026-12-31',
  booksFinished: Array.from({ length: 20 }, (_, i) =>
    book(`b${i}`, `Book ${i}`, `2026-${String((i % 12) + 1).padStart(2, '0')}-10`, null),
  ),
  pagesRead: 6800,
  countedMinutes: 4300,
  readingDays: 6,
  readingDates: [
    '2026-03-01',
    '2026-03-02',
    '2026-03-03',
    '2026-03-10',
    '2026-07-04',
    '2026-12-31',
  ],
  longestStreak: 3,
  topRatedBook: book('emma', 'Emma', '2026-11-09', 5),
  challengesJoined: 2,
  challengesWon: 2,
  badges: [{ id: 'bookworm', name: 'Bookworm', earnedOn: '2026-08-02' }],
};

function mountView(period = '2026-11') {
  return mount(RecapView, { props: { period }, global: { plugins: [router] } });
}

const press = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key }));

describe('RecapView', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('opens on the month and steps through the story with the buttons and the keys', async () => {
    api.getRecap.mockResolvedValueOnce(NOVEMBER);
    api.getRecaps.mockResolvedValueOnce({ monthly: [], yearly: [] });
    const wrapper = mountView();
    await flushPromises();

    expect(api.getRecap).toHaveBeenCalledWith('2026-11');
    expect(wrapper.get('h1').text()).toBe('November 2026 recap');
    expect(wrapper.text()).toContain('2026, your month in books.');
    expect(wrapper.findAll('.segment')).toHaveLength(8);
    expect(wrapper.get('.step.back').attributes('disabled')).toBeDefined();

    await wrapper.get('.step.forward').trigger('click');
    expect(wrapper.text()).toContain('You read for');
    expect(wrapper.text()).toContain('14 h 20 min');
    expect(wrapper.text()).toContain(
      'Across 12 reading days. Your longest sitting was 1 h 10 min.',
    );
    expect(wrapper.get('.step.forward').text()).toBe('Next');

    press('ArrowRight');
    await flushPromises();
    expect(wrapper.text()).toContain('You finished');
    expect(wrapper.text()).toContain('2 books');
    expect(wrapper.text()).toContain('Persuasion');

    press('ArrowLeft');
    await flushPromises();
    expect(wrapper.text()).toContain('You read for');
    wrapper.unmount();
  });

  it('tells the pages, the reading days, the favourite and the wins', async () => {
    api.getRecap.mockResolvedValueOnce(NOVEMBER);
    api.getRecaps.mockResolvedValueOnce({ monthly: [], yearly: [] });
    const wrapper = mountView();
    await flushPromises();
    const segments = wrapper.findAll('.segment');

    await segments[3]!.trigger('click');
    expect(wrapper.text()).toContain('840 pages');
    expect(wrapper.text()).toContain('About 70 on each reading day.');

    await segments[4]!.trigger('click');
    expect(wrapper.text()).toContain('12 days');
    expect(wrapper.text()).toContain('Your longest streak was 6 days in a row.');
    expect(wrapper.findAll('.day')).toHaveLength(30);
    expect(wrapper.findAll('.day.read')).toHaveLength(3);
    expect(wrapper.findAll('.day.run')).toHaveLength(3);

    await segments[5]!.trigger('click');
    expect(wrapper.text()).toContain('Your favourite');
    expect(wrapper.get('.title-display').text()).toBe('Emma');
    expect(wrapper.get('.stars').attributes('aria-label')).toBe('Rated 5 out of 5');
    expect(wrapper.text()).toContain('You rated 2 books this month, 4.5 on average.');

    await segments[6]!.trigger('click');
    expect(wrapper.text()).toContain('You won');
    expect(wrapper.text()).toContain('1 challenge');
    expect(wrapper.text()).toContain('Out of the 3 you took part in.');

    await segments[7]!.trigger('click');
    expect(wrapper.text()).toContain('Challenges won');
    expect(wrapper.text()).toContain('1 of 3');
    wrapper.unmount();
  });

  it('counts the challenges taken part in when none was won', async () => {
    api.getRecap.mockResolvedValueOnce({ ...NOVEMBER, challengesJoined: 2, challengesWon: 0 });
    api.getRecaps.mockResolvedValueOnce({ monthly: [], yearly: [] });
    const wrapper = mountView();
    await flushPromises();

    await wrapper.findAll('.segment')[6]!.trigger('click');
    expect(wrapper.text()).toContain('You took part in');
    expect(wrapper.text()).toContain('2 challenges');
    expect(wrapper.text()).toContain('No win this time, but every page you read counted.');

    await wrapper.findAll('.segment')[7]!.trigger('click');
    expect(wrapper.text()).toContain('0 of 2');
    wrapper.unmount();
  });

  it('ends on a summary that links to the months around it and to every recap', async () => {
    api.getRecap.mockResolvedValueOnce(NOVEMBER);
    api.getRecaps.mockResolvedValueOnce({
      monthly: [
        {
          period: '2026-10',
          kind: 'month',
          booksFinished: 1,
          countedMinutes: 90,
          freshStart: false,
        },
        {
          period: '2026-11',
          kind: 'month',
          booksFinished: 2,
          countedMinutes: 860,
          freshStart: false,
        },
      ],
      yearly: [],
    });
    const wrapper = mountView();
    await flushPromises();

    const segments = wrapper.findAll('.segment');
    await segments[segments.length - 1]!.trigger('click');

    expect(wrapper.get('.summary-title').text()).toBe('November 2026');
    expect(wrapper.get('.facts').text()).toContain('Books finished');
    expect(wrapper.get('.facts').text()).toContain('Average rating');
    const links = wrapper.findAll('.months-nav a').map((a) => [a.text(), a.attributes('href')]);
    expect(links).toEqual([
      ['← October', '/profile/recaps/2026-10'],
      ['All recaps', '/profile/recaps'],
    ]);
    expect(wrapper.find('.step.forward').exists()).toBe(false);
    wrapper.unmount();
  });

  it('a tap on the plate goes on, and Escape closes the story', async () => {
    api.getRecap.mockResolvedValueOnce(NOVEMBER);
    api.getRecaps.mockResolvedValueOnce({ monthly: [], yearly: [] });
    const push = vi.spyOn(router, 'push');
    const wrapper = mountView();
    await flushPromises();

    await wrapper.get('.stage').trigger('click', { clientX: 500 });
    expect(wrapper.text()).toContain('You read for');

    press('Escape');
    expect(push).toHaveBeenCalledWith({ name: 'recaps' });
    push.mockRestore();
    wrapper.unmount();
  });

  it('shows a fresh start for a month without reading', async () => {
    api.getRecap.mockResolvedValueOnce({
      ...NOVEMBER,
      freshStart: true,
      booksFinished: [],
      countedMinutes: 0,
      pagesRead: 0,
      readingDays: 0,
      readingDates: [],
      topRatedBook: null,
      averageRating: null,
      challengesWon: 0,
    });
    api.getRecaps.mockResolvedValueOnce({ monthly: [], yearly: [] });
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.text()).toContain('A fresh start');
    expect(wrapper.text()).toContain('Nothing was read in November');
    expect(wrapper.get('.solid-link').attributes('href')).toBe('/library');
    expect(wrapper.find('.steps').exists()).toBe(false);
    wrapper.unmount();
  });

  it('says when the month is not over yet', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 16, 12));
    api.getRecap.mockRejectedValueOnce(new ApiError('Recap not found', 404));
    api.getRecaps.mockResolvedValueOnce({ monthly: [], yearly: [] });
    const wrapper = mountView('2026-12');
    await flushPromises();

    expect(wrapper.text()).toContain('Not ready yet');
    expect(wrapper.text()).toContain('The December 2026 recap arrives on 1 January');
    wrapper.unmount();
    vi.useRealTimers();
  });

  it('does not promise a recap for a month that is already over', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 16, 12));
    api.getRecap.mockRejectedValueOnce(new ApiError('Recap not found', 404));
    api.getRecaps.mockResolvedValueOnce({ monthly: [], yearly: [] });
    const wrapper = mountView('2026-08');
    await flushPromises();

    expect(wrapper.text()).toContain('No recap here');
    expect(wrapper.text()).not.toContain('arrives on');
    expect(wrapper.get('.solid-link').attributes('href')).toBe('/profile/recaps');
    wrapper.unmount();
    vi.useRealTimers();
  });

  it('offers to try again when the recap cannot be loaded', async () => {
    api.getRecap.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(NOVEMBER);
    api.getRecaps.mockResolvedValue({ monthly: [], yearly: [] });
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toContain('We could not load this recap.');
    await wrapper.get('button.solid-link').trigger('click');
    await flushPromises();

    expect(api.getRecap).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('2026, your month in books.');
    wrapper.unmount();
  });

  it('tells a year: the wall of covers, the months, the book of the year and the badges', async () => {
    api.getRecap.mockResolvedValueOnce(YEAR);
    api.getRecaps.mockResolvedValueOnce({
      monthly: [],
      yearly: [
        { period: '2025', kind: 'year', booksFinished: 3, countedMinutes: 600, freshStart: false },
      ],
    });
    const wrapper = mountView('2026');
    await flushPromises();
    const segments = wrapper.findAll('.segment');

    expect(api.getRecap).toHaveBeenCalledWith('2026');
    expect(wrapper.get('h1').text()).toBe('2026 recap');
    expect(wrapper.get('.year-display').text()).toBe('2026');
    expect(wrapper.find('.fan').exists()).toBe(false);
    expect(wrapper.text()).toContain('Your year in books.');

    await segments[1]!.trigger('click');
    expect(wrapper.text()).toContain('71 h 40 min');

    await segments[2]!.trigger('click');
    expect(wrapper.text()).toContain('20 books');
    expect(wrapper.findAll('.wall li')).toHaveLength(18);
    expect(wrapper.find('.shelf').exists()).toBe(false);
    expect(wrapper.text()).toContain('And 2 more books.');

    await segments[3]!.trigger('click');
    expect(wrapper.text()).toContain('6,800 pages');

    await segments[4]!.trigger('click');
    expect(wrapper.find('.calendar').exists()).toBe(false);
    // 2026 starts on a Thursday: 4 blank cells, 365 days and 2 blank cells after 31 December.
    expect(wrapper.findAll('.strip .sq')).toHaveLength(371);
    expect(wrapper.findAll('.strip .sq.blank')).toHaveLength(6);
    expect(wrapper.findAll('.strip .sq.read')).toHaveLength(6);
    expect(wrapper.findAll('.strip .sq.run')).toHaveLength(3);
    expect(wrapper.findAll('.strip-months li').map((li) => li.text())).toHaveLength(12);
    expect(wrapper.findAll('.mini-months li')).toHaveLength(12);
    expect(wrapper.findAll('.mini-months .sq.read')).toHaveLength(6);
    expect(wrapper.get('.year-grid .sr-only').text()).toContain('March: 4 reading days');
    expect(wrapper.text()).toContain('March was your busiest month.');

    await segments[5]!.trigger('click');
    expect(wrapper.text()).toContain('Your book of the year');
    expect(wrapper.get('.title-display').text()).toBe('Emma');

    await segments[6]!.trigger('click');
    expect(wrapper.text()).toContain('2 challenges');
    expect(wrapper.text()).toContain('Every one of the 2 you took part in.');
    expect(wrapper.get('.badges').text()).toContain('Bookworm');

    await segments[7]!.trigger('click');
    expect(wrapper.get('.summary-title').text()).toBe('2026');
    expect(wrapper.get('a[href="/profile/recaps/2025"]').text()).toBe('← 2025');
    expect(wrapper.find('a[href="/profile/recaps/2027"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('says when a year is not over yet, and calls a year without reading a fresh start', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 5, 15, 12));
    api.getRecap.mockRejectedValueOnce(new ApiError('Recap not found', 404));
    api.getRecaps.mockResolvedValueOnce({ monthly: [], yearly: [] });
    const notYet = mountView('2027');
    await flushPromises();

    expect(notYet.text()).toContain(
      'The 2027 recap arrives on 1 January 2028, once the year is over.',
    );
    notYet.unmount();
    vi.useRealTimers();

    api.getRecap.mockResolvedValueOnce({
      ...YEAR,
      period: '2027',
      freshStart: true,
      booksFinished: [],
      pagesRead: 0,
      countedMinutes: 0,
      readingDays: 0,
      readingDates: [],
      topRatedBook: null,
    });
    api.getRecaps.mockResolvedValueOnce({ monthly: [], yearly: [] });
    const empty = mountView('2027');
    await flushPromises();

    expect(empty.text()).toContain('A fresh start');
    expect(empty.text()).toContain('Nothing was read in 2027, and that is fine.');
    empty.unmount();
  });
});
