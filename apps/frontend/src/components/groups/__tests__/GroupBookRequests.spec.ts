// @req F-BOOK-02
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiBookRequest, ApiMyBookRequest, ApiRequestedBook } from '@/services/api';
import GroupBookRequests from '../GroupBookRequests.vue';

const api = vi.hoisted(() => ({
  getRequestableBooks: vi.fn<(groupId: string) => Promise<ApiRequestedBook[]>>(),
  requestGroupBook: vi.fn<(groupId: string, bookId: string) => Promise<ApiBookRequest>>(),
  getBookRequests: vi.fn<(groupId: string) => Promise<ApiRequestedBook[]>>(),
  getMyBookRequests: vi.fn<(groupId: string) => Promise<ApiMyBookRequest[]>>(),
  answerBookRequest:
    vi.fn<
      (groupId: string, bookId: string, answer: 'approve' | 'reject') => Promise<ApiBookRequest>
    >(),
}));
vi.mock('@/services/api', async (original) => ({
  ...(await original<typeof import('@/services/api')>()),
  ...api,
}));

const NOTEBOOK: ApiRequestedBook = {
  bookId: 'b1',
  title: 'The Lost Notebook',
  authors: ['Ana Lima', 'Rui Sá'],
  description: 'Found in an attic.',
};
const DIARY: ApiRequestedBook = { bookId: 'b2', title: 'My Diary', authors: [], description: null };

async function mountPanel(isAdmin: boolean) {
  const wrapper = mount(GroupBookRequests, { props: { groupId: 'g1', isAdmin } });
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  api.getMyBookRequests.mockResolvedValue([]);
});
afterEach(() => vi.clearAllMocks());

describe('GroupBookRequests for a member (#178)', () => {
  it('lists the books they can ask for and sends a request', async () => {
    api.getRequestableBooks.mockResolvedValue([NOTEBOOK, DIARY]);
    api.requestGroupBook.mockResolvedValue({ bookId: 'b1', status: 'requested' });
    const wrapper = await mountPanel(false);

    expect(api.getRequestableBooks).toHaveBeenCalledWith('g1');
    expect(api.getBookRequests).not.toHaveBeenCalled();
    expect(wrapper.get('h2').text()).toBe('Request a book');
    expect(wrapper.find('h3').exists()).toBe(false);
    expect(wrapper.text()).toContain('Other members see only its title.');
    expect(wrapper.findAll('.book-title').map((t) => t.text())).toEqual([
      'The Lost Notebook',
      'My Diary',
    ]);
    expect(wrapper.text()).toContain('Ana Lima, Rui Sá');
    // The member's own list does not repeat the description.
    expect(wrapper.text()).not.toContain('Found in an attic.');

    await wrapper.get('[aria-label="Request The Lost Notebook"]').trigger('click');
    await flushPromises();

    expect(api.requestGroupBook).toHaveBeenCalledWith('g1', 'b1');
    const options = wrapper.get('[aria-label="Your added books"]');
    expect(options.findAll('.book-title').map((t) => t.text())).toEqual(['My Diary']);
    const sent = wrapper.get('[aria-label="Your requests"]');
    expect(sent.text()).toContain('The Lost Notebook');
    expect(sent.get('.status').text()).toBe('Waiting for the admin');
    expect(wrapper.get('[role="status"]').text()).toBe('Request sent for “The Lost Notebook”.');
  });

  it('says when there is nothing to ask for', async () => {
    api.getRequestableBooks.mockResolvedValue([]);
    const wrapper = await mountPanel(false);

    expect(wrapper.text()).toContain('You have no added books left to request.');
  });

  it('keeps the book and shows the error when the request fails', async () => {
    api.getRequestableBooks.mockResolvedValue([NOTEBOOK]);
    api.requestGroupBook.mockRejectedValue(new Error('You can only ask for a book you added'));
    const wrapper = await mountPanel(false);

    await wrapper.get('[aria-label="Request The Lost Notebook"]').trigger('click');
    await flushPromises();

    expect(wrapper.findAll('.book-title')).toHaveLength(1);
    expect(wrapper.get('[role="alert"]').text()).toBe('You can only ask for a book you added');
  });

  it('shows the error when the list cannot be loaded', async () => {
    api.getRequestableBooks.mockRejectedValue(new Error('Failed to load your books'));
    const wrapper = await mountPanel(false);

    expect(wrapper.get('[role="alert"]').text()).toBe('Failed to load your books');
    expect(wrapper.text()).not.toContain('You have no added books');
  });
});

describe('GroupBookRequests: the status of my requests (#178)', () => {
  it('lists each request with where it stands, newest first', async () => {
    api.getRequestableBooks.mockResolvedValue([]);
    api.getMyBookRequests.mockResolvedValue([
      { bookId: 'b3', title: 'Old Letters', authors: [], status: 'requested' },
      { bookId: 'b1', title: 'The Lost Notebook', authors: ['Ana Lima'], status: 'approved' },
      { bookId: 'b2', title: 'My Diary', authors: [], status: 'rejected' },
    ]);
    const wrapper = await mountPanel(false);

    expect(api.getMyBookRequests).toHaveBeenCalledWith('g1');
    const rows = wrapper.get('[aria-label="Your requests"]').findAll('li');
    expect(rows.map((r) => [r.get('.book-title').text(), r.get('.status').text()])).toEqual([
      ['Old Letters', 'Waiting for the admin'],
      ['The Lost Notebook', 'Counts'],
      ['My Diary', 'Rejected'],
    ]);
  });

  it('shows no request list before the first request', async () => {
    api.getRequestableBooks.mockResolvedValue([NOTEBOOK]);
    const wrapper = await mountPanel(false);

    expect(wrapper.find('[aria-label="Your requests"]').exists()).toBe(false);
  });
});

describe('GroupBookRequests for the admin (#178)', () => {
  it('shows only title, authors and description, and accepts or rejects', async () => {
    api.getRequestableBooks.mockResolvedValue([]);
    api.getBookRequests.mockResolvedValue([NOTEBOOK, DIARY]);
    api.answerBookRequest.mockImplementation(async (_g, bookId, answer) => ({
      bookId,
      status: answer === 'approve' ? 'approved' : 'rejected',
    }));
    const wrapper = await mountPanel(true);

    expect(api.getBookRequests).toHaveBeenCalledWith('g1');
    expect(wrapper.get('h2').text()).toBe('Book requests');
    const requests = wrapper.get('[aria-label="Requests to answer"]');
    expect(requests.text()).toContain('Ana Lima, Rui Sá');
    expect(requests.text()).toContain('Found in an attic.');

    await wrapper.get('[aria-label="Accept The Lost Notebook"]').trigger('click');
    await flushPromises();
    expect(api.answerBookRequest).toHaveBeenCalledWith('g1', 'b1', 'approve');
    expect(wrapper.get('[role="status"]').text()).toBe(
      '“The Lost Notebook” now counts in this challenge.',
    );

    await wrapper.get('[aria-label="Reject My Diary"]').trigger('click');
    await flushPromises();
    expect(api.answerBookRequest).toHaveBeenCalledWith('g1', 'b2', 'reject');
    expect(wrapper.get('[role="status"]').text()).toBe('“My Diary” was rejected.');
    expect(wrapper.text()).toContain('No book requests to answer.');
  });

  it('adds their own book, which counts at once', async () => {
    api.getRequestableBooks.mockResolvedValue([DIARY]);
    api.getBookRequests.mockResolvedValue([]);
    api.requestGroupBook.mockResolvedValue({ bookId: 'b2', status: 'approved' });
    const wrapper = await mountPanel(true);

    expect(wrapper.get('h3').text()).toBe('Your added books');
    await wrapper.get('[aria-label="Add My Diary"]').trigger('click');
    await flushPromises();

    expect(api.requestGroupBook).toHaveBeenCalledWith('g1', 'b2');
    expect(wrapper.get('[role="status"]').text()).toBe('“My Diary” now counts in this challenge.');
    expect(wrapper.text()).toContain('You have no added books left to add.');
  });
});
