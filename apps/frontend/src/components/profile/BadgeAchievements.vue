<script setup lang="ts">
import type { ApiBadgeCatalogueEntry, ApiBadgeProgress, ApiEarnedBadge } from '@/services/api';

defineProps<{ badges: readonly (ApiBadgeCatalogueEntry | ApiEarnedBadge)[] | null }>();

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
        <div class="badge-heading">
          <svg
            v-if="!('description' in badge)"
            class="badge-icon locked-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <img
            v-else-if="badge.earnedAt && badge.iconUrl?.startsWith('data:image/svg+xml,')"
            class="badge-icon"
            :src="badge.iconUrl"
            alt=""
          />
          <h3 class="badge-name">{{ badge.name }}</h3>
        </div>
        <template v-if="badge.earnedAt">
          <p v-if="badge.icon" class="muted note">{{ badge.description }}</p>
          <p class="muted note">
            Earned
            <time :datetime="badge.earnedAt">{{
              earnedDate.format(new Date(badge.earnedAt))
            }}</time>
          </p>
        </template>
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

.badge-heading {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.badge-icon {
  flex: none;
  width: 20px;
  height: 20px;
}

.locked-icon {
  color: var(--color-text-muted);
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
