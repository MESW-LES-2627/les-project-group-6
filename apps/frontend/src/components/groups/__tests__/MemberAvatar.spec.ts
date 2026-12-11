// @req F-PROF-01
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import MemberAvatar from '../MemberAvatar.vue';

describe('MemberAvatar', () => {
  it('shows the profile picture when the reader has one', () => {
    const wrapper = mount(MemberAvatar, { props: { initials: 'AR', src: 'https://s/a.png' } });
    expect(wrapper.get('img').attributes('src')).toBe('https://s/a.png');
  });

  it('falls back to the initials without a picture', () => {
    const wrapper = mount(MemberAvatar, { props: { initials: 'AR', src: null } });
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.text()).toBe('AR');
  });

  it('falls back to the initials when the picture does not load', async () => {
    const wrapper = mount(MemberAvatar, { props: { initials: 'AR', src: 'https://s/gone.png' } });
    await wrapper.get('img').trigger('error');
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.text()).toBe('AR');
  });
});
