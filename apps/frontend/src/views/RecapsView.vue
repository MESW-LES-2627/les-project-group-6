<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';

import PagePlate from '@/components/layout/PagePlate.vue';
import { getRecaps, type ApiRecapSummary } from '@/services/api';
import { arrivalDay, formatReadingTime, recapSummaryLine, recapYears } from '@/utils/recap';

// F-RET-01: every month that is over, as a year of twelve tiles. A tile's colour follows how
// much was read that month; each one opens that month's recap story. Once a year is over,
// its own recap sits above its months.
const monthly = ref<ApiRecapSummary[]>([]);
const yearly = ref<ApiRecapSummary[]>([]);
const loading = ref(true);
const loadError = ref('');

const years = computed(() => recapYears(monthly.value, yearly.value));

onMounted(async () => {
  try {
    ({ monthly: monthly.value, yearly: yearly.value } = await getRecaps());
  } catch {
    loadError.value = 'We could not load your recaps. Refresh the page to try again.';
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <main class="recaps">
    <PagePlate title="Your recaps" title-id="recaps-title">
      <p class="lede">
        Every month and every year you read, told as a story. A new one arrives on the 1st.
      </p>
      <template #actions>
        <RouterLink class="plate-link" :to="{ name: 'profile' }">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M19 12H5" />
            <path d="m11 6-6 6 6 6" />
          </svg>
          Back to profile
        </RouterLink>
      </template>
    </PagePlate>

    <div class="page-column">
      <p v-if="loading" class="muted status" aria-live="polite">Loading your recaps…</p>
      <p v-else-if="loadError" class="load-error" role="alert">{{ loadError }}</p>
      <p v-else-if="years.length === 0" class="muted status">
        Your first recap arrives at the end of the month. Read a little most days and it will have
        plenty to tell.
      </p>

      <section
        v-for="year in years"
        :key="year.year"
        class="year"
        :aria-labelledby="`year-${year.year}`"
      >
        <h2 :id="`year-${year.year}`" class="year-title">{{ year.year }}</h2>
        <RouterLink
          v-if="year.recap"
          :class="['year-tile', { fresh: year.recap.freshStart }]"
          :to="{ name: 'recap', params: { period: year.recap.period } }"
        >
          <span class="year-name">Your {{ year.year }} in books</span>
          <span class="year-line">{{ recapSummaryLine(year.recap) }}</span>
          <span class="year-open" aria-hidden="true">
            Open
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M5 12h14" />
              <path d="m13 6 6 6-6 6" />
            </svg>
          </span>
        </RouterLink>
        <p v-else class="muted year-soon">
          Your {{ year.year }} recap arrives on {{ arrivalDay(String(year.year)) }}.
        </p>
        <ol class="months">
          <li
            v-for="tile in year.months"
            :key="tile.period"
            :class="['tile', `intensity-${tile.intensity}`, { open: tile.summary }]"
          >
            <RouterLink
              v-if="tile.summary"
              class="tile-link"
              :to="{ name: 'recap', params: { period: tile.period } }"
              :aria-label="`${tile.name} ${year.year}: ${recapSummaryLine(tile.summary)}`"
            >
              <span class="month">{{ tile.shortName }}</span>
              <span v-if="tile.summary.freshStart" class="fresh">Fresh start</span>
              <span v-else class="figures">
                <span class="count">{{ tile.summary.booksFinished }}</span>
                <span class="unit">{{ tile.summary.booksFinished === 1 ? 'book' : 'books' }}</span>
                <span v-if="tile.summary.countedMinutes > 0" class="time">
                  {{ formatReadingTime(tile.summary.countedMinutes) }}
                </span>
              </span>
            </RouterLink>
            <span v-else class="month">
              <span aria-hidden="true">{{ tile.shortName }}</span>
              <span class="sr-only">{{ tile.name }} {{ year.year }}: no recap</span>
            </span>
          </li>
        </ol>
      </section>
    </div>
  </main>
</template>

<style scoped>
.recaps {
  padding: 0 0 var(--space-14);
}

.status {
  margin: var(--space-10) 0 0;
  max-width: 34rem;
}

.load-error {
  margin: var(--space-10) 0 0;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-error);
  border-radius: var(--radius-control);
  color: var(--color-error);
}

.year {
  padding-top: var(--space-12);
}

.year-title {
  margin: 0 0 var(--space-6);
  font-family: var(--font-body);
  font-size: var(--font-size-lg);
  font-weight: 600;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
}

/* The year's own recap: a wide bookplate above its months */
.year-tile {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 4px var(--space-6);
  align-items: center;
  margin: 0 0 18px;
  padding: var(--space-6) var(--space-8);
  border-radius: var(--radius-cover);
  background: var(--color-burgundy);
  color: var(--color-cream);
  text-decoration: none;
  transition:
    transform var(--duration-lift) var(--ease-out),
    box-shadow var(--duration-lift) var(--ease-out);
}

.year-tile.fresh {
  background: var(--color-surface-muted);
  color: var(--color-dark-brown);
}

.year-tile::before {
  content: '';
  position: absolute;
  inset: 6px;
  border: 1px solid currentColor;
  opacity: 0.3;
  pointer-events: none;
}

.year-tile:hover,
.year-tile:focus-visible {
  transform: translateY(-4px);
  box-shadow: var(--shadow-cover);
}

.year-tile:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: var(--space-1);
}

.year-name {
  font-size: var(--font-size-lg);
  font-weight: 700;
  letter-spacing: -0.02em;
}

.year-line {
  grid-row: 2;
  font-size: var(--font-size-sm);
  font-weight: 500;
}

.year-open {
  display: inline-flex;
  grid-row: 1 / span 2;
  grid-column: 2;
  gap: 6px;
  align-items: center;
  font-weight: 600;
}

.year-soon {
  margin: calc(-1 * var(--space-3)) 0 var(--space-6);
  font-size: var(--font-size-sm);
}

.months {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 18px;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Each month is a small bookplate: a field of colour with the plate's inner frame. */
.tile {
  position: relative;
  aspect-ratio: 4 / 5;
  border-radius: var(--radius-cover);
  color: var(--color-text-muted);
}

.tile:not(.open) {
  border: 1px solid var(--color-border);
}

.tile:not(.open) .month {
  position: absolute;
  top: 14px;
  left: 16px;
}

.tile.open {
  transition:
    transform var(--duration-lift) var(--ease-out),
    box-shadow var(--duration-lift) var(--ease-out);
}

.tile.open::before {
  content: '';
  position: absolute;
  inset: 6px;
  border: 1px solid currentColor;
  opacity: 0.3;
  pointer-events: none;
}

.tile.open:hover,
.tile.open:has(.tile-link:focus-visible) {
  transform: translateY(-4px);
  box-shadow: var(--shadow-cover);
}

.tile.open:has(.tile-link:focus-visible) {
  outline: 2px solid var(--color-focus);
  outline-offset: var(--space-1);
}

.intensity-0.open {
  background: var(--color-surface-muted);
  color: var(--color-dark-brown);
}

.intensity-1 {
  background: var(--color-gold);
  color: var(--color-dark-brown);
}

.intensity-2 {
  background: var(--color-copper);
  color: var(--color-cream);
}

.intensity-3 {
  background: var(--color-burgundy);
  color: var(--color-cream);
}

.tile-link {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 14px 16px 16px;
  color: inherit;
  text-decoration: none;
}

.tile-link:focus-visible {
  outline: none;
}

.month {
  font-size: var(--font-size-sm);
  font-weight: 600;
  letter-spacing: 0.01em;
}

.figures {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 6px;
  align-items: baseline;
}

.count {
  font-size: var(--font-size-2xl);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.unit {
  font-size: var(--font-size-sm);
  font-weight: 500;
}

.time {
  grid-column: 1 / -1;
  margin-top: 6px;
  font-size: var(--font-size-xs);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.fresh {
  font-size: var(--font-size-sm);
  font-weight: 500;
}

@media (max-width: 899px) {
  .months {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }
}

@media (max-width: 599px) {
  .months {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .tile-link {
    padding: 10px 12px 12px;
  }

  .year-tile {
    padding: var(--space-4) var(--space-6);
  }

  .year-name {
    font-size: var(--font-size-md);
  }

  .count {
    font-size: var(--font-size-xl);
  }
}

@media (prefers-reduced-motion: reduce) {
  .tile.open,
  .year-tile {
    transition: none;
  }

  .tile.open:hover,
  .tile.open:has(.tile-link:focus-visible),
  .year-tile:hover,
  .year-tile:focus-visible {
    transform: none;
  }
}
</style>
