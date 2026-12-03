// @req F-HOME-01 F-READ-01
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import router from '@/router';
import type { HomeSession } from '@/types/home';
import SessionCard from '../SessionCard.vue';

const DUNE: HomeSession = {
  bookId: 'dune',
  title: 'Dune',
  author: 'Frank Herbert',
  cover: 'https://covers.example/dune.jpg',
  elapsedSeconds: 125,
};

const mountCard = (session: HomeSession = DUNE) =>
  mount(SessionCard, { props: { session }, global: { plugins: [router] } });

describe('SessionCard', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the cover, title and author of the running book as active', () => {
    const wrapper = mountCard();

    expect(wrapper.get('.session-title').text()).toBe('Dune');
    expect(wrapper.get('.session-author').text()).toBe('Frank Herbert');
    expect(wrapper.get('img').attributes('src')).toBe(DUNE.cover);
    expect(wrapper.get('.session-status').text()).toBe('Active');
  });

  it('keeps counting the running time from what the server measured', async () => {
    vi.useFakeTimers();
    const wrapper = mountCard();

    expect(wrapper.get('.session-clock').text()).toBe('00:02:05');
    expect(wrapper.text()).toContain('Running for 2 min.');

    vi.advanceTimersByTime(3000);
    await wrapper.vm.$nextTick();
    expect(wrapper.get('.session-clock').text()).toBe('00:02:08');

    wrapper.unmount();
  });

  it('opens the session page of the running book', () => {
    const wrapper = mountCard();

    expect(wrapper.get('a.session-card').attributes('href')).toBe('/session/dune');
  });

  it('hides the author line when the book has none', () => {
    const wrapper = mountCard({ ...DUNE, author: '' });

    expect(wrapper.find('.session-author').exists()).toBe(false);
  });
});
