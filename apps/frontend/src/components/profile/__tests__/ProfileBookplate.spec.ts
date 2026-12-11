// @req F-PROF-02
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import type { ProfileUser } from '@/types/profile';
import ProfileBookplate from '../ProfileBookplate.vue';

const user = (privacy: ProfileUser['privacy']): ProfileUser => ({
  name: 'Eleanor Whitmore',
  initials: 'EW',
  handle: 'eleanorreads',
  memberSince: '2026-03-01',
  genres: [],
  privacy,
});

describe('ProfileBookplate privacy switch', () => {
  it('says a private profile is seen by friends only and offers to make it public', async () => {
    const wrapper = mount(ProfileBookplate, { props: { user: user('private') } });
    const button = wrapper.get('button.privacy');

    expect(button.text()).toContain('Private, friends only');
    expect(button.attributes('aria-label')).toBe('Private profile, friends only. Make it public');

    await button.trigger('click');
    expect(wrapper.emitted('change-privacy')).toEqual([['public']]);
  });

  it('offers to make a public profile private', async () => {
    const wrapper = mount(ProfileBookplate, { props: { user: user('public') } });
    const button = wrapper.get('button.privacy');

    expect(button.text()).toContain('Public profile');
    await button.trigger('click');
    expect(wrapper.emitted('change-privacy')).toEqual([['private']]);
  });

  it('disables the switch while a change is being saved', () => {
    const wrapper = mount(ProfileBookplate, {
      props: { user: user('public'), savingPrivacy: true },
    });

    expect(wrapper.get('button.privacy').attributes('disabled')).toBeDefined();
  });
});
