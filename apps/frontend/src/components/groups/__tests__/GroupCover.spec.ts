// @req F-GRP-01
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  requestGroupCoverUpload: vi.fn<typeof import('@/services/api').requestGroupCoverUpload>(),
  setGroupCover: vi.fn<(groupId: string, path: string) => Promise<string>>(),
  removeGroupCover: vi.fn<(groupId: string) => Promise<void>>(),
}));
const storage = vi.hoisted(() => ({
  uploadToSignedUrl: vi.fn<(...args: unknown[]) => Promise<{ error: { message: string } | null }>>(
    async () => ({ error: null }),
  ),
}));

vi.mock('@/services/api', () => api);
vi.mock('@/services/auth', () => ({
  getSupabaseClient: () => ({ storage: { from: () => storage } }),
}));

import GroupCover from '../GroupCover.vue';

function image(): File {
  return new File(['x'], 'cover.png', { type: 'image/png' });
}

async function pick(wrapper: ReturnType<typeof mount>, file: File) {
  const input = wrapper.get('input[type="file"]');
  Object.defineProperty(input.element, 'files', { configurable: true, value: [file] });
  await input.trigger('change');
}

describe('GroupCover', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn<(obj: Blob | MediaSource) => string>(() => 'blob:x');
    URL.revokeObjectURL = vi.fn<(url: string) => void>();
  });

  it('shows the uploaded cover', () => {
    const wrapper = mount(GroupCover, { props: { name: 'Night Owls', src: 'https://c/x.png' } });
    expect(wrapper.get('img').attributes('src')).toBe('https://c/x.png');
  });

  it('shows the default cover with the initials when there is none', () => {
    const wrapper = mount(GroupCover, { props: { name: 'Night Owls', src: null } });
    expect(wrapper.get('.default').text()).toBe('NO');
    expect(wrapper.find('img').exists()).toBe(false);
  });

  it('hides the controls from members', () => {
    const wrapper = mount(GroupCover, { props: { name: 'G', groupId: 'g1', editable: false } });
    expect(wrapper.find('.controls').exists()).toBe(false);
    expect(wrapper.find('input[type="file"]').exists()).toBe(false);
  });

  it('lets the admin upload a cover', async () => {
    api.requestGroupCoverUpload.mockResolvedValue({
      bucket: 'b',
      path: 'g1/cover.png',
      token: 't',
    });
    api.setGroupCover.mockResolvedValue('https://c/new.png');
    const wrapper = mount(GroupCover, { props: { name: 'G', groupId: 'g1', editable: true } });

    await pick(wrapper, image());
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Upload cover')!
      .trigger('click');
    await flushPromises();

    expect(api.requestGroupCoverUpload).toHaveBeenCalledWith('g1', {
      contentType: 'image/png',
      size: 1,
    });
    expect(storage.uploadToSignedUrl).toHaveBeenCalled();
    expect(api.setGroupCover).toHaveBeenCalledWith('g1', 'g1/cover.png');
    expect(wrapper.get('.art img').attributes('src')).toBe('https://c/new.png');
  });

  it('shows the error when the upload fails', async () => {
    api.requestGroupCoverUpload.mockRejectedValue(new Error('Not allowed'));
    const wrapper = mount(GroupCover, { props: { name: 'G', groupId: 'g1', editable: true } });
    await pick(wrapper, image());
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Upload cover')!
      .trigger('click');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe('Not allowed');
    expect(api.setGroupCover).not.toHaveBeenCalled();
  });

  it('lets the admin remove the cover, back to the default', async () => {
    api.removeGroupCover.mockResolvedValue();
    const wrapper = mount(GroupCover, {
      props: { name: 'Night Owls', src: 'https://c/x.png', groupId: 'g1', editable: true },
    });
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Remove cover')!
      .trigger('click');
    await flushPromises();
    expect(api.removeGroupCover).toHaveBeenCalledWith('g1');
    expect(wrapper.get('.default').text()).toBe('NO');
  });
});
