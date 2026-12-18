// @req F-EXP-01 F-SOC-01 F-BOOK-02 F-PROF-01 F-PROF-02
import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { describe, expect, it, vi } from 'vitest';
import AppHeader from '../AppHeader.vue';

describe('AppHeader', () => {
  it('offers sign out from the account menu on every page', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:any(.*)*', component: { template: '<p />' } }],
    });
    const wrapper = mount(AppHeader, {
      props: { initials: 'EW' },
      global: { plugins: [router] },
    });

    await wrapper.get('[aria-label="Account menu"]').trigger('click');
    await wrapper
      .findAll('[role="menuitem"]')
      .find((m) => m.text() === 'Sign out')!
      .trigger('click');

    expect(wrapper.emitted('sign-out')).toHaveLength(1);
    expect(wrapper.find('#account-menu').exists()).toBe(false);
    expect(wrapper.text()).toContain('EW');
  });
  it('offers no separate Friends tab, because friends live on the profile (F-SOC-01)', () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:any(.*)*', component: { template: '<p />' } }],
    });
    const wrapper = mount(AppHeader, {
      props: { initials: 'EW' },
      global: { plugins: [router] },
    });

    expect(wrapper.findAll('.nav-link').map((l) => l.text())).toEqual([
      'Home',
      'Library',
      'Groups',
      'Explore',
      'Profile',
    ]);
  });

  it('links Explore to the explore page', () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:any(.*)*', component: { template: '<p />' } }],
    });
    const wrapper = mount(AppHeader, {
      props: { initials: 'EW' },
      global: { plugins: [router] },
    });

    const explore = wrapper.findAll('.nav-link').find((l) => l.text() === 'Explore')!;
    expect(explore.attributes('href')).toBe('/explore');
    // Search lives on the Explore page, not in the header
    expect(wrapper.find('[role="search"]').exists()).toBe(false);
  });

  describe('account menu', () => {
    function mountHeader() {
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/:any(.*)*', component: { template: '<p />' } }],
      });
      return mount(AppHeader, {
        props: { initials: 'EW' },
        global: { plugins: [router] },
        attachTo: document.body,
      });
    }

    it('closes on a click outside the menu but not inside it', async () => {
      const wrapper = mountHeader();
      await wrapper.get('[aria-label="Account menu"]').trigger('click');

      document.getElementById('account-menu')!.click();
      await wrapper.vm.$nextTick();
      expect(wrapper.find('#account-menu').exists()).toBe(true);

      document.body.click();
      await wrapper.vm.$nextTick();
      expect(wrapper.find('#account-menu').exists()).toBe(false);
      wrapper.unmount();
    });

    it('closes on Escape and returns focus to the menu button', async () => {
      const wrapper = mountHeader();
      await wrapper.get('[aria-label="Account menu"]').trigger('click');

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await wrapper.vm.$nextTick();

      expect(wrapper.find('#account-menu').exists()).toBe(false);
      expect(document.activeElement).toBe(wrapper.get('[aria-label="Account menu"]').element);
      wrapper.unmount();
    });

    it('links Privacy to the privacy page (#287)', async () => {
      const wrapper = mountHeader();
      await wrapper.get('[aria-label="Account menu"]').trigger('click');

      const privacy = wrapper.findAll('[role="menuitem"]').find((m) => m.text() === 'Privacy')!;

      expect(privacy.attributes('href')).toBe('/privacy');
      wrapper.unmount();
    });

    it('Settings opens the settings page (#285)', async () => {
      const wrapper = mountHeader();
      await wrapper.get('[aria-label="Account menu"]').trigger('click');

      const item = (label: string) =>
        wrapper.findAll('[role="menuitem"]').find((m) => m.text() === label)!;
      expect(item('Settings').attributes('href')).toBe('/settings');
      wrapper.unmount();
    });

    it('closes after choosing Settings or Privacy', async () => {
      const wrapper = mountHeader();

      for (const label of ['Settings', 'Privacy']) {
        await wrapper.get('[aria-label="Account menu"]').trigger('click');
        await wrapper
          .findAll('[role="menuitem"]')
          .find((m) => m.text() === label)!
          .trigger('click');
        expect(wrapper.find('#account-menu').exists()).toBe(false);
      }
      wrapper.unmount();
    });

    it('stops listening to the document once unmounted', async () => {
      const remove = vi.spyOn(document, 'removeEventListener');
      const wrapper = mountHeader();

      wrapper.unmount();

      expect(remove).toHaveBeenCalledWith('click', expect.any(Function));
      expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function));
      remove.mockRestore();
    });
  });

  // #180: only platform admins see the moderation queue in the navigation.
  it('adds a Moderation link for platform admins only', () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:any(.*)*', component: { template: '<p />' } }],
    });
    const links = (showModeration: boolean) =>
      mount(AppHeader, {
        props: { initials: 'EW', showModeration },
        global: { plugins: [router] },
      })
        .findAll('.nav-link')
        .map((l) => l.text());

    expect(links(true)).toEqual(['Home', 'Library', 'Groups', 'Explore', 'Profile', 'Moderation']);
    expect(links(false)).not.toContain('Moderation');
  });
});
