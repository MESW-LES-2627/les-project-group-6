// @req F-GRP-03 F-BOOK-02
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import type { LeaderboardEntry } from '@/types/groups';
import GroupLeaderboard from '../GroupLeaderboard.vue';

const entry = (id: string, name: string, handle: string, rank: number): LeaderboardEntry => ({
  member: { id, name, initials: name.slice(0, 2).toUpperCase(), handle },
  rank,
  score: `${100 - rank} min`,
  note: '',
});

function mountBoard(entries: LeaderboardEntry[], withProgress = false) {
  const page = { render: () => null };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { name: 'profile', path: '/profile', component: page },
      { name: 'user-profile', path: '/users/:username', component: page },
    ],
  });
  const wrapper = mount(GroupLeaderboard, {
    props: { entries, meId: 'me', withProgress },
    global: { plugins: [router] },
  });
  return { wrapper, router };
}

describe('GroupLeaderboard', () => {
  it("expands and collapses Ana's books and covers while keeping her leaderboard total", async () => {
    const emmaCover = 'https://covers.example.com/emma.jpg';
    const { wrapper } = mountBoard([
      {
        ...entry('u1', 'Ana Costa', 'ana', 1),
        score: '90 pages',
        books: [
          { bookId: 'b1', title: 'Emma', coverUrl: emmaCover, score: '25 pages' },
          { bookId: 'b2', title: 'The Lost Notebook', coverUrl: null, score: '15 pages' },
        ],
      },
      entry('me', 'You', 'me_reads', 2),
    ]);
    const [ana, me] = wrapper.findAll('li.entry');
    const toggle = ana!.get('button');
    const details = ana!.get<HTMLDivElement>('.book-details');

    expect(toggle.attributes('type')).toBe('button');
    expect(toggle.attributes('aria-label')).toBe('Books read by Ana Costa');
    expect(toggle.attributes('aria-controls')).toBe(details.attributes('id'));
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(details.element.hidden).toBe(true);
    expect(details.find('img').exists()).toBe(false);
    expect(ana!.get('.score').text()).toBe('90 pages');

    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(details.element.hidden).toBe(false);
    const bookRows = details.findAll('li');
    expect(
      bookRows.map((book) => [book.get('.book-title').text(), book.get('.book-score').text()]),
    ).toEqual([
      ['Emma', '25 pages'],
      ['The Lost Notebook', '15 pages'],
    ]);
    expect(bookRows[0]!.get('img').attributes('src')).toBe(emmaCover);
    expect(bookRows[1]!.find('img').exists()).toBe(false);
    expect(bookRows[1]!.get('.book-cover .placeholder').text()).toBe('The Lost Notebook');
    expect(ana!.get('.score').text()).toBe('90 pages');
    expect(me!.get('button').attributes('aria-expanded')).toBe('false');

    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(details.element.hidden).toBe(true);
    expect(ana!.get('.score').text()).toBe('90 pages');
  });

  it('keeps covers with their book IDs when books with the same title change order', async () => {
    const first = { bookId: 'b1', title: 'Emma', coverUrl: '/emma-first.jpg', score: '30 min' };
    const second = { bookId: 'b2', title: 'Emma', coverUrl: '/emma-second.jpg', score: '20 min' };
    const ana = entry('u1', 'Ana Costa', 'ana', 1);
    const { wrapper } = mountBoard([{ ...ana, books: [first, second] }]);
    await wrapper.get('button').trigger('click');
    await wrapper.get('img[src="/emma-first.jpg"]').trigger('error');

    await wrapper.setProps({ entries: [{ ...ana, books: [second, first] }] });

    const [firstRow, secondRow] = wrapper.findAll('.book-row');
    expect(firstRow!.get('img').attributes('src')).toBe(second.coverUrl);
    expect(secondRow!.find('img').exists()).toBe(false);
  });

  it('navigates through a separate profile link without toggling the challenge entry', async () => {
    const { wrapper, router } = mountBoard([
      entry('u1', 'Ana Costa', 'ana', 1),
      entry('me', 'You', 'me_reads', 2),
    ]);
    await router.isReady();
    const [ana, me] = wrapper.findAll('li.entry');
    const link = ana!.get('a.profile-link');

    expect(link.attributes('href')).toBe('/users/ana');
    expect(link.attributes('aria-label')).toBe("View Ana Costa's profile");
    expect(me!.get('a.profile-link').attributes('href')).toBe('/profile');
    await link.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/users/ana');
    expect(ana!.get('button').attributes('aria-expanded')).toBe('false');
  });

  it('still opens the book disclosure for a reader without a profile link', async () => {
    const { wrapper } = mountBoard([entry('u2', 'Gone Reader', '', 1)]);
    const row = wrapper.get('li.entry');

    expect(row.find('a').exists()).toBe(false);
    await row.get('button').trigger('click');
    expect(row.get('.book-details').text()).toBe('No books to show.');
  });

  it('shows the books read as plain titles that never open a book page (#178)', async () => {
    const { wrapper } = mountBoard([
      {
        ...entry('u1', 'Ana Costa', 'ana', 1),
        books: [{ bookId: 'b1', title: 'The Lost Notebook', coverUrl: null, score: '20 min' }],
      },
    ]);
    const row = wrapper.get('li.entry');
    await row.get('button').trigger('click');

    const book = row.get('.books li');
    expect(book.get('.book-title').text()).toBe('The Lost Notebook');
    expect(book.find('a').exists()).toBe(false);
    expect(row.findAll('a').map((a) => a.attributes('href'))).toEqual(['/users/ana']);
  });

  it('keeps book club progress rows linked to profiles', () => {
    const { wrapper } = mountBoard(
      [
        { ...entry('u1', 'Ana Costa', 'ana', 1), progress: 40 },
        { ...entry('me', 'You', 'me_reads', 2), progress: 100, finished: true },
      ],
      true,
    );
    const [ana, me] = wrapper.findAll('li.entry');

    expect(ana!.classes()).toEqual(expect.arrayContaining(['clickable-card', 'clickable-row']));
    expect(ana!.get('a.card-link').text()).toBe('Ana Costa');
    expect(ana!.get('a.card-link').attributes('href')).toBe('/users/ana');
    expect(ana!.get('progress').attributes('value')).toBe('40');
    expect(ana!.get('.state').text()).toBe('40%');
    expect(me!.get('a.card-link').text()).toBe('You · you');
    expect(me!.get('a.card-link').attributes('href')).toBe('/profile');
    expect(me!.get('.state').text()).toBe('Finished');
    expect(wrapper.find('button').exists()).toBe(false);
    expect(wrapper.find('.rank').exists()).toBe(false);
  });
});
