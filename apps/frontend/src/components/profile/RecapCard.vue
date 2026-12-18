<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';

import BookCover from './BookCover.vue';
import type { ApiRecap } from '@/services/api';
import { periodName, recapBook, recapSummaryLine } from '@/utils/recap';

// F-RET-01: a recap on the profile, the newest month (or year) that is over. Null before
// the reader has one (they joined this month) or when it could not be loaded.
const props = withDefaults(defineProps<{ recap: ApiRecap | null; showAll?: boolean }>(), {
  showAll: true,
});

const titleId = computed(() => `recap-title-${props.recap?.period ?? 'none'}`);

const covers = computed(() => (props.recap?.booksFinished ?? []).slice(-3).map(recapBook));

const summary = computed(() =>
  props.recap
    ? recapSummaryLine({ ...props.recap, booksFinished: props.recap.booksFinished.length })
    : '',
);
</script>

<template>
  <section class="recap" :aria-labelledby="titleId">
    <!-- The whole row opens the recap, like the other cards; "All recaps" sits above it. -->
    <div v-if="recap" class="card clickable-card clickable-row">
      <div v-if="covers.length" class="covers card-lift" aria-hidden="true">
        <div v-for="book in covers" :key="book.id" class="cover">
          <BookCover :book="book" />
        </div>
      </div>
      <div class="text">
        <h2 :id="titleId" class="title">
          <RouterLink class="card-link" :to="{ name: 'recap', params: { period: recap.period } }">
            {{ periodName(recap.period) }} recap
          </RouterLink>
        </h2>
        <p class="muted line">{{ summary }}</p>
      </div>
      <RouterLink v-if="showAll" class="text-link card-action all" :to="{ name: 'recaps' }">
        All recaps
      </RouterLink>
    </div>

    <div v-else class="text">
      <h2 :id="titleId" class="title">Monthly recap</h2>
      <p class="muted line">Your first recap arrives at the end of the month.</p>
    </div>
  </section>
</template>

<style scoped>
.recap {
  padding: var(--space-6) 0;
}

/* The hover tint reaches a little past the text, which stays aligned with the sections around it */
.card {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-6);
  align-items: center;
  margin: calc(-1 * var(--space-3));
  padding: var(--space-3);
}

.covers {
  display: flex;
  flex: none;
}

.cover {
  width: 40px;
}

.cover + .cover {
  margin-left: -10px;
}

.text {
  flex: 1;
  min-width: 200px;
}

.title {
  margin: 0;
  font-size: var(--font-size-base);
  font-weight: 600;
}

.line {
  margin: 2px 0 0;
}

.all {
  display: inline-flex;
  align-items: center;
  min-height: var(--control-height);
  font-size: var(--font-size-base);
}
</style>
