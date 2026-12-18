<script setup lang="ts">
import type { ApiBadgeProgress, ApiEarnedBadge } from '@/services/api';

defineProps<{ badges: readonly (ApiBadgeProgress | ApiEarnedBadge)[] | null }>();

const earnedDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function formatProgress({ progress, target, unit }: ApiBadgeProgress): string {
  const label = unit === 'books' && target === 1 ? 'book' : unit;
  return `${progress}/${target} ${label}`;
}
</script>

<template>
  <section class="achievements" aria-labelledby="achievements-title">
    <h2 id="achievements-title" class="section-title">Badges and achievements</h2>
    <p v-if="badges === null" class="muted note">We could not load your badges. Try refreshing.</p>
    <p v-else-if="badges.length === 0" class="muted note">No badges earned yet.</p>
    <ul v-else class="badge-list">
      <li
        v-for="badge in badges"
        :key="badge.id"
        class="badge-card"
        :class="{ earned: badge.earnedAt }"
      >
        <h3 class="badge-name">{{ badge.name }}</h3>
        <p v-if="badge.earnedAt" class="muted note">
          Earned
          <time :datetime="badge.earnedAt">{{ earnedDate.format(new Date(badge.earnedAt)) }}</time>
        </p>
        <template v-else-if="'progress' in badge">
          <p class="muted note">{{ badge.description }}</p>
          <p class="progress">{{ formatProgress(badge) }}</p>
        </template>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.achievements {
  padding: var(--space-8) 0;
  border-top: 1px solid var(--color-border);
}

.badge-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr));
  gap: var(--space-3);
  margin: var(--space-4) 0 0;
  padding: 0;
  list-style: none;
}

.badge-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-control);
  background: var(--color-surface);
}

.badge-card.earned {
  border-color: var(--color-accent);
}

.badge-name {
  margin: 0;
  font-family: var(--font-body);
  font-size: var(--font-size-base);
  font-weight: 600;
}

.note,
.progress {
  margin: 0;
  font-size: var(--font-size-sm);
}

.progress {
  margin-top: auto;
  padding-top: var(--space-1);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
</style>
