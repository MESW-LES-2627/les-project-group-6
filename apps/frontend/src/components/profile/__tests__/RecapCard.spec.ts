// @req F-RET-01
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import router from '@/router';
import type { ApiRecap } from '@/services/api';
import RecapCard from '../RecapCard.vue';

const RECAP: ApiRecap = {
  period: '2026-11',
  kind: 'month',
  firstDay: '2026-11-01',
  lastDay: '2026-11-30',
  freshStart: false,
  booksFinished: ['a', 'b', 'c', 'd'].map((id) => ({
    id,
    title: id,
    authors: [],
    coverUrl: null,
    finishedOn: '2026-11-10',
    rating: null,
  })),
  pagesRead: 300,
  countedMinutes: 960,
  readingDays: 10,
  readingDates: [],
  longestStreak: 4,
  longestSessionMinutes: 60,
  averageRating: null,
  topRatedBook: null,
  challengesJoined: 1,
  challengesWon: 1,
  badges: [],
};

const mountCard = (recap: ApiRecap | null, showAll?: boolean) =>
  mount(RecapCard, { props: { recap, showAll }, global: { plugins: [router] } });

describe('RecapCard', () => {
  it('shows the newest recap with its last covers, and the whole card opens it', () => {
    const wrapper = mountCard(RECAP);

    expect(wrapper.get('#recap-title-2026-11').text()).toBe('November recap');
    expect(wrapper.text()).toContain('4 books, 16 h read, 1 challenge won');
    expect(wrapper.findAll('.covers > .cover')).toHaveLength(3);
    expect(wrapper.get('.clickable-card .card-link').attributes('href')).toBe(
      '/profile/recaps/2026-11',
    );
    expect(wrapper.get('.card-link').text()).toBe('November recap');
  });

  it('keeps only "All recaps" as a separate link, above the card link', () => {
    const wrapper = mountCard(RECAP);
    const links = wrapper.findAll('a');

    expect(links).toHaveLength(2);
    expect(wrapper.text()).not.toContain('Open recap');
    const all = wrapper.get('a[href="/profile/recaps"]');
    expect(all.text()).toBe('All recaps');
    expect(all.classes()).toContain('card-action');
  });

  it('calls a month without reading a fresh start', () => {
    const wrapper = mountCard({
      ...RECAP,
      freshStart: true,
      booksFinished: [],
      countedMinutes: 0,
      challengesWon: 0,
    });

    expect(wrapper.text()).toContain('A fresh start');
    expect(wrapper.find('.covers').exists()).toBe(false);
  });

  it('says when the first recap is still to come', () => {
    const wrapper = mountCard(null);

    expect(wrapper.get('#recap-title-none').text()).toBe('Monthly recap');
    expect(wrapper.text()).toContain('Your first recap arrives at the end of the month.');
    expect(wrapper.find('a').exists()).toBe(false);
  });

  it('names a year by its number and can leave out "All recaps"', () => {
    const wrapper = mountCard(
      { ...RECAP, period: '2026', kind: 'year', firstDay: '2026-01-01', lastDay: '2026-12-31' },
      false,
    );

    expect(wrapper.get('#recap-title-2026').text()).toBe('2026 recap');
    expect(wrapper.get('.card-link').attributes('href')).toBe('/profile/recaps/2026');
    expect(wrapper.find('a[href="/profile/recaps"]').exists()).toBe(false);
  });
});
