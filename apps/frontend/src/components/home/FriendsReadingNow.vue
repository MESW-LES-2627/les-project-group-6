<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';

import MemberAvatar from '@/components/groups/MemberAvatar.vue';
import { getFriendsReadingNow, type ApiFriendReadingNow } from '@/services/api';
import type { ReadingFriend } from '@/types/home';
import { initialsOf } from '@/utils/groups';

// F-SOC-04: the reader's friends with a reading session running right now. The server
// decides who is a friend and which sessions are running.
function toReadingFriend(friend: ApiFriendReadingNow): ReadingFriend {
  return {
    userId: friend.userId,
    initials: initialsOf(friend.displayName),
    name: friend.displayName,
    username: friend.username,
    photoUrl: friend.photoUrl,
    bookId: friend.book.id,
    book: friend.book.title,
  };
}

const friends = ref<ReadingFriend[]>([]);
const state = ref<'loading' | 'ready' | 'error'>('loading');

onMounted(async () => {
  try {
    friends.value = (await getFriendsReadingNow()).map(toReadingFriend);
    state.value = 'ready';
  } catch {
    state.value = 'error';
  }
});
</script>

<template>
  <p v-if="state === 'loading'" class="muted">Loading…</p>
  <p v-else-if="state === 'error'" class="muted">We could not load your friends right now.</p>
  <p v-else-if="friends.length === 0" class="muted empty">
    None of your friends is reading right now.
  </p>
  <ul v-else class="reading-now">
    <li v-for="friend in friends" :key="friend.userId">
      <MemberAvatar :initials="friend.initials" :src="friend.photoUrl" size="sm" />
      <span>
        <RouterLink
          :to="{ name: 'user-profile', params: { username: friend.username } }"
          class="friend-name"
          >{{ friend.name }}</RouterLink
        >
        <span class="muted">
          · <cite>{{ friend.book }}</cite></span
        >
      </span>
    </li>
  </ul>
</template>

<style scoped>
.reading-now {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.reading-now li {
  display: flex;
  gap: var(--space-3);
  align-items: center;
}

.friend-name {
  color: #432818;
  text-decoration: none;
}

.friend-name:hover {
  color: #6f1d1b;
  text-decoration: underline;
}

.empty {
  margin: 0;
  font-size: var(--font-size-sm);
}

cite {
  font-family: var(--font-heading);
  font-style: italic;
}
</style>
