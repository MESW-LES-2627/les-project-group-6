// @req F-GRP-07 F-BOOK-02
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApiBook } from '@/services/api';
import BookPicker from '../BookPicker.vue';

const searchBooks = vi.hoisted(() => vi.fn<(title: string) => Promise<ApiBook[]>>());
const addBook = vi.hoisted(() => vi.fn<(book: { title: string }) => Promise<ApiBook>>());

vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  searchBooks,
  addBook,
}));

const book = (id: string, title: string): ApiBook => ({
  authors: [],
  id,
  title,
  description: null,
  isbn13: null,
  pageCount: 300,
  coverUrl: null,
});

function mountPicker() {
  return mount(BookPicker, {
    props: { inputId: 'pick', label: 'Selected book', debounce: 0, modelValue: null },
  });
}

describe('BookPicker', () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it('searches the catalog and picks a result', async () => {
    searchBooks.mockResolvedValue([book('b1', 'Emma'), book('b2', 'Emmanuelle')]);
    const wrapper = mountPicker();

    await wrapper.get('#pick').setValue('Emma');
    await vi.waitFor(() => expect(wrapper.findAll('.result')).toHaveLength(2));
    expect(searchBooks).toHaveBeenCalledWith('Emma');

    await wrapper.findAll('.result')[0]!.trigger('click');

    expect(wrapper.emitted('update:modelValue')![0]).toEqual([{ id: 'b1', title: 'Emma' }]);
  });

  it('only offers catalogue books and cannot create one (#178)', async () => {
    searchBooks.mockResolvedValue([]);
    const wrapper = mountPicker();

    await wrapper.get('#pick').setValue('Middlemarch');
    await vi.waitFor(() =>
      expect(wrapper.text()).toContain('No catalogue book matches “Middlemarch”.'),
    );

    expect(wrapper.find('.result').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('as a new book');
    expect(addBook).not.toHaveBeenCalled();
  });

  it('shows the error when the search fails', async () => {
    searchBooks.mockRejectedValue(new Error('Search is down'));
    const wrapper = mountPicker();

    await wrapper.get('#pick').setValue('Emma');

    await vi.waitFor(() => expect(wrapper.text()).toContain('Search is down'));
    expect(wrapper.find('.result').exists()).toBe(false);
  });

  it('shows the picked book and clears it on Change', async () => {
    const wrapper = mount(BookPicker, {
      props: {
        inputId: 'pick',
        label: 'Selected book',
        modelValue: { id: 'b1', title: 'Emma' },
      },
    });

    expect(wrapper.get('.picked-title').text()).toBe('Emma');
    expect(wrapper.find('#pick').exists()).toBe(false);

    await wrapper.get('.change').trigger('click');

    expect(wrapper.emitted('update:modelValue')![0]).toEqual([null]);
  });
});
