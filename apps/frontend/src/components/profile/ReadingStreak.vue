<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';

import type { Streak } from '@/types/profile';
import { formatDayMonth, parseIsoDate } from '@/utils/date';

// The reading streak on a profile (F-READ-04, F-PROF-01): current and best run, a word
// on today, and the last 28 days with each run of consecutive reading days drawn as one
// ribbon. The same component serves the reader's own profile and a friend's.
const props = defineProps<{
  /** null when the streak could not be loaded: say so instead of showing an empty streak. */
  streak: Streak | null;
  /** Another reader's profile; leave it out on the signed-in reader's own profile. */
  reader?: { name: string; isFriend: boolean };
}>();

const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

type State = 'today' | 'pending' | 'lost' | 'new';

const state = computed<State>(() => {
  const s = props.streak;
  if (!s || s.current === 0) return s && s.longest > 0 ? 'lost' : 'new';
  return s.readToday ? 'today' : 'pending';
});

// The days of the current run: `current` days ending today, or yesterday while today is open.
const runDates = computed(() => {
  const s = props.streak;
  const run = new Set<string>();
  if (!s || s.current === 0) return run;
  const end = s.days.length - (s.readToday ? 1 : 2);
  for (let i = end; i >= 0 && i > end - s.current; i--) run.add(s.days[i]!.date);
  return run;
});

const days = computed(() => {
  const list = props.streak?.days ?? [];
  const inRun = (i: number) => runDates.value.has(list[i]?.date ?? '');
  // Neighbours in the same week row, read the same way (current run or an earlier one).
  const joins = (i: number, j: number) =>
    j >= 0 &&
    j < list.length &&
    Math.floor(i / 7) === Math.floor(j / 7) &&
    Boolean(list[j]?.read) &&
    inRun(i) === inRun(j);

  return list.map((day, i) => {
    const isToday = i === list.length - 1;
    const run = inRun(i);
    let status = day.read ? 'read' : 'no reading';
    if (run) status = 'read, part of the current streak';
    if (isToday) status = day.read ? 'read today' : 'today, not read yet';
    return {
      ...day,
      isToday,
      run,
      joinPrev: day.read && joins(i, i - 1),
      joinNext: day.read && joins(i, i + 1),
      row: Math.floor(i / 7),
      dayOfMonth: parseIsoDate(day.date).getDate(),
      label: `${formatDayMonth(day.date)}, ${status}`,
    };
  });
});

// Column headers follow the first day shown, so the grid does not need to start on a Monday.
const weekdays = computed(() =>
  (props.streak?.days ?? [])
    .slice(0, 7)
    .map((day) => WEEKDAY_LETTERS[parseIsoDate(day.date).getDay()]),
);

const range = computed(() => {
  const list = props.streak?.days ?? [];
  const first = list[0];
  const last = list[list.length - 1];
  return first && last ? `${formatDayMonth(first.date)} to ${formatDayMonth(last.date)}` : '';
});

const best = computed(() => {
  const s = props.streak;
  if (!s || s.current === 0) return null;
  if (s.current >= s.longest)
    return props.reader ? `${props.reader.name}'s best yet` : 'Your best yet';
  return `Best ${plural(s.longest, 'day')}`;
});

const headline = computed(() => {
  const name = props.reader?.name;
  if (state.value === 'lost') return name ? 'No streak right now' : 'Start a new streak today';
  return name ? `${name} hasn't started a streak yet` : 'Your first streak starts today';
});

const note = computed(() => {
  const s = props.streak;
  if (!s) return '';
  const name = props.reader?.name;
  switch (state.value) {
    case 'today':
      return name
        ? `${name} read today.`
        : `Today counts. Read tomorrow to make it ${plural(s.current + 1, 'day')}.`;
    case 'pending':
      return name
        ? 'Last read yesterday.'
        : `Read for 5 minutes today to make it ${plural(s.current + 1, 'day')}.`;
    case 'lost':
      return name
        ? `${name}'s best run was ${plural(s.longest, 'day')}.`
        : `Your best run was ${plural(s.longest, 'day')}. Five minutes of reading starts the next one.`;
    default:
      return name
        ? 'Each day with 5 minutes of reading lights up here.'
        : 'Read for 5 minutes and today lights up. Come back each day to build a streak.';
  }
});

// One step back to reading (own profile), or to reading together (a friend's profile).
const action = computed(() => {
  if (!props.reader) {
    return state.value === 'today' ? null : { to: '/home', label: 'Start a session' };
  }
  return state.value === 'new' && props.reader.isFriend
    ? { to: '/groups/new', label: 'Start a challenge together' }
    : null;
});
</script>

<template>
  <section class="streak" aria-labelledby="streak-title">
    <div class="heading">
      <h2 id="streak-title" class="section-title">Streak</h2>
      <span v-if="range" class="muted range">{{ range }}</span>
    </div>

    <p v-if="!streak" class="muted unavailable">
      The streak could not be loaded. Refresh the page to try again.
    </p>

    <div v-else class="body">
      <div class="summary">
        <template v-if="streak.current > 0">
          <p class="count">
            <span class="number">{{ streak.current }}</span
            >{{ ' ' }}<span class="unit">{{ streak.current === 1 ? 'day' : 'days' }} in a row</span>
          </p>
          <p class="best">{{ best }}</p>
        </template>
        <p v-else class="headline">{{ headline }}</p>

        <p :class="['note', { done: state === 'today' }]">
          <svg
            v-if="state === 'today'"
            class="check"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
          <span>{{ note }}</span>
        </p>
        <RouterLink v-if="action" :to="action.to" class="text-link action">
          {{ action.label }}
        </RouterLink>
      </div>

      <div v-if="days.length > 0" class="calendar">
        <div class="weekdays" aria-hidden="true">
          <span v-for="(letter, i) in weekdays" :key="i">{{ letter }}</span>
        </div>
        <ol class="days" :aria-label="`Reading days, last ${days.length} days`">
          <li v-for="day in days" :key="day.date" :style="{ '--row': day.row }">
            <span
              v-if="day.read"
              :class="[
                'band',
                { run: day.run, 'join-prev': day.joinPrev, 'join-next': day.joinNext },
              ]"
              aria-hidden="true"
            />
            <span
              :class="[
                'day',
                {
                  read: day.read,
                  run: day.run,
                  today: day.isToday,
                  open: day.isToday && !day.read,
                },
              ]"
            >
              <span aria-hidden="true">{{ day.dayOfMonth }}</span>
              <span class="sr-only">{{ day.label }}</span>
            </span>
          </li>
        </ol>
      </div>
    </div>
  </section>
</template>

<style scoped>
.streak {
  container-type: inline-size;
  padding: var(--space-8) 0 34px;
}

.heading {
  display: flex;
  gap: var(--space-3);
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 14px;
}

.range {
  font-size: var(--font-size-xs);
}

.unavailable {
  margin: 0;
  font-size: var(--font-size-sm);
}

.body {
  display: grid;
  gap: var(--space-6);
}

/* A wide page (a friend's profile) puts the words beside the calendar, as one block. */
@container (min-width: 600px) {
  .heading,
  .body {
    max-width: 46rem;
  }

  .body {
    grid-template-columns: minmax(0, 1fr) minmax(300px, 360px);
    column-gap: var(--space-12);
    align-items: start;
  }
}

.summary {
  display: grid;
  justify-items: start;
  gap: var(--space-2);
  min-width: 0;
}

.summary p {
  margin: 0;
}

.count {
  display: flex;
  gap: var(--space-2);
  align-items: baseline;
}

/* Same number style as Reading time, so the two read as one set of stats. */
.number {
  font-size: var(--font-size-3xl);
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.unit {
  color: var(--color-text-muted);
  font-size: var(--font-size-md);
}

.best {
  color: var(--color-copper);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.headline {
  max-width: 24ch;
  font-size: var(--font-size-lg);
  font-weight: 600;
  line-height: var(--line-height-heading);
  letter-spacing: -0.01em;
  text-wrap: balance;
}

.note {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  max-width: 44ch;
  margin-top: var(--space-1) !important;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-body);
  text-wrap: pretty;
}

.note.done {
  color: var(--color-text);
}

.check {
  flex: none;
  margin-top: 2px;
  color: var(--color-primary);
}

.action {
  margin-top: 2px;
}

.weekdays,
.days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}

.weekdays {
  margin-bottom: var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
  text-align: center;
}

/* No column gap: a run of reading days joins into one ribbon across the week. */
.days {
  row-gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.days li {
  position: relative;
  display: flex;
  justify-content: center;
}

.band {
  position: absolute;
  inset: 0 calc(50% - 17px);
  border-radius: 17px;
  background: var(--color-streak-read);
}

.band.join-prev {
  left: 0;
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
}

.band.join-next {
  right: 0;
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}

.band.run {
  background: var(--color-streak-run);
  animation: ribbon 0.7s cubic-bezier(0.16, 1, 0.3, 1) backwards;
  animation-delay: calc(var(--row) * 70ms);
}

@keyframes ribbon {
  from {
    clip-path: inset(0 100% 0 0);
  }
}

.day {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
  font-variant-numeric: tabular-nums;
}

.day.read {
  color: var(--color-primary);
  font-weight: 600;
}

.day.today {
  box-shadow: inset 0 0 0 1.5px var(--color-primary);
  color: var(--color-primary);
  font-weight: 600;
}

.day.today.read {
  background: var(--color-primary);
  box-shadow: none;
  color: var(--color-on-primary-strong);
}

/* Today still open: a dashed ring asks for today's reading. */
.day.open {
  box-shadow: none;
  outline: 1.5px dashed var(--color-primary);
  outline-offset: -1.5px;
}

@media (prefers-reduced-motion: reduce) {
  .band.run {
    animation: none;
  }
}
</style>
