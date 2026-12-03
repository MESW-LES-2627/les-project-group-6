// @req F-PROF-01 F-READ-04
import { mount, RouterLinkStub } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import type { Streak } from '@/types/profile';
import ReadingStreak from '../ReadingStreak.vue';

const TODAY = '2026-12-02';

/** 28 days ending on TODAY, oldest first; `read` lists how many days ago each read day was. */
function streak(current: number, longest: number, readToday: boolean, read: number[]): Streak {
  const end = new Date(`${TODAY}T12:00:00Z`);
  const days = Array.from({ length: 28 }, (_, i) => {
    const ago = 27 - i;
    const date = new Date(end.getTime() - ago * 86_400_000).toISOString().slice(0, 10);
    return { date, read: read.includes(ago) };
  });
  return { days, current, longest, readToday, freezesLeft: 0 };
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

function mountStreak(s: Streak | null, reader?: { name: string; isFriend: boolean }) {
  return mount(ReadingStreak, {
    props: { streak: s, reader },
    global: { stubs: { RouterLink: RouterLinkStub } },
  });
}

describe('ReadingStreak on my profile', () => {
  it('shows the current and best streak and that today counts', () => {
    const wrapper = mountStreak(streak(12, 21, true, [...range(0, 11), 15, 16]));

    expect(wrapper.get('.count').text()).toBe('12 days in a row');
    expect(wrapper.get('.best').text()).toBe('Best 21 days');
    expect(wrapper.get('.note').text()).toBe('Today counts. Read tomorrow to make it 13 days.');
    expect(wrapper.findComponent(RouterLinkStub).exists()).toBe(false);
    expect(wrapper.findAll('.band.run')).toHaveLength(12);
    expect(wrapper.findAll('.day.read')).toHaveLength(14);
    expect(wrapper.findAll('.days li').slice(-1)[0]!.get('.day').classes()).toEqual(
      expect.arrayContaining(['today', 'read']),
    );
  });

  it('keeps the streak alive until today is read, with a nudge to read', () => {
    const wrapper = mountStreak(streak(4, 9, false, range(1, 4)));

    expect(wrapper.get('.count').text()).toBe('4 days in a row');
    expect(wrapper.get('.note').text()).toBe('Read for 5 minutes today to make it 5 days.');
    expect(wrapper.getComponent(RouterLinkStub).props('to')).toBe('/home');
    // The run ends yesterday; today is still open.
    expect(wrapper.findAll('.band.run')).toHaveLength(4);
    expect(wrapper.findAll('.days li').slice(-1)[0]!.get('.day').classes()).toContain('open');
    expect(wrapper.findAll('.days li').slice(-1)[0]!.text()).toContain('today, not read yet');
  });

  it('says when the current streak is the best one, in the singular for one day', () => {
    const wrapper = mountStreak(streak(1, 1, true, [0]));

    expect(wrapper.get('.count').text()).toBe('1 day in a row');
    expect(wrapper.get('.best').text()).toBe('Your best yet');
    expect(wrapper.get('.note').text()).toContain('make it 2 days');
  });

  it('encourages a new streak after a lost one and keeps the past reading days', () => {
    const wrapper = mountStreak(streak(0, 15, false, [5, 6, 12]));

    expect(wrapper.find('.count').exists()).toBe(false);
    expect(wrapper.get('.headline').text()).toBe('Start a new streak today');
    expect(wrapper.get('.note').text()).toContain('Your best run was 15 days.');
    expect(wrapper.getComponent(RouterLinkStub).props('to')).toBe('/home');
    expect(wrapper.findAll('.day.read')).toHaveLength(3);
    expect(wrapper.find('.band.run').exists()).toBe(false);
  });

  it('shows an encouraging empty state before the first streak', () => {
    const wrapper = mountStreak(streak(0, 0, false, []));

    expect(wrapper.get('.headline').text()).toBe('Your first streak starts today');
    expect(wrapper.get('.note').text()).toContain('Read for 5 minutes and today lights up');
    expect(wrapper.getComponent(RouterLinkStub).text()).toBe('Start a session');
    expect(wrapper.findAll('.days li')).toHaveLength(28);
  });

  it('says the streak could not be loaded instead of showing an empty one', () => {
    const wrapper = mountStreak(null);

    expect(wrapper.get('.unavailable').text()).toContain('could not be loaded');
    expect(wrapper.find('.headline').exists()).toBe(false);
    expect(wrapper.find('.days').exists()).toBe(false);
  });
});

describe('ReadingStreak on another reader profile', () => {
  const ana = { name: 'Ana', isFriend: true };

  it('talks about the reader by name', () => {
    const today = mountStreak(streak(12, 12, true, range(0, 11)), ana);
    expect(today.get('.best').text()).toBe("Ana's best yet");
    expect(today.get('.note').text()).toBe('Ana read today.');

    const pending = mountStreak(streak(4, 9, false, range(1, 4)), ana);
    expect(pending.get('.note').text()).toBe('Last read yesterday.');
    expect(pending.findComponent(RouterLinkStub).exists()).toBe(false);
  });

  it('shows the best run when the reader has no streak right now', () => {
    const wrapper = mountStreak(streak(0, 15, false, [5, 6]), ana);

    expect(wrapper.get('.headline').text()).toBe('No streak right now');
    expect(wrapper.get('.note').text()).toBe("Ana's best run was 15 days.");
  });

  it('suggests a challenge together to a friend with no streak yet', () => {
    const friend = mountStreak(streak(0, 0, false, []), ana);
    expect(friend.get('.headline').text()).toBe("Ana hasn't started a streak yet");
    expect(friend.getComponent(RouterLinkStub).props('to')).toBe('/groups/new');

    const stranger = mountStreak(streak(0, 0, false, []), { name: 'Ana', isFriend: false });
    expect(stranger.findComponent(RouterLinkStub).exists()).toBe(false);
  });
});

describe('ReadingStreak calendar ribbons', () => {
  it('joins consecutive reading days in a week row, but not across rows', () => {
    // Rows are 7 days each and the last row ends today: days 7..13 ago form the third row.
    const wrapper = mountStreak(streak(0, 3, false, [13, 12, 7, 6]));
    const bands = wrapper.findAll('.days li').map((li) => li.find('.band'));
    const at = (ago: number) => bands[27 - ago]!;

    expect(at(13).classes()).toEqual(expect.arrayContaining(['join-next']));
    expect(at(13).classes()).not.toContain('join-prev');
    expect(at(12).classes()).toEqual(expect.arrayContaining(['join-prev']));
    // 7 days ago ends a row and 6 days ago starts the next: two separate ends.
    expect(at(7).classes()).not.toContain('join-next');
    expect(at(6).classes()).not.toContain('join-prev');
  });

  it('marks the days of the current run for screen readers', () => {
    const wrapper = mountStreak(streak(2, 2, true, [0, 1]));
    const labels = wrapper.findAll('.days .sr-only').map((el) => el.text());

    expect(labels.slice(-1)[0]).toContain('read today');
    expect(labels.slice(-2)[0]).toContain('part of the current streak');
  });
});
