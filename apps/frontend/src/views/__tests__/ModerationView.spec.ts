// @req F-BOOK-02
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import router from '@/router';
import type { ApiModerationDecision, ApiModerationItem } from '@/services/api';
import ModerationView from '../ModerationView.vue';

const api = vi.hoisted(() => ({
  getModerationQueue: vi.fn<() => Promise<ApiModerationItem[]>>(),
  approveBook: vi.fn<(id: string) => Promise<ApiModerationDecision>>(),
  rejectBook: vi.fn<(id: string, reason: string) => Promise<ApiModerationDecision>>(),
}));
vi.mock('@/services/api', async (original) => ({
  ...(await original<typeof import('@/services/api')>()),
  ...api,
}));

const item = (
  id: string,
  title: string,
  overrides: Partial<ApiModerationItem> = {},
): ApiModerationItem => ({
  id,
  title,
  authors: ['Rosa'],
  description: null,
  isbn13: null,
  pageCount: null,
  publishedYear: null,
  coverUrl: null,
  status: 'pending-review',
  reason: null,
  createdAt: '2026-12-15T10:00:00.000Z',
  addedBy: { id: 'u1', username: 'rosa.reads', displayName: 'Rosa' },
  ...overrides,
});

const QUEUE = [
  item('dup', 'Dune', { status: 'flagged', reason: 'Looks like a duplicate of "Dune"' }),
  item('clean', 'The Lost Notebook', { status: 'checks-passed', isbn13: '9780306406157' }),
  item('waiting', 'Old Letters', { addedBy: null }),
];

async function mountView() {
  const wrapper = mount(ModerationView, { global: { plugins: [router] } });
  await flushPromises();
  return wrapper;
}

const titles = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
  wrapper.findAll('h2').map((h) => h.text());

describe('ModerationView', () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it('lists the queue in the order the API gives, with status, reason and who added it', async () => {
    api.getModerationQueue.mockResolvedValue(QUEUE);
    const wrapper = await mountView();

    expect(wrapper.get('h1').text()).toBe('Moderation');
    expect(titles(wrapper)).toEqual(['Dune', 'The Lost Notebook', 'Old Letters']);
    const cards = wrapper.findAll('article');
    expect(cards[0]!.get('.badge').text()).toBe('Flagged');
    expect(cards[0]!.get('.badge').classes()).toContain('flagged');
    expect(cards[0]!.text()).toContain('Looks like a duplicate of "Dune"');
    expect(cards[1]!.get('.badge').text()).toBe('Checks passed');
    expect(cards[1]!.text()).toContain('9780306406157');
    expect(cards[1]!.text()).toContain('Added by @rosa.reads on 15 December 2026');
    expect(cards[2]!.get('.badge').text()).toBe('Pending review');
    expect(cards[2]!.text()).toContain('Added by a deleted account');
  });

  it('says when there is nothing to review', async () => {
    api.getModerationQueue.mockResolvedValue([]);
    const wrapper = await mountView();
    expect(wrapper.text()).toContain('Nothing to review.');
  });

  it('says when the queue cannot be loaded', async () => {
    api.getModerationQueue.mockRejectedValue(new Error('403'));
    const wrapper = await mountView();
    expect(wrapper.get('[role="alert"]').text()).toContain('could not load');
  });

  it('approving a book removes it from the list', async () => {
    api.getModerationQueue.mockResolvedValue(QUEUE);
    api.approveBook.mockResolvedValue({ id: 'clean', status: 'approved', reason: null });
    const wrapper = await mountView();

    const card = wrapper.findAll('article')[1]!;
    await card
      .findAll('button')
      .find((b) => b.text() === 'Approve')!
      .trigger('click');
    await flushPromises();

    expect(api.approveBook).toHaveBeenCalledWith('clean');
    expect(titles(wrapper)).toEqual(['Dune', 'Old Letters']);
    expect(wrapper.get('[role="status"]').text()).toContain('now in the catalogue');
  });

  it('rejecting needs a reason, then removes the book', async () => {
    api.getModerationQueue.mockResolvedValue(QUEUE);
    api.rejectBook.mockResolvedValue({ id: 'dup', status: 'rejected', reason: 'Duplicate' });
    const wrapper = await mountView();

    const card = () => wrapper.findAll('article')[0]!;
    await card()
      .findAll('button')
      .find((b) => b.text() === 'Reject')!
      .trigger('click');
    await card().get('form').trigger('submit');
    expect(api.rejectBook).not.toHaveBeenCalled();
    expect(card().get('[role="alert"]').text()).toContain('its creator will see it');

    await card().get('textarea').setValue('  Duplicate  ');
    await card().get('form').trigger('submit');
    await flushPromises();

    expect(api.rejectBook).toHaveBeenCalledWith('dup', 'Duplicate');
    expect(titles(wrapper)).toEqual(['The Lost Notebook', 'Old Letters']);
  });

  it('keeps the book and shows the error when a decision fails', async () => {
    api.getModerationQueue.mockResolvedValue(QUEUE);
    api.approveBook.mockRejectedValue(new Error('Already decided'));
    const wrapper = await mountView();

    await wrapper.findAll('article')[0]!.findAll('button')[0]!.trigger('click');
    await flushPromises();

    expect(titles(wrapper)).toHaveLength(3);
    expect(wrapper.get('[role="status"]').text()).toBe('Already decided');
  });
});
