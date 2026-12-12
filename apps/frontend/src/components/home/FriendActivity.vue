<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';

import MemberAvatar from '@/components/groups/MemberAvatar.vue';
import { getFriendsActivity, type ApiActivityEvent } from '@/services/api';
import { activityVerb, timeAgo } from '@/utils/activity';
import { initialsOf } from '@/utils/groups';

// F-SOC-03: what my friends reviewed and finished, newest first, 10 at a time.
const events = ref<ApiActivityEvent[]>([]);
const nextCursor = ref<string | null>(null);
const state = ref<'loading' | 'ready' | 'error'>('loading');
const loadingMore = ref(false);
const moreFailed = ref(false);

async function loadFirst() {
  state.value = 'loading';
  try {
    const page = await getFriendsActivity();
    events.value = page.events;
    nextCursor.value = page.nextCursor;
    state.value = 'ready';
  } catch {
    state.value = 'error';
  }
}

async function loadMore() {
  if (!nextCursor.value || loadingMore.value) return;
  loadingMore.value = true;
  moreFailed.value = false;
  try {
    const page = await getFriendsActivity(nextCursor.value);
    events.value = [...events.value, ...page.events];
    nextCursor.value = page.nextCursor;
  } catch {
    moreFailed.value = true;
  } finally {
    loadingMore.value = false;
  }
}

onMounted(loadFirst);
</script>

<template>
  <section class="section" aria-labelledby="circle-title">
    <h2 id="circle-title" class="section-title heading-gap">From your circle</h2>

    <p v-if="state === 'loading'" class="note">Loading your friends' activity…</p>
    <p v-else-if="state === 'error'" class="note" role="alert">
      Could not load your friends' activity.
      <button type="button" class="text-button" @click="loadFirst">Try again</button>
    </p>
    <p v-else-if="events.length === 0" class="note empty">
      Nothing from your friends yet. When they review or finish a book, it shows up here.
    </p>

    <template v-else>
      <ul class="activity">
        <li v-for="event in events" :key="event.id" :data-kind="event.kind">
          <MemberAvatar
            :initials="initialsOf(event.actor.displayName)"
            :src="event.actor.photoUrl"
          />
          <div>
            <p class="activity-title">
              <RouterLink
                class="actor"
                :to="{ name: 'user-profile', params: { username: event.actor.username } }"
                >{{ event.actor.displayName }}</RouterLink
              >
              {{ activityVerb(event) }}
              <RouterLink class="book" :to="`/library/${event.book.id}`">
                <cite>{{ event.book.title }}</cite>
              </RouterLink>
            </p>
            <p class="activity-detail">
              <span
                v-if="event.rating !== null"
                class="stars"
                role="img"
                :aria-label="`${event.rating} out of 5 stars`"
                >{{ '★'.repeat(event.rating) }}{{ '☆'.repeat(5 - event.rating) }}</span
              >
              <time :datetime="event.occurredAt">{{ timeAgo(event.occurredAt) }}</time>
            </p>
          </div>
        </li>
      </ul>

      <p v-if="moreFailed" class="note" role="alert">Could not load more. Try again.</p>
      <button
        v-if="nextCursor"
        type="button"
        class="load-more"
        :disabled="loadingMore"
        @click="loadMore"
      >
        {{ loadingMore ? 'Loading…' : 'Load more' }}
      </button>
    </template>
  </section>
</template>

<style scoped>
.section {
  padding: var(--space-10) 0 34px;
}

.heading-gap {
  margin-bottom: 22px;
}

.activity {
  display: flex;
  flex-direction: column;
  gap: 22px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.activity li {
  display: flex;
  gap: 14px;
}

.activity-title,
.activity-detail {
  margin: 0;
}

.activity-title {
  font-weight: 500;
}

.actor,
.book {
  color: var(--color-text);
  text-decoration: none;
}

.actor:hover,
.book:hover {
  color: var(--color-primary);
  text-decoration: underline;
}

.activity-detail {
  display: flex;
  gap: var(--space-2);
  margin-top: 2px;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.stars {
  color: var(--color-gold);
  letter-spacing: 1px;
}

.note {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.text-button {
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-primary);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.load-more {
  margin-top: var(--space-6);
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-primary);
  border-radius: 999px;
  background: transparent;
  color: var(--color-primary);
  font: inherit;
  font-size: var(--font-size-sm);
  cursor: pointer;
}

.load-more:hover:not(:disabled) {
  background: var(--color-primary);
  color: var(--color-on-primary-strong);
}

.load-more:disabled {
  opacity: 0.6;
  cursor: progress;
}
</style>
