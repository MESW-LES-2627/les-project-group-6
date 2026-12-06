// @req F-GRP-02 F-GRP-01 F-BOOK-02
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ImagePicker from '../ImagePicker.vue';

function image(type = 'image/png', size = 100, name = 'pic.png'): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

async function pick(wrapper: ReturnType<typeof mount>, file: File) {
  const input = wrapper.get('input[type="file"]');
  Object.defineProperty(input.element, 'files', { configurable: true, value: [file] });
  await input.trigger('change');
}

beforeEach(() => {
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: vi.fn<(obj: Blob | MediaSource) => string>(() => 'blob:preview'),
    revokeObjectURL: vi.fn<(url: string) => void>(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ImagePicker', () => {
  it('has a labelled paperclip button and an image-only file input', () => {
    const wrapper = mount(ImagePicker, { props: { label: 'Attach a picture' } });
    expect(wrapper.get('button').attributes('aria-label')).toBe('Attach a picture');
    expect(wrapper.get('input[type="file"]').attributes('accept')).toBe(
      'image/jpeg,image/png,image/webp',
    );
  });

  it('opens the file dialog from the paperclip', async () => {
    const wrapper = mount(ImagePicker);
    const click = vi.spyOn(wrapper.get('input[type="file"]').element as HTMLInputElement, 'click');
    await wrapper.get('button').trigger('click');
    expect(click).toHaveBeenCalled();
  });

  it('emits the picked image and shows a preview that can be removed', async () => {
    const wrapper = mount(ImagePicker, {
      props: { 'onUpdate:modelValue': (f: File | null) => wrapper.setProps({ modelValue: f }) },
    });
    const file = image();
    await pick(wrapper, file);

    expect(wrapper.emitted('update:modelValue')).toEqual([[file]]);
    expect(wrapper.get('.preview img').attributes('src')).toBe('blob:preview');

    await wrapper.get('button[aria-label="Remove pic.png"]').trigger('click');
    const emitted = wrapper.emitted('update:modelValue')!;
    expect(emitted[emitted.length - 1]).toEqual([null]);
    expect(wrapper.find('.preview').exists()).toBe(false);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
  });

  it('refuses a wrong type or a file over 5 MB with a friendly message', async () => {
    const wrapper = mount(ImagePicker);
    await pick(wrapper, image('image/gif', 100, 'a.gif'));
    expect(wrapper.get('[role="alert"]').text()).toBe('Choose a JPEG, PNG or WebP image.');

    await pick(wrapper, image('image/png', 5 * 1024 * 1024 + 1));
    expect(wrapper.get('[role="alert"]').text()).toBe('The image is too large. The limit is 5 MB.');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
  });

  it('revokes the preview when it goes away', () => {
    const wrapper = mount(ImagePicker, { props: { modelValue: image() } });
    wrapper.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
  });
});
