<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId } from 'vue';
import { useRouter } from 'vue-router';
import {
  getNotifications,
  getUnreadNotificationCount,
  markNotificationRead,
  type ApiNotification,
} from '@/services/api';

const POLL_INTERVAL = 10_000;
const router = useRouter();
const panelId = useId();
const lifetime = new AbortController();
const root = ref<HTMLElement>();
const bell = ref<HTMLButtonElement>();
const open = ref(false);
const unread = ref(0);
const items = ref<ApiNotification[]>([]);
const nextCursor = ref<string | null>(null);
const loadedOlder = ref(false);
const loading = ref(false);
const opening = ref(false);
const loadError = ref(false);
const openError = ref('');
let poll: ReturnType<typeof setInterval>;
let countVersion = 0;
const label = computed(() =>
  unread.value ? `Notifications, ${unread.value} unread` : 'Notifications',
);
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

async function loadCount() {
  const version = ++countVersion;
  try {
    const { count } = await getUnreadNotificationCount(lifetime.signal);
    if (!lifetime.signal.aborted && version === countVersion) unread.value = count;
  } catch {
    // Keep the last known count. The next poll retries.
  }
}

async function loadList(older = false) {
  if (loading.value || (older && !nextCursor.value)) return;
  loading.value = true;
  loadError.value = false;
  try {
    const page = await getNotifications(lifetime.signal, older ? nextCursor.value! : undefined);
    if (lifetime.signal.aborted) return;
    if (older) {
      const seen = new Set(items.value.map(({ id }) => id));
      items.value = [...items.value, ...page.items.filter(({ id }) => !seen.has(id))];
      loadedOlder.value = true;
    } else {
      const seen = new Set(page.items.map(({ id }) => id));
      const rest = loadedOlder.value ? items.value.filter(({ id }) => !seen.has(id)) : [];
      // An earlier GET can finish after a mark-read request. Read state only moves forward.
      const previousReads = new Map(items.value.map(({ id, readAt }) => [id, readAt]));
      items.value = [
        ...page.items.map((row) => ({
          ...row,
          readAt: row.readAt ?? previousReads.get(row.id) ?? null,
        })),
        ...rest,
      ];
    }
    if (older || !loadedOlder.value) nextCursor.value = page.nextCursor;
  } catch {
    if (!lifetime.signal.aborted) loadError.value = true;
  } finally {
    loading.value = false;
  }
}

function refresh() {
  if (document.visibilityState === 'hidden' || opening.value) return;
  void loadCount();
  if (open.value) void loadList();
}

function toggle() {
  open.value = !open.value;
  if (open.value) {
    openError.value = '';
    void loadCount();
    void loadList();
  }
}

function titleOf(item: ApiNotification): string {
  const actor = item.actorName ?? 'A reader';
  const group = item.groupName ?? 'a group';
  if (item.kind === 'friend-request') return `${actor} sent you a friend request`;
  if (item.kind === 'group-invite') return `${actor} invited you to ${group}`;
  return `${actor} sent a message in ${group}`;
}

async function openItem(item: ApiNotification) {
  if (opening.value) return;
  opening.value = true;
  openError.value = '';
  try {
    if (!item.readAt) {
      const { readAt } = await markNotificationRead(item.id, lifetime.signal);
      if (lifetime.signal.aborted) return;
      items.value = items.value.map((row) => (row.id === item.id ? { ...row, readAt } : row));
      unread.value = Math.max(0, unread.value - 1);
      void loadCount();
    }
    open.value = false;
    if (item.kind === 'friend-request') {
      await router.push({ name: 'home', query: { friendRequest: item.sourceId } });
    } else if (item.kind === 'group-invite') {
      await router.push({ name: 'groups', query: { invite: item.sourceId } });
    } else if (item.groupId) {
      await router.push({
        name: 'group-detail',
        params: { groupId: item.groupId },
        hash: '#conversation-title',
      });
    } else {
      openError.value = 'This chat is no longer available.';
      open.value = true;
    }
  } catch {
    if (!lifetime.signal.aborted) {
      openError.value = 'Could not open this notification. Please try again.';
      open.value = true;
    }
  } finally {
    opening.value = false;
  }
}

function dismissOutside(event: MouseEvent) {
  if (!root.value?.contains(event.target as Node)) open.value = false;
}

function onEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !open.value) return;
  open.value = false;
  bell.value?.focus();
}

onMounted(() => {
  void loadCount();
  poll = setInterval(refresh, POLL_INTERVAL);
  window.addEventListener('focus', refresh);
  document.addEventListener('click', dismissOutside);
  document.addEventListener('keydown', onEscape);
});

onUnmounted(() => {
  lifetime.abort();
  clearInterval(poll);
  window.removeEventListener('focus', refresh);
  document.removeEventListener('click', dismissOutside);
  document.removeEventListener('keydown', onEscape);
});
</script>

<template>
  <div ref="root" class="notification-bell">
    <button
      ref="bell"
      type="button"
      class="bell"
      :aria-label="label"
      :aria-expanded="open"
      :aria-controls="panelId"
      @click="toggle"
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
      <span v-if="unread" class="badge" aria-hidden="true">{{ unread > 9 ? '9+' : unread }}</span>
    </button>
    <section v-show="open" :id="panelId" class="inbox" :aria-labelledby="`${panelId}-title`">
      <h2 :id="`${panelId}-title`">Notifications</h2>
      <p v-if="loadError" role="status">
        Could not load notifications.
        <button class="text-link" type="button" @click="loadList()">Retry</button>
      </p>
      <p v-else-if="loading && !items.length" role="status">Loading notifications…</p>
      <p v-else-if="!items.length">No notifications yet.</p>
      <p v-if="openError" role="status">{{ openError }}</p>
      <ul v-if="items.length">
        <li v-for="item in items" :key="item.id">
          <button
            type="button"
            :class="['notification', { unread: !item.readAt }]"
            :disabled="opening"
            @click="openItem(item)"
          >
            <span v-if="!item.readAt" class="sr-only">Unread. </span>
            <span>{{ titleOf(item) }}</span>
            <time :datetime="item.createdAt">{{
              dateFormat.format(new Date(item.createdAt))
            }}</time>
          </button>
        </li>
      </ul>
      <button
        v-if="nextCursor"
        class="text-link older"
        type="button"
        :disabled="loading"
        @click="loadList(true)"
      >
        Load older notifications
      </button>
    </section>
  </div>
</template>

<style scoped>
.bell {
  position: relative;
  display: grid;
  min-width: var(--control-height);
  height: var(--control-height);
  place-items: center;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--color-text);
  cursor: pointer;
}

.bell:hover,
.bell[aria-expanded='true'] {
  background: var(--color-surface-hover);
}

.badge {
  position: absolute;
  top: 7px;
  right: 6px;
  min-width: 17px;
  height: 17px;
  padding-inline: var(--space-1);
  border-radius: 9px;
  background: var(--color-primary);
  box-shadow: 0 0 0 2px var(--color-bg);
  color: var(--color-on-primary-strong);
  font-size: var(--font-size-2xs);
  font-weight: 700;
  line-height: 17px;
}

.inbox {
  position: absolute;
  top: calc(100% + var(--space-2));
  right: var(--page-gutter);
  z-index: 20;
  width: min(22rem, calc(100% - 2 * var(--page-gutter)));
  max-height: min(27rem, 70dvh);
  overflow: auto;
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  box-shadow: var(--shadow-menu);
}

h2 {
  margin: 0 0 var(--space-2);
  font-size: var(--font-size-md);
}

.inbox ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.notification {
  display: grid;
  width: 100%;
  gap: var(--space-1);
  padding: var(--space-2);
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--color-text);
  font: inherit;
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.notification:hover,
.notification.unread {
  background: var(--color-surface-hover);
}

.notification.unread > span {
  font-weight: 650;
}

.notification time {
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}

.older {
  margin-top: var(--space-2);
}
</style>
