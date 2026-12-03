// @req F-GRP-03 F-BOOK-02
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import router from '@/router';
import type { LeaderboardEntry } from '@/types/groups';
import GroupLeaderboard from '../GroupLeaderboard.vue';

const entry = (id: string, name: string, handle: string, rank: number): LeaderboardEntry => ({
  member: { id, name, initials: name.slice(0, 2).toUpperCase(), handle },
  rank,
  score: `${100 - rank} min`,
  note: '',
});

function mountBoard(entries: LeaderboardEntry[]) {
  return mount(GroupLeaderboard, {
    props: { entries, meId: 'me' },
    global: { plugins: [router] },
  });
}

describe('GroupLeaderboard', () => {
  it("links each reader's row to their profile, and the signed-in reader's to their own page", () => {
    const wrapper = mountBoard([
      entry('u1', 'Ana Costa', 'ana', 1),
      entry('me', 'You', 'me_reads', 2),
    ]);
    const rows = wrapper.findAll('li.entry');

    expect(rows[0]!.classes()).toEqual(expect.arrayContaining(['clickable-card', 'clickable-row']));
    expect(rows[0]!.get('a.card-link').text()).toBe('Ana Costa');
    expect(rows[0]!.get('a').attributes('href')).toBe('/users/ana');
    expect(rows[1]!.get('a').text()).toBe('You · you');
    expect(rows[1]!.get('a').attributes('href')).toBe('/profile');
  });

  it('shows a reader without a username as plain text', () => {
    const row = mountBoard([entry('u2', 'Gone Reader', '', 1)]).get('li.entry');

    expect(row.find('a').exists()).toBe(false);
    expect(row.classes()).not.toContain('clickable-card');
    expect(row.get('.name').text()).toBe('Gone Reader');
  });

  it('shows the books read as plain titles that never open a book page (#178)', () => {
    const row = mountBoard([
      {
        ...entry('u1', 'Ana Costa', 'ana', 1),
        books: [{ title: 'The Lost Notebook', score: '20 min' }],
      },
    ]).get('li.entry');

    const book = row.get('.books li');
    expect(book.get('.book-title').text()).toBe('The Lost Notebook');
    expect(book.find('a').exists()).toBe(false);
    expect(row.findAll('a').map((a) => a.attributes('href'))).toEqual(['/users/ana']);
  });
});
