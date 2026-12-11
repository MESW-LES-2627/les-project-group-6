// @req F-BOOK-01
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import { circe } from '@/__tests__/library-fixtures';
import type { BookEdition } from '@/types/library';
import BookEditionPanel from '../BookEditionPanel.vue';

function mountPanel(edition: Partial<BookEdition>) {
  return mount(BookEditionPanel, {
    props: { book: circe, edition: { isbn: null, genres: [], subjects: [], ...edition } },
  });
}

describe('BookEditionPanel', () => {
  it('shows the subjects of the book', () => {
    const wrapper = mountPanel({ subjects: ['science fiction', 'desert', 'politics'] });

    expect(wrapper.get('.subjects').text()).toBe('science fiction, desert, politics');
    expect(wrapper.find('.toggle-subjects').exists()).toBe(false);
  });

  it('shows the first subjects of a long list and expands to the rest', async () => {
    const subjects = Array.from({ length: 10 }, (_, i) => `subject ${i + 1}`);
    const wrapper = mountPanel({ subjects });

    expect(wrapper.get('.subjects').text()).toBe(subjects.slice(0, 5).join(', '));
    const toggle = wrapper.get('.toggle-subjects');
    expect(toggle.text()).toBe('Show 5 more');
    expect(toggle.attributes('aria-expanded')).toBe('false');

    await toggle.trigger('click');

    expect(wrapper.get('.subjects').text()).toBe(subjects.join(', '));
    expect(toggle.text()).toBe('Show less');
    expect(toggle.attributes('aria-expanded')).toBe('true');

    await toggle.trigger('click');
    expect(wrapper.get('.subjects').text()).toBe(subjects.slice(0, 5).join(', '));
  });

  it('shows no empty themes section when the book has no subjects', () => {
    const wrapper = mountPanel({ subjects: [] });

    expect(wrapper.text()).not.toContain('Subjects');
    expect(wrapper.find('.subjects').exists()).toBe(false);
  });
});
