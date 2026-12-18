// @req F-NOT-01
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import type { ApiNotification } from '@/services/api';
import NotificationBell from '../NotificationBell.vue';

const api = vi.hoisted(() => ({
  getNotifications: vi.fn<typeof import('@/services/api').getNotifications>(),
  getUnreadNotificationCount: vi.fn<typeof import('@/services/api').getUnreadNotificationCount>(),
  markNotificationRead: vi.fn<typeof import('@/services/api').markNotificationRead>(),
}));
vi.mock('@/services/api', () => api);

const READ_AT = '2026-12-14T16:00:00Z';
const friendRequest: ApiNotification = {
  id: 'notice-friend',
  kind: 'friend-request',
  sourceId: 'request-ana',
  actorName: 'Ana',
  groupId: null,
  groupName: null,
  createdAt: '2026-12-14T15:00:00Z',
  readAt: null,
};

async function setup() {
  const component = { template: '<p />' };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/home', name: 'home', component },
      { path: '/groups', name: 'groups', component },
      { path: '/groups/:groupId', name: 'group-detail', component },
    ],
  });
  await router.push('/home');
  const wrapper = mount(NotificationBell, {
    global: { plugins: [router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { wrapper, router };
}

beforeEach(() => {
  vi.resetAllMocks();
  api.getUnreadNotificationCount.mockResolvedValue({ count: 0 });
  api.getNotifications.mockResolvedValue({ items: [], nextCursor: null });
  api.markNotificationRead.mockResolvedValue({ readAt: READ_AT });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Notification bell', () => {
  it('updates the count and an open list while the reader stays signed in', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const { wrapper } = await setup();
    try {
      const bell = wrapper.get('button.bell');
      expect(bell.attributes('aria-label')).toBe('Notifications');
      await bell.trigger('click');
      await flushPromises();
      expect(bell.attributes('aria-expanded')).toBe('true');
      expect(wrapper.text()).toContain('No notifications yet.');

      api.getUnreadNotificationCount.mockResolvedValue({ count: 1 });
      api.getNotifications.mockResolvedValue({ items: [friendRequest], nextCursor: null });
      await vi.advanceTimersByTimeAsync(10_000);
      expect(bell.attributes('aria-label')).toBe('Notifications, 1 unread');
      expect(wrapper.get('button.notification').text()).toContain('Ana sent you a friend request');

      wrapper.get<HTMLButtonElement>('button.notification').element.focus();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await wrapper.vm.$nextTick();
      expect(bell.attributes('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(bell.element);
    } finally {
      wrapper.unmount();
      visibility.mockRestore();
    }
    const calls = api.getUnreadNotificationCount.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.getUnreadNotificationCount).toHaveBeenCalledTimes(calls);
  });

  it('marks a friend request notification read before opening its existing action row', async () => {
    api.getUnreadNotificationCount
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });
    api.getNotifications.mockResolvedValue({ items: [friendRequest], nextCursor: null });
    const { wrapper, router } = await setup();
    await wrapper.get('button.bell').trigger('click');
    await flushPromises();
    await wrapper.get('button.notification').trigger('click');
    await flushPromises();

    expect(api.markNotificationRead).toHaveBeenCalledWith(
      friendRequest.id,
      expect.any(AbortSignal),
    );
    expect(router.currentRoute.value.fullPath).toBe('/home?friendRequest=request-ana');
    expect(wrapper.get('button.bell').attributes('aria-label')).toBe('Notifications');
    expect(wrapper.get('button.bell').attributes('aria-expanded')).toBe('false');
    wrapper.unmount();
  });

  it.each([
    ['group-invite', 'invite-summer', '/groups?invite=invite-summer'],
    ['chat-message', 'message-summer', '/groups/summer#conversation-title'],
  ] as const)('opens a %s in its specific destination', async (kind, sourceId, path) => {
    api.getNotifications.mockResolvedValue({
      items: [
        {
          ...friendRequest,
          kind,
          sourceId,
          groupId: 'summer',
          groupName: 'Summer challenge',
          readAt: READ_AT,
        },
      ],
      nextCursor: null,
    });
    const { wrapper, router } = await setup();
    await wrapper.get('button.bell').trigger('click');
    await flushPromises();
    await wrapper.get('button.notification').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe(path);
    expect(api.markNotificationRead).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
