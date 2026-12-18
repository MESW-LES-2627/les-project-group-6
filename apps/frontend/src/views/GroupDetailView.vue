<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';

import PageSkeleton from '@/components/layout/PageSkeleton.vue';
import {
  getBookClub,
  getChallengeGroup,
  mapApiClubToDetail,
  mapApiGroupToChallengeDetail,
} from '@/services/api';
import { session } from '@/stores/session';
import type { BookClubDetail, ChallengeDetail } from '@/types/groups';
import BookClubGroupView from '@/views/BookClubGroupView.vue';
import ChallengeGroupView from '@/views/ChallengeGroupView.vue';

const props = defineProps<{ groupId: string }>();
const route = useRoute();

// The group is loaded from the API, as a challenge first and then as a book club.
const apiChallenge = ref<ChallengeDetail | null>(null);
const apiClub = ref<BookClubDetail | null>(null);
/** Bumped after each reload so the club page starts from the new data. */
const version = ref(0);
const loading = ref(true);
/** The signed-in reader (the router guard guarantees a profile). */
const meId = computed(() => session.state.me?.id ?? '');

async function loadClub() {
  const id = props.groupId;
  const club = await getBookClub(id);
  if (id !== props.groupId) return;
  apiClub.value = mapApiClubToDetail(club, meId.value);
  version.value += 1;
}

async function reloadChallenge() {
  const id = props.groupId;
  try {
    const challenge = await getChallengeGroup(id);
    if (id === props.groupId)
      apiChallenge.value = mapApiGroupToChallengeDetail(challenge, meId.value);
  } catch {
    // Keep the page as it is; the action already showed its error
  }
}

watch(
  () => props.groupId,
  async (id, _previous, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    loading.value = true;
    apiChallenge.value = null;
    apiClub.value = null;
    try {
      const challenge = await getChallengeGroup(id);
      if (current) apiChallenge.value = mapApiGroupToChallengeDetail(challenge, meId.value);
    } catch {
      if (!current) return;
      try {
        const club = await getBookClub(id);
        if (current) apiClub.value = mapApiClubToDetail(club, meId.value);
      } catch {
        // Unknown group: show the missing page
      }
    } finally {
      if (current) loading.value = false;
    }
  },
  { immediate: true },
);

function focusConversation() {
  if (route.hash === '#conversation-title') document.getElementById('conversation-title')?.focus();
}

watch(() => route.hash, focusConversation, { flush: 'post' });

async function reloadClub() {
  try {
    await loadClub();
  } catch {
    // Keep the page as it is; the action already showed its error
  }
}
</script>

<template>
  <Transition name="skeleton-swap" mode="out-in" @after-enter="focusConversation">
    <ChallengeGroupView
      v-if="apiChallenge"
      :key="apiChallenge.id"
      :challenge="apiChallenge"
      :me-id="meId"
      @changed="reloadChallenge"
    />
    <BookClubGroupView
      v-else-if="apiClub"
      :key="`${apiClub.id}-${version}`"
      :club="apiClub"
      :me-id="meId"
      @changed="reloadClub"
    />
    <PageSkeleton v-else-if="loading" key="loading" plate label="Loading the group…" />
    <main v-else key="missing" class="page-column missing">
      <h1>This group could not be found.</h1>
      <p>It may have been removed, or you are not a member.</p>
      <RouterLink class="button" :to="{ name: 'groups' }">Back to groups</RouterLink>
    </main>
  </Transition>
</template>

<style scoped>
.missing {
  padding-block: var(--space-12);
}
</style>
