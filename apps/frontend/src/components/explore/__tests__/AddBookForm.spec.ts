// @req F-BOOK-02 F-BOOK-03 F-EXP-04
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AddBookForm from '../AddBookForm.vue';

const mountForm = (initialTitle = '') =>
  mount(AddBookForm, { props: { initialTitle, saving: false } });

describe('AddBookForm', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts with the searched text as the title', () => {
    const wrapper = mountForm("My grandmother's diary");
    expect((wrapper.get('#add-book-title-input').element as HTMLInputElement).value).toBe(
      "My grandmother's diary",
    );
  });

  it('says the title is required and sends nothing without one', async () => {
    const wrapper = mountForm('   ');
    await wrapper.get('form').trigger('submit');

    expect(wrapper.text()).toContain('Title is required');
    expect(wrapper.emitted('submit')).toBeUndefined();
  });

  it('rejects a page count that is not a whole number above 0', async () => {
    const wrapper = mountForm('Diary');
    await wrapper.get('#add-book-pages').setValue('0');
    await wrapper.get('form').trigger('submit');

    expect(wrapper.text()).toContain('Pages must be a whole number above 0');
    expect(wrapper.emitted('submit')).toBeUndefined();
  });

  it('sends only the fields that were filled in, trimmed', async () => {
    const wrapper = mountForm(' Diary ');
    await wrapper.get('#add-book-author').setValue(' Rosa ');
    await wrapper.get('#add-book-pages').setValue('120');
    await wrapper.get('form').trigger('submit');

    expect(wrapper.emitted('submit')).toEqual([
      [{ title: 'Diary', authors: ['Rosa'], pageCount: 120 }],
    ]);
  });

  it('sends the ISBN and description when filled in', async () => {
    const wrapper = mountForm('Diary');
    await wrapper.get('#add-book-isbn').setValue(' 978-0-451-52493-5 ');
    await wrapper.get('#add-book-description').setValue('  Family notes  ');
    await wrapper.get('form').trigger('submit');

    expect(wrapper.emitted('submit')).toEqual([
      [{ title: 'Diary', isbn13: '978-0-451-52493-5', description: 'Family notes' }],
    ]);
  });

  it.each(['12345', '9780000000001', '978045152493X'])(
    'rejects %s, which is not a valid ISBN-13, and sends nothing',
    async (isbn) => {
      const wrapper = mountForm('Diary');
      await wrapper.get('#add-book-isbn').setValue(isbn);
      await wrapper.get('form').trigger('submit');

      expect(wrapper.get('#add-book-isbn-error').text()).toBe(
        'Enter a valid 13-digit ISBN, or leave it empty',
      );
      expect(wrapper.get('#add-book-isbn').attributes('aria-invalid')).toBe('true');
      expect(wrapper.emitted('submit')).toBeUndefined();
    },
  );

  it("shows the server's ISBN error on the ISBN field", () => {
    const wrapper = mount(AddBookForm, {
      props: { saving: false, isbnError: 'A book with this ISBN already exists' },
    });

    expect(wrapper.get('#add-book-isbn-error').text()).toBe(
      'A book with this ISBN already exists. Check the number, or leave it empty.',
    );
    expect(wrapper.get('#add-book-isbn').attributes('aria-invalid')).toBe('true');
  });

  it('sends the year published when filled in', async () => {
    const wrapper = mountForm('Diary');
    await wrapper.get('#add-book-year').setValue('1965');
    await wrapper.get('form').trigger('submit');

    expect(wrapper.emitted('submit')).toEqual([[{ title: 'Diary', publishedYear: 1965 }]]);
  });

  it('takes the year as digits typed in a text field', () => {
    const input = mountForm('Diary').get('#add-book-year');
    expect(input.attributes('type')).toBe('text');
    expect(input.attributes('inputmode')).toBe('numeric');
  });

  it('rejects a year before 1000, after this year or not made of digits', async () => {
    const thisYear = new Date().getUTCFullYear();
    const wrapper = mountForm('Diary');
    for (const year of ['999', String(thisYear + 1), '1965.5', '19e', 'abc', '-1965']) {
      await wrapper.get('#add-book-year').setValue(year);
      await wrapper.get('form').trigger('submit');

      expect(wrapper.text()).toContain(`Year must be a whole number from 1000 to ${thisYear}`);
    }
    expect(wrapper.emitted('submit')).toBeUndefined();
  });

  it('uses the UTC year as the latest year, like the API', async () => {
    const utcYear = new Date().getUTCFullYear();
    // A local year that differs from UTC, as on New Year's Eve in some time zones.
    vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(utcYear + 1);
    const wrapper = mountForm('Diary');
    await wrapper.get('#add-book-year').setValue(String(utcYear + 1));
    await wrapper.get('form').trigger('submit');

    expect(wrapper.text()).toContain(`Year must be a whole number from 1000 to ${utcYear}`);
    expect(wrapper.emitted('submit')).toBeUndefined();
  });

  it('shows the error from the parent and emits cancel', async () => {
    const wrapper = mount(AddBookForm, {
      props: { initialTitle: 'Diary', saving: true, error: 'Server down' },
    });

    expect(wrapper.get('[role="alert"]').text()).toBe('Server down');
    expect(wrapper.get('button[type="submit"]').text()).toBe('Adding…');
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined();

    await wrapper.get('button[type="button"]').trigger('click');
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });
});
