// @req F-LIB-03 F-PROF-01
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import router from '@/router';
import FolderList from '../FolderList.vue';

describe('FolderList', () => {
  it('opens the library on that folder from a folder card (#283)', () => {
    const folders = [{ id: 'f-club', name: 'Book club', bookCount: 3, previewBooks: [] }];
    const wrapper = mount(FolderList, { props: { folders }, global: { plugins: [router] } });

    const link = wrapper.findAll('a').find((a) => a.text().includes('Book club'))!;
    expect(link.attributes('href')).toBe('/library?folder=f-club');
  });

  it('"New folder" opens the library with its New folder form (#283)', () => {
    const wrapper = mount(FolderList, { props: { folders: [] }, global: { plugins: [router] } });

    const link = wrapper.findAll('a').find((a) => a.text().includes('New folder'))!;
    expect(link.attributes('href')).toBe('/library?newFolder=1');
  });
});
