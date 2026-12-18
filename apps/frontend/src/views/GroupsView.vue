<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';

import DiscoverableGroupCard from '@/components/groups/DiscoverableGroupCard.vue';
import GroupCard from '@/components/groups/GroupCard.vue';
import MemberAvatar from '@/components/groups/MemberAvatar.vue';
import PagePlate from '@/components/layout/PagePlate.vue';
import PageSkeleton from '@/components/layout/PageSkeleton.vue';
import {
  answerInvite,
  getDiscoverableGroups,
  ApiError,
  getPendingInvites,
  getUserBookClubs,
  getUserGroups,
  joinGroup,
  mapApiClubToSummary,
  mapApiDiscoverableToCard,
  mapApiGroupToSummary,
  type ApiPendingInvite,
} from '@/services/api';
import type { DiscoverableGroup, GroupKind, GroupStatus, GroupSummary } from '@/types/groups';
import { initialsOf } from '@/utils/groups';

// The reader's challenges and book clubs, and their pending invites, all come from the API.
type FilterId = 'all' | GroupKind;

const groups = ref<GroupSummary[]>([]);
const loading = ref(true);
const loadError = ref('');
const invites = ref<ApiPendingInvite[]>([]);
const filter = ref<FilterId>('all');
const message = ref('');
const route = useRoute();
const inviteTarget = computed(() => {
  const id = route.query.invite;
  return typeof id === 'string' ? id : null;
});
const inviteState = ref<'loading' | 'ready' | 'error'>('loading');

const discoverable = ref<DiscoverableGroup[]>([]);
const discoveryLoading = ref(true);
const discoveryError = ref('');
const joinError = ref('');
const discoverySearch = ref('');
const joiningId = ref<string | null>(null);

const filters = computed<{ id: FilterId; label: string; count: number }[]>(() => [
  { id: 'all', label: 'All groups', count: groups.value.length },
  {
    id: 'challenge',
    label: 'Challenges',
    count: groups.value.filter((g) => g.kind === 'challenge').length,
  },
  {
    id: 'book-club',
    label: 'Book clubs',
    count: groups.value.filter((g) => g.kind === 'book-club').length,
  },
]);

const visible = computed(() =>
  groups.value.filter((group) => filter.value === 'all' || group.kind === filter.value),
);

const sections = computed(() =>
  (
    [
      { status: 'active', title: 'Active' },
      { status: 'scheduled', title: 'Coming up' },
      { status: 'completed', title: 'Completed' },
    ] as { status: GroupStatus; title: string }[]
  )
    .map((section) => ({
      ...section,
      groups: visible.value.filter((g) => g.status === section.status),
    }))
    .filter((section) => section.groups.length > 0),
);

const activeCount = computed(() => groups.value.filter((g) => g.status === 'active').length);

const filteredDiscoverable = computed(() => {
  const term = discoverySearch.value.trim().toLowerCase();
  if (!term) return discoverable.value;
  return discoverable.value.filter((group) => group.name.toLowerCase().includes(term));
});

async function loadMine(): Promise<GroupSummary[]> {
  const [challenges, clubs] = await Promise.all([getUserGroups(), getUserBookClubs()]);
  return [
    ...clubs.map((club) => mapApiClubToSummary(club)),
    ...challenges.map((group) => mapApiGroupToSummary(group)),
  ];
}

async function loadDiscovery() {
  discoveryLoading.value = true;
  discoveryError.value = '';
  try {
    const list = await getDiscoverableGroups();
    discoverable.value = list.map((group) => mapApiDiscoverableToCard(group));
  } catch {
    discoveryError.value = 'We could not load public groups. Please refresh the page.';
  } finally {
    discoveryLoading.value = false;
  }
}

onMounted(async () => {
  // Load independently: an invite the API cannot read must not hide the reader's groups.
  void loadDiscovery();
  try {
    groups.value = await loadMine();
  } catch {
    loadError.value = 'We could not load your groups. Please refresh the page.';
  }
  loading.value = false;
});

watch(
  inviteTarget,
  async (id, _previous, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    message.value = '';
    inviteState.value = 'loading';
    try {
      const pending = await getPendingInvites();
      if (!current) return;
      invites.value = pending;
      inviteState.value = 'ready';
    } catch {
      if (!current) return;
      invites.value = [];
      inviteState.value = 'error';
    }
    if (id) {
      await nextTick();
      if (current)
        (
          document.getElementById(`group-invite-${id}`) ??
          document.getElementById('group-invite-status')
        )?.focus();
    }
  },
  { immediate: true },
);

async function answer(invite: ApiPendingInvite, choice: 'accept' | 'decline') {
  try {
    await answerInvite(invite.id, choice);
    invites.value = invites.value.filter((i) => i.id !== invite.id);
    if (choice === 'accept') {
      const mine = await loadMine();
      const known = new Set(groups.value.map((g) => g.id));
      groups.value = [...mine.filter((g) => !known.has(g.id)), ...groups.value];
    }
    message.value =
      choice === 'accept' ? `You joined ${invite.groupName}.` : `You declined ${invite.groupName}.`;
  } catch (error) {
    if (error instanceof ApiError && [404, 409].includes(error.status)) {
      invites.value = invites.value.filter(({ id }) => id !== invite.id);
      message.value = 'This invitation is no longer pending.';
    } else {
      message.value = (error as Error).message;
    }
  }
}

async function join(group: DiscoverableGroup) {
  joiningId.value = group.id;
  joinError.value = '';
  try {
    await joinGroup(group.id);
  } catch (error) {
    joinError.value = (error as Error).message;
    joiningId.value = null;
    return;
  }
  discoverable.value = discoverable.value.filter((g) => g.id !== group.id);
  message.value = `You joined ${group.name}.`;
  try {
    groups.value = await loadMine();
  } catch {
    // The join worked; the reader's list refreshes on the next visit.
  }
  joiningId.value = null;
}

function rematch(group: GroupSummary) {
  message.value = `A rematch of ${group.name} is ready to set up.`;
}
</script>

<template>
  <main class="groups">
    <PagePlate title="Groups" title-id="groups-title">
      <p>Challenges and book clubs with your friends · {{ activeCount }} active</p>
      <template #actions>
        <RouterLink class="plate-button" :to="{ name: 'group-create' }">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          Create group
        </RouterLink>
      </template>
    </PagePlate>

    <div class="page-column">
      <section class="discover" aria-labelledby="discover-title">
        <div class="section-heading">
          <h2 id="discover-title" class="section-title">Discover public groups</h2>
          <span v-if="discoverable.length" class="section-meta">
            {{ filteredDiscoverable.length }}
            {{ filteredDiscoverable.length === 1 ? 'group' : 'groups' }}
          </span>
        </div>
        <label class="discover-search" for="discover-search">
          <span class="discover-search-label">Search by group name</span>
          <input
            id="discover-search"
            v-model="discoverySearch"
            class="field-input"
            type="search"
            placeholder="Search public groups"
          />
        </label>
        <PageSkeleton v-if="discoveryLoading" variant="list" label="Loading public groups…" />
        <p v-else-if="discoveryError" class="empty">{{ discoveryError }}</p>
        <template v-else>
          <p v-if="joinError" class="status" role="status">{{ joinError }}</p>
          <ul v-if="filteredDiscoverable.length" class="discover-list">
            <li v-for="group in filteredDiscoverable" :key="group.id">
              <DiscoverableGroupCard
                :group="group"
                :joining="joiningId === group.id"
                @join="join"
              />
            </li>
          </ul>
          <p v-else-if="discoverable.length" class="empty">
            No public groups match “{{ discoverySearch.trim() }}”.
          </p>
          <p v-else class="empty">No public groups to join yet.</p>
        </template>
      </section>

      <section v-if="invites.length || inviteTarget" class="invites" aria-label="Invitations">
        <p
          v-if="inviteTarget && !message && !invites.some(({ id }) => id === inviteTarget)"
          id="group-invite-status"
          tabindex="-1"
          role="status"
        >
          {{
            inviteState === 'loading'
              ? 'Loading the invitation…'
              : inviteState === 'error'
                ? 'Could not load the invitation.'
                : 'This invitation is no longer pending.'
          }}
        </p>
        <ul>
          <li
            v-for="invite in invites"
            :id="`group-invite-${invite.id}`"
            :key="invite.id"
            class="invite"
            tabindex="-1"
          >
            <MemberAvatar :initials="initialsOf(invite.inviterName)" />
            <div class="invite-text">
              <p class="invite-line">
                {{ invite.inviterName }} invited you to a
                {{ invite.groupKind === 'book-club' ? 'book club' : 'challenge' }}
              </p>
              <p class="invite-detail">{{ invite.groupName }}</p>
            </div>
            <div class="invite-actions">
              <button type="button" class="button button-small" @click="answer(invite, 'accept')">
                Accept
              </button>
              <button type="button" class="button-outline" @click="answer(invite, 'decline')">
                Decline
              </button>
            </div>
          </li>
        </ul>
      </section>

      <p v-if="message" class="status" role="status">{{ message }}</p>

      <div class="page-tabs" role="group" aria-label="Filter groups">
        <button
          v-for="item in filters"
          :key="item.id"
          type="button"
          :class="['page-tab', { active: filter === item.id }]"
          :aria-pressed="filter === item.id"
          @click="filter = item.id"
        >
          {{ item.label }}<span class="count">{{ item.count }}</span>
        </button>
      </div>

      <section
        v-for="section in sections"
        :key="section.status"
        :class="['group-section', section.status]"
        :aria-labelledby="`${section.status}-title`"
      >
        <div class="section-heading">
          <h2 :id="`${section.status}-title`" class="section-title">{{ section.title }}</h2>
          <span class="section-meta">
            {{ section.groups.length }} {{ section.groups.length === 1 ? 'group' : 'groups' }}
          </span>
        </div>
        <ul :class="section.status === 'active' ? 'feature-list' : 'compact-list'">
          <li v-for="group in section.groups" :key="group.id">
            <GroupCard
              :group="group"
              :variant="section.status === 'active' ? 'feature' : 'compact'"
              @rematch="rematch"
            />
          </li>
        </ul>
      </section>
      <PageSkeleton v-if="loading" variant="list" label="Loading your groups…" />
      <p v-else-if="loadError" class="empty" role="alert">{{ loadError }}</p>
      <p v-else-if="!sections.length" class="empty">No groups here yet.</p>
    </div>
  </main>
</template>

<style scoped>
.groups {
  padding: 0 0 var(--space-12);
}

.invites ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.invite {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4) var(--space-6);
  align-items: center;
  padding: var(--space-6) 0;
  border-bottom: 1px solid var(--color-border);
}

.invite-text {
  flex: 1;
  min-width: 240px;
}

.invite-line,
.invite-detail {
  margin: 0;
}

.invite-line strong {
  font-weight: 600;
}

.invite-detail {
  margin-top: 2px;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.invite-actions {
  display: flex;
  gap: var(--space-3);
}

.status {
  margin: var(--space-4) 0 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.page-tabs {
  margin-top: var(--space-2);
}

.group-section {
  padding: var(--space-10) 0 44px;
}

.group-section + .group-section {
  border-top: 1px solid var(--color-border);
}

.section-heading {
  justify-content: flex-start;
  margin-bottom: 22px;
}

.feature-list,
.compact-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.feature-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-10) var(--space-14);
}

.compact-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-6) var(--space-14);
}

.empty {
  padding: var(--space-10) 0;
  color: var(--color-text-muted);
}

.discover {
  padding: var(--space-10) 0 44px;
  border-bottom: 1px solid var(--color-border);
}

.discover-search {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  align-items: flex-start;
  margin-bottom: var(--space-6);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.discover-search .field-input {
  width: min(360px, 100%);
  height: 38px;
}

.discover-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-6) var(--space-14);
  margin: 0;
  padding: 0;
  list-style: none;
}

@media (max-width: 899px) {
  .feature-list,
  .compact-list,
  .discover-list {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
