// @req F-ONB-01
import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, describe, expect, it } from 'vitest';

import { hasSeenWelcome } from '@/services/onboarding';
import WelcomeView from '../WelcomeView.vue';

afterEach(() => window.localStorage.clear());

async function render() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/welcome', name: 'welcome', component: WelcomeView },
      { path: '/login', name: 'login', component: { template: '<p>Login</p>' } },
    ],
  });
  await router.push('/welcome');
  await router.isReady();
  const wrapper = mount(WelcomeView, { global: { plugins: [router] }, attachTo: document.body });
  return { wrapper, router };
}

const key = (name: string, init: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key: name, ...init }));

const part = (wrapper: Awaited<ReturnType<typeof render>>['wrapper']) =>
  wrapper.get('[aria-live="polite"]').text();

describe('welcome story (F-ONB-01)', () => {
  it('opens on what Bookmarked is and remembers that it was shown', async () => {
    expect(hasSeenWelcome()).toBe(false);
    const { wrapper } = await render();

    expect(wrapper.get('h1').text()).toBe('Welcome to Bookmarked');
    expect(wrapper.text()).toContain('A fitness tracker for books.');
    expect(part(wrapper)).toBe('Part 1 of 4');
    expect(wrapper.get<HTMLButtonElement>('button[aria-label="Previous"]').element.disabled).toBe(
      true,
    );
    expect(hasSeenWelcome()).toBe(true);
    wrapper.unmount();
  });

  it('steps forward and back with the buttons and the progress segments', async () => {
    const { wrapper } = await render();
    await wrapper.get('.step.forward').trigger('click');
    expect(part(wrapper)).toBe('Part 2 of 4');
    expect(wrapper.text()).toContain('Every minute, counted.');

    await wrapper.get('button[aria-label="Go to part 3 of 4"]').trigger('click');
    expect(wrapper.text()).toContain('Read together.');
    expect(wrapper.get('[aria-current="step"]').attributes('aria-label')).toBe('Go to part 3 of 4');

    await wrapper.get('button[aria-label="Previous"]').trigger('click');
    expect(part(wrapper)).toBe('Part 2 of 4');
    wrapper.unmount();
  });

  it('steps with the arrow keys, never past either end, and ignores shortcuts', async () => {
    const { wrapper } = await render();
    key('ArrowLeft');
    await wrapper.vm.$nextTick();
    expect(part(wrapper)).toBe('Part 1 of 4');

    for (let i = 0; i < 5; i++) key('ArrowRight');
    await wrapper.vm.$nextTick();
    expect(part(wrapper)).toBe('Part 4 of 4');

    key('ArrowLeft', { metaKey: true });
    key('Enter');
    await wrapper.vm.$nextTick();
    expect(part(wrapper)).toBe('Part 4 of 4');
    wrapper.unmount();
  });

  it('a tap on the left third goes back, anywhere else goes on', async () => {
    const { wrapper } = await render();
    const stage = wrapper.get('.stage');
    stage.element.getBoundingClientRect = () => ({ left: 0, width: 300 }) as DOMRect;

    await stage.trigger('click', { clientX: 250 });
    expect(part(wrapper)).toBe('Part 2 of 4');
    await stage.trigger('click', { clientX: 50 });
    expect(part(wrapper)).toBe('Part 1 of 4');
    wrapper.unmount();
  });

  it('skips straight to login, with the link or Escape', async () => {
    const { wrapper, router } = await render();
    await wrapper.get('a.skip').trigger('click');
    await new Promise((r) => setTimeout(r));
    expect(router.currentRoute.value.name).toBe('login');

    await router.push('/welcome');
    key('Escape');
    await new Promise((r) => setTimeout(r));
    expect(router.currentRoute.value.name).toBe('login');
    wrapper.unmount();
  });

  it('ends on the way in: create an account or log in, and no Skip', async () => {
    const { wrapper } = await render();
    for (let i = 0; i < 3; i++) await wrapper.get('.step.forward').trigger('click');

    expect(wrapper.find('a.skip').exists()).toBe(false);
    expect(wrapper.find('.step.forward').exists()).toBe(false);
    const links = wrapper.findAll('.actions a');
    expect(links.map((l) => [l.text(), l.attributes('href')])).toEqual([
      ['Create an account', '/login?mode=signup'],
      ['I already have an account', '/login'],
    ]);
    wrapper.unmount();
  });
});
