// @req F-PROF-01
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import router from '@/router';
import BookShelf from '../BookShelf.vue';

describe('BookShelf', () => {
  it('draws an empty shelf when no book is finished yet', () => {
    const wrapper = mount(BookShelf, { props: { spines: [] } });

    expect(wrapper.get('.count').text()).toBe('0 finished');
    expect(wrapper.find('.scroller').exists()).toBe(false);
    expect(wrapper.findAll('.placeholder')).toHaveLength(5);
    expect(wrapper.get('.empty-text').text()).toBe('Finish a book to start your shelf');
  });

  it('opens the book page from a book on the shelf (#283)', () => {
    const spines = [
      {
        book: {
          id: 'b-emma',
          title: 'Emma',
          author: 'Jane Austen',
          cover: { background: '#000', ink: '#fff', accent: '#ccc', motif: 'block' as const },
        },
        width: 30,
        height: 180,
      },
    ];
    const wrapper = mount(BookShelf, { props: { spines }, global: { plugins: [router] } });

    const link = wrapper.get('a[aria-label="Emma by Jane Austen"]');
    expect(link.attributes('href')).toBe('/library/b-emma');
  });
});
