// @req F-LIB-03 F-PROF-01
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import router from '@/router';
import FolderList from '../FolderList.vue';

describe('FolderList', () => {
  it('asks to create a folder from the new folder tile', async () => {
    const wrapper = mount(FolderList, { props: { folders: [] }, global: { plugins: [router] } });

    await wrapper.get('.new-folder').trigger('click');

    expect(wrapper.emitted('create')).toHaveLength(1);
  });

  it('opens the library on that folder from a folder card (#283)', () => {
    const folders = [{ id: 'f-club', name: 'Book club', bookCount: 3, previewBooks: [] }];
    const wrapper = mount(FolderList, { props: { folders }, global: { plugins: [router] } });

    const link = wrapper.findAll('a').find((a) => a.text().includes('Book club'))!;
    expect(link.attributes('href')).toBe('/library?folder=f-club');
  });
});
