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
  challengesWon: 1,
  badges: [],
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
    api.getRecaps.mockResolvedValueOnce({ monthly: [] });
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
    api.getRecaps.mockResolvedValueOnce({ monthly: [] });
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
    api.getRecaps.mockResolvedValueOnce({ monthly: [] });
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
    api.getRecaps.mockResolvedValueOnce({ monthly: [] });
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
    api.getRecaps.mockResolvedValueOnce({ monthly: [] });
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
    api.getRecaps.mockResolvedValueOnce({ monthly: [] });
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
    api.getRecaps.mockResolvedValue({ monthly: [] });
    const wrapper = mountView();
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toContain('We could not load this recap.');
    await wrapper.get('button.solid-link').trigger('click');
    await flushPromises();

    expect(api.getRecap).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('2026, your month in books.');
    wrapper.unmount();
  });
});
