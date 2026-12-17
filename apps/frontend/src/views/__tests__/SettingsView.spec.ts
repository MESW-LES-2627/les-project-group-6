// @req F-PROF-01 F-PROF-02 F-AUTH-02
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import router from '@/router';
import { ApiError, type ApiMe, type UpdateMePayload } from '@/services/api';
import { session } from '@/stores/session';
import { TEST_ME } from '@/stores/__tests__/fake-session';
import SettingsView from '../SettingsView.vue';

// Signed in as Eleanor (Europe/Lisbon, private), so the router guard lets /settings open.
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

const auth = vi.hoisted(() => ({
  usesPassword: vi.fn<() => Promise<boolean>>(),
  changePassword: vi.fn<(current: string, next: string) => Promise<void>>(),
}));
vi.mock('@/services/auth', async (original) => {
  const actual = await original<typeof import('@/services/auth')>();
  return { ...actual, authProvider: { ...actual.authProvider, ...auth } };
});

async function mountView(path = '/settings') {
  await router.push(path);
  const wrapper = mount(SettingsView, { global: { plugins: [router] }, attachTo: document.body });
  await flushPromises();
  return wrapper;
}

const field = (wrapper: Awaited<ReturnType<typeof mountView>>, id: string) =>
  wrapper.get<HTMLInputElement>(`#${id}`);
const saveButton = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
  wrapper.findAll('button').find((b) => b.text() === 'Save changes')!;

beforeEach(() => {
  vi.clearAllMocks();
  auth.usesPassword.mockResolvedValue(true);
  auth.changePassword.mockResolvedValue();
  api.updateMe.mockImplementation(async (payload) => ({ ...TEST_ME, ...payload }) as ApiMe);
  session.updateMe({
    displayName: TEST_ME.displayName,
    timezone: TEST_ME.timezone,
    profileVisibility: TEST_ME.profileVisibility,
  });
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('SettingsView (#285)', () => {
  it('opens on my current display name, time zone and visibility', async () => {
    const wrapper = await mountView();

    expect(wrapper.get('h1').text()).toBe('Settings');
    expect(field(wrapper, 'settings-name').element.value).toBe('Eleanor Whitmore');
    expect(wrapper.get<HTMLSelectElement>('#settings-timezone').element.value).toBe(
      'Europe/Lisbon',
    );
    expect(wrapper.get<HTMLInputElement>('input[value="private"]').element.checked).toBe(true);
    // Nothing changed yet, so there is nothing to save.
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });

  it('saves only what changed and updates the header', async () => {
    const wrapper = await mountView();

    await field(wrapper, 'settings-name').setValue('  Ana S.  ');
    await wrapper.get('#settings-timezone').setValue('America/Sao_Paulo');
    await wrapper.get('input[value="public"]').setValue(true);
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(api.updateMe).toHaveBeenCalledExactlyOnceWith({
      displayName: 'Ana S.',
      timezone: 'America/Sao_Paulo',
      profileVisibility: 'public',
    });
    expect(wrapper.get('[role="status"]').text()).toBe('Your settings are saved.');
    expect(session.state.me?.displayName).toBe('Ana S.');
    expect(session.state.me?.profileVisibility).toBe('public');
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });

  it('sends just the time zone when only it changed', async () => {
    const wrapper = await mountView();

    await wrapper.get('#settings-timezone').setValue('Asia/Tokyo');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(api.updateMe).toHaveBeenCalledExactlyOnceWith({ timezone: 'Asia/Tokyo' });
    wrapper.unmount();
  });

  it('refuses an empty display name and saves nothing', async () => {
    const wrapper = await mountView();

    await field(wrapper, 'settings-name').setValue('   ');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe(
      'Your display name needs 1 to 255 characters.',
    );
    expect(field(wrapper, 'settings-name').attributes('aria-invalid')).toBe('true');
    expect(api.updateMe).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("shows the server's error and keeps what I typed", async () => {
    api.updateMe.mockRejectedValueOnce(new ApiError('Invalid timezone: Mars/Base', 400));
    const wrapper = await mountView();

    await field(wrapper, 'settings-name').setValue('Ana S.');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe('Invalid timezone: Mars/Base');
    expect(field(wrapper, 'settings-name').element.value).toBe('Ana S.');
    wrapper.unmount();
  });

  it('the Privacy menu item lands on the visibility choice', async () => {
    const wrapper = await mountView('/settings#privacy');

    expect(document.activeElement).toBe(wrapper.get('input[value="private"]').element);
    wrapper.unmount();
  });

  describe('password', () => {
    const passwordForm = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
      wrapper.findAll('form')[1]!;

    async function fill(
      wrapper: Awaited<ReturnType<typeof mountView>>,
      current: string,
      next: string,
      confirm = next,
    ) {
      await field(wrapper, 'settings-current-password').setValue(current);
      await field(wrapper, 'settings-new-password').setValue(next);
      await field(wrapper, 'settings-confirm-password').setValue(confirm);
      await passwordForm(wrapper).trigger('submit');
      await flushPromises();
    }

    it('changes it with the current password and clears the fields', async () => {
      const wrapper = await mountView();

      await fill(wrapper, 'old-password-123', 'new-password-456');

      expect(auth.changePassword).toHaveBeenCalledExactlyOnceWith(
        'old-password-123',
        'new-password-456',
      );
      expect(wrapper.get('[role="status"]').text()).toBe('Your password was changed.');
      expect(field(wrapper, 'settings-current-password').element.value).toBe('');
      expect(field(wrapper, 'settings-new-password').element.value).toBe('');
      wrapper.unmount();
    });

    it('shows a wrong current password and keeps the old one', async () => {
      auth.changePassword.mockRejectedValueOnce(new Error('Your current password is not correct.'));
      const wrapper = await mountView();

      await fill(wrapper, 'wrong-password', 'new-password-456');

      expect(wrapper.get('[role="alert"]').text()).toBe('Your current password is not correct.');
      expect(wrapper.find('[role="status"]').exists()).toBe(false);
      wrapper.unmount();
    });

    it('checks the new password before sending anything', async () => {
      const wrapper = await mountView();

      await fill(wrapper, '', 'new-password-456');
      expect(wrapper.get('[role="alert"]').text()).toBe(
        'Fill in your current password and the new one twice.',
      );
      await fill(wrapper, 'old-password-123', 'short');
      expect(wrapper.get('[role="alert"]').text()).toBe(
        'Use at least 12 characters for the new password.',
      );
      await fill(wrapper, 'old-password-123', 'new-password-456', 'new-password-789');
      expect(wrapper.get('[role="alert"]').text()).toBe('The new passwords do not match.');
      expect(auth.changePassword).not.toHaveBeenCalled();
      wrapper.unmount();
    });

    it('explains there is no password for accounts that sign in with Google', async () => {
      auth.usesPassword.mockResolvedValue(false);
      const wrapper = await mountView();

      expect(wrapper.text()).toContain('there is no password to change here');
      expect(wrapper.find('#settings-current-password').exists()).toBe(false);
      wrapper.unmount();
    });
  });
});
