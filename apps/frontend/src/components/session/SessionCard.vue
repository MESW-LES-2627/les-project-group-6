<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';

import BookCoverImage from '@/components/library/BookCoverImage.vue';
import type { HomeSession } from '@/types/home';
import { formatClock, formatDuration } from '@/utils/session';

// The reader's running session on Home (#226). The whole card opens the session page,
// which resumes the running session instead of starting a new one. There is no pause
// yet (F-READ-01), so a session shown here is always active.
const props = defineProps<{ session: HomeSession }>();

// The server counted `elapsedSeconds` when Home loaded; keep counting locally.
const elapsed = ref(props.session.elapsedSeconds);
watch(
  () => props.session.elapsedSeconds,
  (seconds) => (elapsed.value = seconds),
);

let interval: number | undefined;
onMounted(() => {
  interval = window.setInterval(() => (elapsed.value += 1), 1000);
});
onBeforeUnmount(() => window.clearInterval(interval));

const clock = computed(() => formatClock(elapsed.value));
// Screen readers get the minutes, not a label that changes every second.
const spoken = computed(() => formatDuration(elapsed.value).toLowerCase());
</script>

<template>
  <section class="session-card-wrap" aria-label="Your reading session">
    <RouterLink class="session-card" :to="`/session/${session.bookId}`">
      <span class="session-cover" aria-hidden="true">
        <BookCoverImage :src="session.cover" :title="session.title" />
      </span>

      <span class="session-body">
        <span class="session-eyebrow">
          Reading session
          <span class="session-status">
            <span class="status-dot" aria-hidden="true"></span>
            Active
          </span>
        </span>
        <span class="session-title">{{ session.title }}</span>
        <span v-if="session.author" class="session-author">{{ session.author }}</span>
      </span>

      <span class="session-time">
        <span class="session-clock" aria-hidden="true">{{ clock }}</span>
        <span class="sr-only">Running for {{ spoken }}.</span>
        <span class="session-continue">
          Continue
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12h14" />
            <path d="m13 6 6 6-6 6" />
          </svg>
        </span>
      </span>
    </RouterLink>
  </section>
</template>

<style scoped>
.session-card-wrap {
  margin-top: var(--space-8);
}

.session-card {
  display: flex;
  gap: var(--space-6);
  align-items: center;
  padding: var(--space-4) var(--space-6) var(--space-4) var(--space-4);
  border: 1px solid var(--color-border);
  border-left: 3px solid var(--color-primary);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  color: var(--color-text);
  text-decoration: none;
  transition:
    background-color var(--duration-fast),
    border-color var(--duration-fast);
}

.session-card:hover {
  border-color: var(--color-accent);
  border-left-color: var(--color-primary);
  background: var(--color-surface-hover);
}

.session-cover {
  display: block;
  flex: none;
  width: 48px;
}

.session-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.session-eyebrow {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: center;
  color: var(--color-text-muted);
  font-size: var(--font-size-2xs);
  font-weight: var(--font-weight-medium);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.session-status {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  color: var(--color-primary);
  font-weight: var(--font-weight-semibold);
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-primary);
  animation: breathe 2.4s var(--ease-out) infinite;
}

.session-title {
  margin-top: var(--space-1);
  overflow: hidden;
  font-family: var(--font-heading);
  font-size: 1.25rem;
  font-weight: 600;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.session-author {
  margin-top: 2px;
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.session-time {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: var(--space-1);
  align-items: flex-end;
}

.session-clock {
  font-family: var(--font-heading);
  font-size: var(--font-size-lg);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  line-height: 1;
}

.session-continue {
  display: inline-flex;
  gap: var(--space-1);
  align-items: center;
  color: var(--color-primary);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.session-card:hover .session-continue svg {
  transform: translateX(2px);
}

.session-continue svg {
  transition: transform var(--duration-fast) var(--ease-out);
}

@keyframes breathe {
  50% {
    opacity: 0.35;
  }
}

@media (prefers-reduced-motion: reduce) {
  .status-dot {
    animation: none;
  }
}

@media (max-width: 639px) {
  .session-card {
    gap: var(--space-4);
    padding-right: var(--space-4);
  }

  .session-cover {
    width: 40px;
  }

  .session-clock {
    font-size: var(--font-size-md);
  }
}
</style>
