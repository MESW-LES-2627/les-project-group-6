<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';

import MemberAvatar from '@/components/groups/MemberAvatar.vue';
import PagePlate from '@/components/layout/PagePlate.vue';
import PageSkeleton from '@/components/layout/PageSkeleton.vue';
import { getFriendList, removeFriend, type ApiFriend } from '@/services/api';
import { initialsOf } from '@/utils/groups';

// F-SOC-01: the readers the signed-in reader is connected to. The API lists them by
// display name; opening one goes to the same profile page as any other reader.
const friends = ref<ApiFriend[]>([]);
const loading = ref(true);
const loadError = ref('');
const actionError = ref('');
const message = ref('');
const removing = ref<string | null>(null);

onMounted(async () => {
  try {
    friends.value = await getFriendList();
  } catch {
    loadError.value = 'We could not load your friends. Please refresh the page.';
  } finally {
    loading.value = false;
  }
});

async function remove(friend: ApiFriend) {
  if (removing.value) return;
  if (!window.confirm(`Remove ${friend.displayName} from your friends?`)) return;
  removing.value = friend.userId;
  actionError.value = '';
  message.value = '';
  try {
    await removeFriend(friend.userId);
    friends.value = friends.value.filter((f) => f.userId !== friend.userId);
    message.value = `${friend.displayName} is no longer in your friends list.`;
  } catch (error) {
    actionError.value = error instanceof Error ? error.message : 'Failed to remove friend';
  } finally {
    removing.value = null;
  }
}
</script>

<template>
  <main class="friends">
    <PagePlate title="Friends" title-id="friends-title">
      <p>Readers you have connected with</p>
      <template #actions>
        <RouterLink class="plate-link" :to="{ name: 'explore' }">
          Find people in Explore
        </RouterLink>
      </template>
    </PagePlate>

    <div class="page-column">
      <PageSkeleton v-if="loading" variant="rows" :count="4" label="Loading your friends…" />

      <p v-else-if="loadError" class="empty" role="alert">{{ loadError }}</p>

      <section v-else-if="!friends.length" class="empty-state" aria-labelledby="friends-empty">
        <h2 id="friends-empty" class="empty-title">No friends yet</h2>
        <p class="empty-text">
          Find people in Explore and send them a friend request. Readers you connect with show up
          here.
        </p>
        <RouterLink class="button" :to="{ name: 'explore' }">Find people in Explore</RouterLink>
      </section>

      <template v-else>
        <p v-if="message" class="status" role="status">{{ message }}</p>
        <p v-if="actionError" class="error" role="alert">{{ actionError }}</p>

        <ul class="friend-list">
          <li v-for="friend in friends" :key="friend.userId" class="friend">
            <MemberAvatar :initials="initialsOf(friend.displayName)" />
            <div class="identity">
              <RouterLink
                class="name"
                :to="{ name: 'user-profile', params: { username: friend.username } }"
              >
                {{ friend.displayName }}
              </RouterLink>
              <span class="handle">@{{ friend.username }}</span>
            </div>
            <button
              type="button"
              class="button-outline remove"
              :disabled="removing === friend.userId"
              :aria-label="`Remove ${friend.displayName} from your friends`"
              @click="remove(friend)"
            >
              {{ removing === friend.userId ? 'Removing…' : 'Remove' }}
            </button>
          </li>
        </ul>
      </template>
    </div>
  </main>
</template>

<style scoped>
.friends {
  padding: 0 0 var(--space-12);
}

.empty,
.status {
  margin: var(--space-6) 0 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.error {
  margin: var(--space-6) 0 0;
  color: var(--color-error);
  font-size: var(--font-size-sm);
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  max-width: 34rem;
  margin: var(--space-12) auto;
  padding: var(--space-10) var(--space-6);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  text-align: center;
}

.empty-title {
  margin: 0 0 var(--space-2);
  font-family: var(--font-heading);
  font-size: var(--font-size-lg);
  color: var(--color-text);
}

.empty-text {
  margin: 0 0 var(--space-6);
  color: var(--color-text-muted);
  line-height: var(--line-height-body);
}

.friend-list {
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}

.friend {
  display: flex;
  gap: var(--space-4);
  align-items: center;
  padding: var(--space-4) 0;
  border-bottom: 1px solid var(--color-border);
}

.identity {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.name {
  color: var(--color-text);
  font-weight: 600;
  text-decoration: none;
}

.name:hover {
  color: var(--color-primary);
  text-decoration: underline;
}

.handle {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.remove:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}
</style>
