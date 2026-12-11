// @req F-PROF-01
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  requestProfilePhotoUpload: vi.fn<typeof import('@/services/api').requestProfilePhotoUpload>(),
  setProfilePhoto: vi.fn<(path: string) => Promise<string>>(),
  removeProfilePhoto: vi.fn<() => Promise<void>>(),
  updateMe: vi.fn<typeof import('@/services/api').updateMe>(),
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

import ProfileEditor from '../ProfileEditor.vue';

async function pick(wrapper: ReturnType<typeof mount>, file: File) {
  const input = wrapper.get('input[type="file"]');
  Object.defineProperty(input.element, 'files', { configurable: true, value: [file] });
  await input.trigger('change');
}

const props = { name: 'Ana Reads', initials: 'AR', photoUrl: null, bio: null };

describe('ProfileEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn<(obj: Blob | MediaSource) => string>(() => 'blob:x');
    URL.revokeObjectURL = vi.fn<(url: string) => void>();
  });

  it('uploads a PNG and shows it as the new picture', async () => {
    api.requestProfilePhotoUpload.mockResolvedValue({
      bucket: 'avatars',
      path: 'users/u1/a.png',
      token: 't',
    });
    api.setProfilePhoto.mockResolvedValue('https://s/avatars/users/u1/a.png');
    const wrapper = mount(ProfileEditor, { props });

    await pick(wrapper, new File(['x'.repeat(1024)], 'me.png', { type: 'image/png' }));
    await wrapper.get('[data-test="save-photo"]').trigger('click');
    await flushPromises();

    expect(api.requestProfilePhotoUpload).toHaveBeenCalledWith({
      contentType: 'image/png',
      size: 1024,
    });
    expect(api.setProfilePhoto).toHaveBeenCalledWith('users/u1/a.png');
    expect(wrapper.get('.avatar img').attributes('src')).toBe('https://s/avatars/users/u1/a.png');
    expect(wrapper.emitted('photo')?.[0]).toEqual(['https://s/avatars/users/u1/a.png']);
  });

  it('refuses a PDF without asking the API, and the picture does not change', async () => {
    const wrapper = mount(ProfileEditor, { props });
    await pick(wrapper, new File(['x'], 'cv.pdf', { type: 'application/pdf' }));
    expect(wrapper.get('[role="alert"]').text()).toMatch(/JPEG, PNG or WebP/);
    expect(api.requestProfilePhotoUpload).not.toHaveBeenCalled();
    expect(wrapper.find('.avatar img').exists()).toBe(false);
  });

  it('refuses a 20 MB file', async () => {
    const wrapper = mount(ProfileEditor, { props });
    const big = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 20 * 1024 * 1024 });
    await pick(wrapper, big);
    expect(wrapper.get('[role="alert"]').text()).toMatch(/too large/);
    expect(api.requestProfilePhotoUpload).not.toHaveBeenCalled();
  });

  it('removes the picture and shows the initials again', async () => {
    api.removeProfilePhoto.mockResolvedValue();
    const wrapper = mount(ProfileEditor, { props: { ...props, photoUrl: 'https://s/a.png' } });
    await wrapper.get('[data-test="remove-photo"]').trigger('click');
    await flushPromises();
    expect(api.removeProfilePhoto).toHaveBeenCalled();
    expect(wrapper.find('.avatar img').exists()).toBe(false);
    expect(wrapper.get('.avatar').text()).toBe('AR');
    expect(wrapper.emitted('photo')?.[0]).toEqual([null]);
  });

  it('saves the bio', async () => {
    api.updateMe.mockResolvedValue({ bio: 'Fantasy and coffee' } as Awaited<
      ReturnType<typeof api.updateMe>
    >);
    const wrapper = mount(ProfileEditor, { props });
    await wrapper.get('textarea').setValue('Fantasy and coffee');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(api.updateMe).toHaveBeenCalledWith({ bio: 'Fantasy and coffee' });
    expect(wrapper.emitted('bio')?.[0]).toEqual(['Fantasy and coffee']);
  });

  it('cannot save a bio over 160 characters and says how many are over', async () => {
    const wrapper = mount(ProfileEditor, { props });
    await wrapper.get('textarea').setValue('a'.repeat(165));
    expect(wrapper.get('[data-test="bio-count"]').text()).toMatch(/5 characters over/);
    expect(wrapper.get('[data-test="save-bio"]').attributes('disabled')).toBeDefined();
    await wrapper.get('form').trigger('submit');
    expect(api.updateMe).not.toHaveBeenCalled();
  });
});
