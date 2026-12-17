// @req F-PROF-02
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import router from '@/router';
import { ApiError, type ApiMe, type ApiVisibility, type UpdateMePayload } from '@/services/api';
import { session } from '@/stores/session';
import { TEST_ME } from '@/stores/__tests__/fake-session';
import PrivacyView from '../PrivacyView.vue';

// Signed in as Eleanor, so the router guard lets /privacy open.
vi.mock('@/stores/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/session')>();
  const { readySession } = await import('@/stores/__tests__/fake-session');
  const session = readySession(actual.createSession);
  await session.ensure();
  return { ...actual, session };
});

const api = vi.hoisted(() => ({
  updateMe: vi.fn<(payload: UpdateMePayload) => Promise<ApiMe>>(),
}));
vi.mock('@/services/api', async (original) => ({
  ...(await original<typeof import('@/services/api')>()),
  ...api,
}));

const ALL_FRIENDS: ApiVisibility = {
  books: 'friends',
  stats: 'friends',
  reviews: 'friends',
  activity: 'friends',
  readingNow: 'friends',
  friendsList: 'friends',
};

async function mountView() {
  await router.push('/privacy');
  const wrapper = mount(PrivacyView, { global: { plugins: [router] }, attachTo: document.body });
  await flushPromises();
  return wrapper;
}

type Wrapper = Awaited<ReturnType<typeof mountView>>;
const option = (wrapper: Wrapper, part: string, audience: string) =>
  wrapper.get<HTMLInputElement>(`input[name="${part}"][value="${audience}"]`);
const saveButton = (wrapper: Wrapper) =>
  wrapper.findAll('button').find((b) => b.text() === 'Save changes')!;

beforeEach(() => {
  vi.clearAllMocks();
  // The server merges the parts sent into what is stored, like PATCH /me does.
  api.updateMe.mockImplementation(async (payload) => {
    const visibility = { ...ALL_FRIENDS, ...session.state.me?.visibility, ...payload.visibility };
    // Public: every part as open as it can be; activity and reading now stop at friends.
    const isPublic = Object.entries(visibility).every(([part, audience]) =>
      ['activity', 'readingNow'].includes(part) ? audience === 'friends' : audience === 'everyone',
    );
    return { ...TEST_ME, visibility, profileVisibility: isPublic ? 'public' : 'private' };
  });
  session.updateMe({ visibility: undefined, profileVisibility: 'private' });
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('PrivacyView (#287)', () => {
  it('shows every part with three audiences, starting from friends', async () => {
    const wrapper = await mountView();

    expect(wrapper.get('h1').text()).toBe('Privacy');
    expect(wrapper.findAll('fieldset')).toHaveLength(6);
    expect(wrapper.text()).toContain('Ratings and reviews');
    for (const part of Object.keys(ALL_FRIENDS)) {
      expect(option(wrapper, part, 'friends').element.checked).toBe(true);
      // `get` fails the test when the option is missing.
      expect(option(wrapper, part, 'only_me').element.checked).toBe(false);
    }
    for (const part of ['books', 'stats', 'reviews', 'friendsList']) {
      expect(option(wrapper, part, 'everyone').element.checked).toBe(false);
    }
  });

  it('offers only Only me and Friends for activity and reading now', async () => {
    const wrapper = await mountView();

    for (const part of ['activity', 'readingNow']) {
      expect(wrapper.find(`input[name="${part}"][value="everyone"]`).exists()).toBe(false);
      expect(wrapper.findAll(`input[name="${part}"]`)).toHaveLength(2);
    }
  });

  it('opens on my saved choices', async () => {
    session.updateMe({ visibility: { ...ALL_FRIENDS, reviews: 'only_me', books: 'everyone' } });

    const wrapper = await mountView();

    expect(option(wrapper, 'reviews', 'only_me').element.checked).toBe(true);
    expect(option(wrapper, 'books', 'everyone').element.checked).toBe(true);
    expect(option(wrapper, 'stats', 'friends').element.checked).toBe(true);
  });

  it('saves only the parts I changed and keeps them in the session', async () => {
    const wrapper = await mountView();
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined();

    await option(wrapper, 'reviews', 'only_me').setValue(true);
    await option(wrapper, 'activity', 'only_me').setValue(true);
    await saveButton(wrapper).trigger('submit');
    await flushPromises();

    expect(api.updateMe).toHaveBeenCalledWith({
      visibility: { reviews: 'only_me', activity: 'only_me' },
    });
    expect(session.state.me?.visibility?.reviews).toBe('only_me');
    expect(wrapper.get('[role="status"]').text()).toBe('Your privacy settings are saved.');
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined();
  });

  it('keeps the public/private shortcut in step with the parts', async () => {
    const wrapper = await mountView();

    for (const part of ['books', 'stats', 'reviews', 'friendsList']) {
      await option(wrapper, part, 'everyone').setValue(true);
    }
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(session.state.me?.profileVisibility).toBe('public');
  });

  it('shows the error and keeps my choice when saving fails', async () => {
    api.updateMe.mockRejectedValueOnce(new ApiError('Failed to save your profile', 500));
    const wrapper = await mountView();

    await option(wrapper, 'books', 'only_me').setValue(true);
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe('Failed to save your profile');
    expect(option(wrapper, 'books', 'only_me').element.checked).toBe(true);
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
  });
});
