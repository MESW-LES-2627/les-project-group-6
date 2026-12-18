<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';

import BookCover from '@/components/profile/BookCover.vue';
import { ApiError, getRecap, getRecaps, type ApiRecap } from '@/services/api';
import {
  adjacentPeriods,
  arrivalDay,
  formatReadingTime,
  isUpcomingPeriod,
  isYearPeriod,
  monthCalendar,
  monthsOfYear,
  parsePeriod,
  periodLabel,
  periodName,
  recapBook,
  recapSlides,
  yearGrid,
  type SlideKind,
} from '@/utils/recap';

// F-RET-01: one month or one year told as a story of bookplates, one fact per plate. The
// reader steps through with the arrows, the keys or a tap on either side; nothing advances
// on its own. A year swaps the month's calendar for all of its days and shows every cover.
const props = defineProps<{ period: string }>();
const router = useRouter();

type LoadState = 'loading' | 'ready' | 'not-ready' | 'missing' | 'error';

const recap = ref<ApiRecap | null>(null);
const available = ref(new Set<string>());
const state = ref<LoadState>('loading');
const index = ref(0);
const direction = ref<'forward' | 'backward'>('forward');

const TONES: Record<SlideKind, string> = {
  intro: 'burgundy',
  time: 'brown',
  books: 'cream',
  pages: 'copper',
  days: 'gold',
  favourite: 'burgundy',
  wins: 'brown',
  summary: 'cream',
  'fresh-start': 'cream',
};

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const slides = computed(() => (recap.value ? recapSlides(recap.value) : []));
const slide = computed<SlideKind>(() => slides.value[index.value] ?? 'intro');
const tone = computed(() => (state.value === 'ready' ? TONES[slide.value] : 'burgundy'));
const isLast = computed(() => index.value === slides.value.length - 1);

const isYear = computed(() => isYearPeriod(props.period));
/** "November" or "2026": how the story names its period. */
const name = computed(() => periodName(props.period));
const unit = computed(() => (isYear.value ? 'year' : 'month'));
const year = computed(() => parsePeriod(props.period).year);
const label = computed(() => periodLabel(props.period));

const books = computed(() => recap.value?.booksFinished.map(recapBook) ?? []);
const fanned = computed(() => books.value.slice(-3));
/** A month shows its books with titles; a year shows a wall of covers. */
const shown = computed(() => books.value.slice(0, isYear.value ? 18 : 5));
const favourite = computed(() =>
  recap.value?.topRatedBook ? recapBook(recap.value.topRatedBook) : null,
);
const rated = computed(() => recap.value?.booksFinished.filter((b) => b.rating !== null) ?? []);
const weeks = computed(() =>
  recap.value && !isYear.value ? monthCalendar(recap.value.period, recap.value.readingDates) : [],
);
const months = computed(() =>
  recap.value && isYear.value ? monthsOfYear(year.value, recap.value.readingDates) : [],
);
const busiestMonth = computed(() => months.value.find((m) => m.days > 0 && m.share === 1));
/** The year's days: one strip of weeks on a wide screen, twelve small months on a phone. */
const grid = computed(() =>
  recap.value && isYear.value ? yearGrid(year.value, recap.value.readingDates) : null,
);
const miniMonths = computed(() =>
  months.value.map((m) => ({
    ...m,
    short: m.name.slice(0, 3),
    cells: monthCalendar(m.period, recap.value?.readingDates ?? []).flat(),
  })),
);
/** How the challenges won compare with those the reader took part in. */
const joinedNote = computed(() => {
  if (!recap.value || recap.value.challengesJoined === 0) return '';
  const { challengesJoined: joined, challengesWon: won } = recap.value;
  if (joined > won) return `Out of the ${joined} you took part in.`;
  return joined === 1
    ? 'The only one you took part in.'
    : `Every one of the ${joined} you took part in.`;
});
const pagesPerDay = computed(() =>
  recap.value && recap.value.readingDays > 0
    ? Math.round(recap.value.pagesRead / recap.value.readingDays)
    : 0,
);
const neighbours = computed(() => {
  const { previous, next } = adjacentPeriods(props.period);
  return {
    previous: available.value.has(previous) ? previous : null,
    next: available.value.has(next) ? next : null,
  };
});
/** The day the recap arrives: the 1st of the next month, or 1 January for a year. */
const arrival = computed(() => arrivalDay(props.period));

const count = (n: number) => n.toLocaleString('en-GB');
const plural = (n: number, word: string) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;

async function load() {
  state.value = 'loading';
  index.value = 0;
  direction.value = 'forward';
  try {
    const [found, list] = await Promise.all([
      getRecap(props.period),
      getRecaps().catch(() => ({ monthly: [], yearly: [] })),
    ]);
    recap.value = found;
    available.value = new Set([...list.monthly, ...list.yearly].map((m) => m.period));
    state.value = 'ready';
  } catch (error) {
    const missing = error instanceof ApiError && (error.status === 404 || error.status === 400);
    // Only a month that is not over yet is "on its way"; any other missing recap says so.
    if (!missing) state.value = 'error';
    else state.value = isUpcomingPeriod(props.period) ? 'not-ready' : 'missing';
  }
}

function go(to: number) {
  if (to < 0 || to >= slides.value.length || to === index.value) return;
  direction.value = to > index.value ? 'forward' : 'backward';
  index.value = to;
}

const next = () => go(index.value + 1);
const previous = () => go(index.value - 1);

function onKey(event: KeyboardEvent) {
  if (state.value !== 'ready' || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'ArrowRight') next();
  else if (event.key === 'ArrowLeft') previous();
  else if (event.key === 'Escape') void router.push({ name: 'recaps' });
  else return;
  event.preventDefault();
}

/** Like a story: a tap on the left third goes back, anywhere else goes on. */
function onStageClick(event: MouseEvent) {
  if ((event.target as HTMLElement).closest('a, button')) return;
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  if (event.clientX - box.left < box.width / 3) previous();
  else next();
}

watch(() => props.period, load);
onMounted(() => {
  void load();
  window.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <main :class="['recap', `tone-${tone}`]">
    <div
      v-if="state === 'ready' && recap"
      class="story"
      role="region"
      aria-roledescription="carousel"
      :aria-label="`${label} recap`"
    >
      <h1 class="sr-only">{{ label }} recap</h1>
      <div class="stage" @click="onStageClick">
        <Transition :name="`wipe-${direction}`">
          <section
            :key="slide"
            :class="['plate', `plate-${TONES[slide]}`, `slide-${slide}`]"
            role="group"
            aria-roledescription="slide"
            :aria-label="`${index + 1} of ${slides.length}`"
          >
            <div class="frame">
              <!-- Intro: the month or year, and the last covers finished in it -->
              <div v-if="slide === 'intro' && isYear" class="content year-intro">
                <p class="year-display">{{ name }}</p>
                <p class="lead">Your year in books.</p>
              </div>

              <div v-else-if="slide === 'intro'" class="content split">
                <div class="words">
                  <p class="display">{{ name }}</p>
                  <p class="lead">{{ year }}, your month in books.</p>
                </div>
                <div v-if="fanned.length" class="fan" aria-hidden="true">
                  <div v-for="book in fanned" :key="book.id" class="fan-cover">
                    <BookCover :book="book" />
                  </div>
                </div>
              </div>

              <div v-else-if="slide === 'time'" class="content">
                <p class="lead">You read for</p>
                <p class="display">{{ formatReadingTime(recap.countedMinutes) }}</p>
                <p class="note">
                  <template v-if="recap.readingDays > 0">
                    Across {{ plural(recap.readingDays, 'reading day') }}. Your longest sitting was
                    {{ formatReadingTime(recap.longestSessionMinutes) }}.
                  </template>
                  Every minute timed by your reading sessions.
                </p>
              </div>

              <div v-else-if="slide === 'books'" class="content">
                <p class="lead">You finished</p>
                <p class="display">{{ plural(recap.booksFinished.length, 'book') }}</p>
                <ul v-if="isYear" class="wall">
                  <li v-for="book in shown" :key="book.id">
                    <BookCover :book="book" />
                    <span class="sr-only">{{ book.title }}</span>
                  </li>
                </ul>
                <ul v-else class="shelf">
                  <li v-for="book in shown" :key="book.id">
                    <div class="shelf-cover"><BookCover :book="book" /></div>
                    <span class="book-title">{{ book.title }}</span>
                    <span class="book-author">{{ book.author }}</span>
                  </li>
                </ul>
                <p v-if="books.length > shown.length" class="note">
                  And {{ plural(books.length - shown.length, 'more book') }}.
                </p>
              </div>

              <div v-else-if="slide === 'pages'" class="content">
                <p class="lead">You turned</p>
                <p class="display">{{ plural(recap.pagesRead, 'page') }}</p>
                <p v-if="pagesPerDay > 0" class="note">
                  About {{ count(pagesPerDay) }} on each reading day.
                </p>
              </div>

              <div v-else-if="slide === 'days' && isYear && grid" class="content year-days">
                <div class="words">
                  <p class="lead">You read on</p>
                  <p class="display">{{ plural(recap.readingDays, 'day') }}</p>
                  <p class="note wide">
                    <template v-if="recap.longestStreak > 1">
                      Your longest streak was {{ recap.longestStreak }} days in a row.
                    </template>
                    <template v-else>One day at a time.</template>
                    <template v-if="busiestMonth">
                      {{ busiestMonth.name }} was your busiest month.
                    </template>
                  </p>
                </div>
                <figure class="year-grid">
                  <div class="strip" aria-hidden="true" :style="{ '--weeks': grid.weeks.length }">
                    <ol class="strip-months">
                      <li
                        v-for="label in grid.labels"
                        :key="label.name"
                        :style="{ gridColumnStart: label.week + 1 }"
                      >
                        {{ label.short }}
                      </li>
                    </ol>
                    <div class="strip-days">
                      <template v-for="(week, w) in grid.weeks" :key="w">
                        <span
                          v-for="(day, d) in week"
                          :key="d"
                          :class="['sq', day ? { read: day.read, run: day.inLongestRun } : 'blank']"
                          :style="{ '--w': w }"
                        ></span>
                      </template>
                    </div>
                  </div>
                  <ol class="mini-months" aria-hidden="true">
                    <li v-for="(m, i) in miniMonths" :key="m.period">
                      <span class="mini-name">{{ m.short }}</span>
                      <span class="mini-days">
                        <span
                          v-for="(day, d) in m.cells"
                          :key="d"
                          :class="['sq', day ? { read: day.read, run: day.inLongestRun } : 'blank']"
                          :style="{ '--w': i * 4 + Math.floor(d / 7) }"
                        ></span>
                      </span>
                    </li>
                  </ol>
                  <ul class="sr-only">
                    <li v-for="m in months" :key="m.period">
                      {{ m.name }}: {{ plural(m.days, 'reading day') }}
                    </li>
                  </ul>
                  <figcaption class="legend">
                    <span class="swatch read" aria-hidden="true"></span> Read
                    <template v-if="recap.longestStreak > 1">
                      <span class="swatch" aria-hidden="true"></span> Longest streak
                    </template>
                  </figcaption>
                </figure>
              </div>

              <div v-else-if="slide === 'days'" class="content split">
                <div class="words">
                  <p class="lead">You read on</p>
                  <p class="display">{{ plural(recap.readingDays, 'day') }}</p>
                  <p class="note">
                    <template v-if="recap.longestStreak > 1">
                      Your longest streak was {{ recap.longestStreak }} days in a row.
                    </template>
                    <template v-else>One day at a time.</template>
                  </p>
                </div>
                <figure class="calendar">
                  <table>
                    <caption class="sr-only">
                      Reading days in
                      {{
                        label
                      }}
                    </caption>
                    <thead>
                      <tr>
                        <th v-for="(letter, i) in WEEKDAYS" :key="i" scope="col">
                          <span aria-hidden="true">{{ letter }}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(week, w) in weeks" :key="w">
                        <td v-for="(day, d) in week" :key="d">
                          <span
                            v-if="day"
                            :class="['day', { read: day.read, run: day.inLongestRun }]"
                            :style="{ '--i': day.day }"
                          >
                            {{ day.day }}
                            <span v-if="day.read" class="sr-only">read</span>
                          </span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <figcaption v-if="recap.longestStreak > 1" class="legend">
                    <span class="swatch" aria-hidden="true"></span> Longest streak
                  </figcaption>
                </figure>
              </div>

              <div v-else-if="slide === 'favourite' && favourite" class="content split">
                <div class="words">
                  <p class="lead">{{ isYear ? 'Your book of the year' : 'Your favourite' }}</p>
                  <p class="title-display">{{ favourite.title }}</p>
                  <p v-if="favourite.author" class="note">{{ favourite.author }}</p>
                  <p
                    class="stars"
                    role="img"
                    :aria-label="`Rated ${recap.topRatedBook?.rating} out of 5`"
                  >
                    <svg
                      v-for="n in 5"
                      :key="n"
                      width="26"
                      height="26"
                      viewBox="0 0 24 24"
                      :fill="n <= (recap.topRatedBook?.rating ?? 0) ? 'currentColor' : 'none'"
                      stroke="currentColor"
                      stroke-width="1.6"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path
                        d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"
                      />
                    </svg>
                  </p>
                  <p v-if="rated.length > 1 && recap.averageRating !== null" class="note">
                    You rated {{ rated.length }} books this {{ unit }}, {{ recap.averageRating }} on
                    average.
                  </p>
                </div>
                <div class="feature-cover" aria-hidden="true">
                  <BookCover :book="favourite" />
                </div>
              </div>

              <div v-else-if="slide === 'wins'" class="content">
                <template v-if="recap.challengesWon > 0">
                  <p class="lead">You won</p>
                  <p class="display">{{ plural(recap.challengesWon, 'challenge') }}</p>
                  <p v-if="joinedNote" class="note">{{ joinedNote }}</p>
                </template>
                <template v-else-if="recap.challengesJoined > 0">
                  <p class="lead">You took part in</p>
                  <p class="display">{{ plural(recap.challengesJoined, 'challenge') }}</p>
                  <p class="note">No win this time, but every page you read counted.</p>
                </template>
                <template v-else>
                  <p class="lead">You earned</p>
                  <p class="display">{{ plural(recap.badges.length, 'badge') }}</p>
                </template>
                <ul v-if="recap.badges.length" class="badges">
                  <li v-for="badge in recap.badges" :key="badge.id">{{ badge.name }}</li>
                </ul>
              </div>

              <div v-else-if="slide === 'summary'" class="content summary">
                <h2 class="summary-title">{{ label }}</h2>
                <dl class="facts">
                  <div>
                    <dt>Books finished</dt>
                    <dd>{{ recap.booksFinished.length }}</dd>
                  </div>
                  <div>
                    <dt>Time read</dt>
                    <dd>{{ formatReadingTime(recap.countedMinutes) }}</dd>
                  </div>
                  <div>
                    <dt>Pages</dt>
                    <dd>{{ count(recap.pagesRead) }}</dd>
                  </div>
                  <div>
                    <dt>Reading days</dt>
                    <dd>{{ recap.readingDays }}</dd>
                  </div>
                  <div>
                    <dt>Longest streak</dt>
                    <dd>{{ plural(recap.longestStreak, 'day') }}</dd>
                  </div>
                  <div v-if="recap.averageRating !== null">
                    <dt>Average rating</dt>
                    <dd>{{ recap.averageRating }}</dd>
                  </div>
                  <div v-if="recap.challengesJoined > 0 || recap.challengesWon > 0">
                    <dt>Challenges won</dt>
                    <dd>
                      {{
                        recap.challengesJoined > 0
                          ? `${recap.challengesWon} of ${recap.challengesJoined}`
                          : recap.challengesWon
                      }}
                    </dd>
                  </div>
                </dl>
                <ul v-if="books.length" class="mini-covers" aria-label="Books finished">
                  <li v-for="book in books.slice(0, 8)" :key="book.id">
                    <BookCover :book="book" />
                    <span class="sr-only">{{ book.title }}</span>
                  </li>
                </ul>
                <nav class="months-nav" aria-label="Other recaps">
                  <RouterLink
                    v-if="neighbours.previous"
                    class="month-link"
                    :to="{ name: 'recap', params: { period: neighbours.previous } }"
                  >
                    ← {{ periodName(neighbours.previous) }}
                  </RouterLink>
                  <RouterLink class="month-link all" :to="{ name: 'recaps' }"
                    >All recaps</RouterLink
                  >
                  <RouterLink
                    v-if="neighbours.next"
                    class="month-link"
                    :to="{ name: 'recap', params: { period: neighbours.next } }"
                  >
                    {{ periodName(neighbours.next) }} →
                  </RouterLink>
                </nav>
              </div>

              <div v-else-if="slide === 'fresh-start'" class="content">
                <h2 class="display">A fresh start</h2>
                <p class="note wide">
                  Nothing was read in {{ name }}, and that is fine. Every streak starts with a
                  single page.
                </p>
                <div class="actions">
                  <RouterLink class="solid-link" :to="{ name: 'library' }">
                    Open your library
                  </RouterLink>
                  <RouterLink class="month-link" :to="{ name: 'recaps' }">All recaps</RouterLink>
                </div>
                <nav class="months-nav" aria-label="Other recaps">
                  <RouterLink
                    v-if="neighbours.previous"
                    class="month-link"
                    :to="{ name: 'recap', params: { period: neighbours.previous } }"
                  >
                    ← {{ periodName(neighbours.previous) }}
                  </RouterLink>
                  <RouterLink
                    v-if="neighbours.next"
                    class="month-link"
                    :to="{ name: 'recap', params: { period: neighbours.next } }"
                  >
                    {{ periodName(neighbours.next) }} →
                  </RouterLink>
                </nav>
              </div>
            </div>
          </section>
        </Transition>
      </div>

      <div class="bar">
        <ol v-if="slides.length > 1" class="progress">
          <li v-for="(kind, i) in slides" :key="kind">
            <button
              type="button"
              :class="['segment', { done: i < index, current: i === index }]"
              :aria-label="`Go to part ${i + 1} of ${slides.length}`"
              :aria-current="i === index ? 'step' : undefined"
              @click="go(i)"
            ></button>
          </li>
        </ol>
        <RouterLink class="close" :to="{ name: 'recaps' }" aria-label="Close recap">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </RouterLink>
      </div>

      <div v-if="slides.length > 1" class="steps">
        <button
          type="button"
          class="step back"
          :disabled="index === 0"
          aria-label="Previous"
          @click="previous"
        >
          <svg
            width="20"
            height="20"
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
        </button>
        <button v-if="!isLast" type="button" class="step forward" @click="next">
          {{ index === 0 ? 'Start' : 'Next' }}
          <svg
            width="20"
            height="20"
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
        </button>
      </div>
      <p class="sr-only" aria-live="polite">Part {{ index + 1 }} of {{ slides.length }}</p>
    </div>

    <div v-else class="story">
      <section :class="['plate', state === 'loading' ? 'plate-burgundy' : 'plate-cream']">
        <div class="frame">
          <div v-if="state === 'loading'" class="content" aria-live="polite">
            <p class="lead">Opening your {{ label }} recap…</p>
          </div>
          <div v-else-if="state === 'not-ready'" class="content">
            <h1 class="display small">Not ready yet</h1>
            <p class="note wide">
              The {{ label }} recap arrives on {{ arrival }}, once the {{ unit }} is over.
            </p>
            <div class="actions">
              <RouterLink class="solid-link" :to="{ name: 'recaps' }">All recaps</RouterLink>
            </div>
          </div>
          <div v-else-if="state === 'missing'" class="content">
            <h1 class="display small">No recap here</h1>
            <p class="note wide">
              There is no recap for this {{ unit }}. The grid shows every one there is.
            </p>
            <div class="actions">
              <RouterLink class="solid-link" :to="{ name: 'recaps' }">All recaps</RouterLink>
            </div>
          </div>
          <div v-else class="content">
            <h1 class="display small">Something went wrong</h1>
            <p class="note wide" role="alert">
              We could not load this recap. Check your connection.
            </p>
            <div class="actions">
              <button type="button" class="solid-link" @click="load">Try again</button>
              <RouterLink class="month-link" :to="{ name: 'recaps' }">All recaps</RouterLink>
            </div>
          </div>
        </div>
      </section>
      <div class="bar">
        <RouterLink class="close" :to="{ name: 'recaps' }" aria-label="Close recap">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </RouterLink>
      </div>
    </div>
  </main>
</template>

<style scoped>
/* The page owns the whole viewport: no app header, the plate is the page. */
.recap {
  --plate-inset: 14px;
  --frame-pad: clamp(1.25rem, 4vw, 3.5rem);

  min-height: 100dvh;
  padding: 0;
  background: var(--tone-bg);
  color: var(--tone-ink);
  transition: background-color 0.45s var(--ease-out);
}

.recap ::selection {
  background: var(--tone-ink);
  color: var(--tone-bg);
}

.tone-burgundy,
.plate-burgundy {
  --tone-bg: var(--color-burgundy);
  --tone-ink: var(--color-cream);
  --tone-mark: var(--color-gold);
}

.tone-brown,
.plate-brown {
  --tone-bg: var(--color-dark-brown);
  --tone-ink: var(--color-cream);
  --tone-mark: var(--color-gold);
}

.tone-copper,
.plate-copper {
  --tone-bg: var(--color-copper);
  --tone-ink: var(--color-cream);
  --tone-mark: var(--color-cream);
}

.tone-gold,
.plate-gold {
  --tone-bg: var(--color-gold);
  --tone-ink: var(--color-dark-brown);
  --tone-mark: var(--color-burgundy);
}

.tone-cream,
.plate-cream {
  --tone-bg: var(--color-cream);
  --tone-ink: var(--color-dark-brown);
  --tone-mark: var(--color-burgundy);
}

.recap :focus-visible {
  outline: 2px solid var(--tone-ink);
  outline-offset: 3px;
}

.story {
  position: relative;
  min-height: 100dvh;
  overflow: hidden;
}

.stage {
  position: absolute;
  inset: 0;
}

.plate {
  position: absolute;
  inset: 0;
  padding: var(--plate-inset);
  background: var(--tone-bg);
  color: var(--tone-ink);
}

/* The bookplate's inner frame, as on the profile and every page band */
.frame {
  position: relative;
  height: 100%;
  border: 1px solid color-mix(in srgb, var(--tone-ink) 28%, transparent);
}

.content {
  position: absolute;
  right: var(--frame-pad);
  bottom: calc(var(--frame-pad) + 4.5rem);
  left: var(--frame-pad);
}

.split {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: var(--space-10);
  align-items: end;
}

.display {
  margin: 0;
  font-family: var(--font-body);
  font-size: clamp(3.25rem, min(10vw, 17dvh), 8rem);
  font-weight: 700;
  line-height: 0.95;
  letter-spacing: -0.035em;
  font-variant-numeric: tabular-nums;
  text-wrap: balance;
}

.display.small {
  font-size: clamp(2.5rem, min(7vw, 12dvh), 5.5rem);
}

.lead {
  margin: 0 0 var(--space-3);
  font-size: clamp(1.25rem, 2.6vw, 1.75rem);
  font-weight: 500;
  line-height: 1.25;
}

.words .lead:last-child,
.display + .lead {
  margin: var(--space-4) 0 0;
}

.note {
  max-width: 34rem;
  margin: var(--space-6) 0 0;
  font-size: clamp(1rem, 1.6vw, 1.25rem);
  line-height: 1.45;
  text-wrap: pretty;
}

.note.wide {
  max-width: 40rem;
}

/* Intro: the month's last covers, fanned like books on a table */
.fan {
  display: flex;
  justify-content: flex-end;
  padding-bottom: var(--space-2);
}

.fan-cover {
  width: clamp(84px, 13vw, 168px);
  outline: 1px solid color-mix(in srgb, var(--tone-ink) 30%, transparent);
  transform: rotate(var(--tilt, 0deg));
}

.fan-cover:nth-child(1) {
  --tilt: -7deg;
}

.fan-cover:nth-child(2) {
  --tilt: 2deg;
  margin-left: -28px;
  translate: 0 -10px;
}

.fan-cover:nth-child(3) {
  --tilt: 8deg;
  margin-left: -28px;
}

/* A year opens on the year itself, as large as the plate allows */
.year-display {
  margin: 0;
  font-family: var(--font-body);
  font-size: clamp(6rem, min(34vw, 50dvh), 26rem);
  font-weight: 700;
  line-height: 0.8;
  letter-spacing: -0.06em;
  font-variant-numeric: tabular-nums;
  margin-left: -0.04em;
}

.year-intro .lead {
  margin: var(--space-6) 0 0;
}

/* Books: the month's shelf, titles set in Lora */
.shelf {
  display: flex;
  gap: clamp(12px, 2vw, 24px);
  margin: var(--space-8) 0 0;
  padding: 0;
  list-style: none;
}

.shelf li {
  width: clamp(72px, 10vw, 128px);
  min-width: 0;
}

.book-title {
  display: block;
  margin-top: 10px;
  font-family: var(--font-heading);
  font-size: var(--font-size-sm);
  font-weight: 600;
  line-height: 1.25;
}

.book-author {
  display: block;
  margin-top: 2px;
  font-size: var(--font-size-xs);
}

/* Books in a year: a wall of covers */
.wall {
  display: grid;
  grid-template-columns: repeat(9, minmax(0, 64px));
  gap: 10px;
  margin: var(--space-8) 0 0;
  padding: 0;
  list-style: none;
}

/* Days in a year: every day as a square, a column per week (Sunday on top), read days in
   ink and the longest run in the plate's mark colour, like the month's calendar */
.year-days {
  display: grid;
  gap: clamp(var(--space-6), 4dvh, var(--space-10));
}

.year-days .display {
  font-size: clamp(3rem, min(8vw, 13dvh), 6.5rem);
}

.year-grid {
  margin: 0;
}

.strip {
  width: min(100%, 96rem);
}

.strip-months,
.strip-days {
  display: grid;
  grid-template-columns: repeat(var(--weeks), minmax(0, 1fr));
  column-gap: 3px;
}

.strip-months {
  margin: 0 0 6px;
  padding: 0;
  list-style: none;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.strip-months li {
  grid-column-end: span 4;
  white-space: nowrap;
}

.strip-days {
  grid-template-rows: repeat(7, auto);
  grid-auto-flow: column;
  row-gap: 3px;
}

.sq {
  aspect-ratio: 1;
  border-radius: 2px;
  background: color-mix(in srgb, var(--tone-ink) 14%, transparent);
}

.sq.blank {
  visibility: hidden;
}

.sq.read {
  background: var(--tone-ink);
  animation: fill-square 0.4s var(--ease-out) both;
  animation-delay: calc(var(--w) * 12ms + 0.15s);
}

.sq.run {
  background: var(--tone-mark);
}

@keyframes fill-square {
  from {
    opacity: 0;
    scale: 0.4;
  }
}

/* On a phone the strip would be too fine to read: the same days as twelve small months */
.mini-months {
  display: none;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3) var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}

.mini-name {
  display: block;
  margin-bottom: 4px;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.mini-days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 2px;
}

.year-grid .legend {
  padding-left: 0;
}

/* Days: the month's calendar, the longest run in the plate's mark colour */
.calendar {
  margin: 0;
  justify-self: end;
}

.calendar table {
  border-spacing: 6px;
}

.calendar th {
  padding-bottom: 4px;
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.calendar td {
  padding: 0;
}

.day {
  display: grid;
  place-items: center;
  width: clamp(30px, 4vw, 48px);
  aspect-ratio: 1;
  border: 1px solid color-mix(in srgb, var(--tone-ink) 35%, transparent);
  border-radius: var(--radius-control);
  font-size: var(--font-size-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.day.read {
  border-color: var(--tone-ink);
  background: var(--tone-ink);
  color: var(--tone-bg);
  animation: fill-day 0.42s var(--ease-out) both;
  animation-delay: calc(var(--i) * 22ms + 0.15s);
}

.day.run {
  border-color: var(--tone-mark);
  background: var(--tone-mark);
  color: var(--color-cream);
}

@keyframes fill-day {
  from {
    background: transparent;
    color: var(--tone-ink);
    scale: 0.7;
  }
}

.legend {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  margin-top: var(--space-3);
  padding-left: 6px;
  font-size: var(--font-size-sm);
  font-weight: 500;
}

.swatch {
  width: 14px;
  height: 14px;
  border-radius: 3px;
  background: var(--tone-mark);
}

.swatch.read {
  background: var(--tone-ink);
}

.legend .swatch:not(:first-child) {
  margin-left: var(--space-3);
}

/* Favourite: the title in Lora at display size, the cover beside it */
.title-display {
  margin: 0;
  font-family: var(--font-heading);
  font-size: clamp(2.25rem, 6vw, 4rem);
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.stars {
  display: flex;
  gap: 4px;
  margin: var(--space-6) 0 0;
  color: var(--tone-mark);
}

.feature-cover {
  justify-self: end;
  width: clamp(130px, 22vw, 260px);
  transform: rotate(3deg);
}

.badges {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: var(--space-6) 0 0;
  padding: 0;
  list-style: none;
}

.badges li {
  padding: 6px 14px;
  border: 1px solid currentColor;
  border-radius: 999px;
  font-size: var(--font-size-sm);
  font-weight: 600;
}

/* Summary: the whole month on one plate */
.summary-title {
  margin: 0;
  font-family: var(--font-body);
  font-size: clamp(2.25rem, 6vw, 4rem);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.03em;
}

.facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, max-content));
  gap: var(--space-6) var(--space-10);
  margin: var(--space-8) 0 0;
}

.facts div {
  display: flex;
  flex-direction: column-reverse;
}

.facts dt {
  margin-top: 4px;
  font-size: var(--font-size-sm);
  font-weight: 500;
}

.facts dd {
  margin: 0;
  font-size: clamp(1.75rem, 3.4vw, 2.5rem);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.mini-covers {
  display: flex;
  gap: 10px;
  margin: var(--space-8) 0 0;
  padding: 0;
  list-style: none;
}

.mini-covers li {
  width: 44px;
}

.months-nav,
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-6);
  align-items: center;
  margin-top: var(--space-8);
}

.month-link {
  display: inline-flex;
  align-items: center;
  min-height: var(--control-height);
  color: inherit;
  font-size: var(--font-size-base);
  font-weight: 600;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 4px;
}

.month-link:hover {
  text-decoration-thickness: 2px;
}

.solid-link {
  display: inline-flex;
  align-items: center;
  height: var(--control-height);
  padding: 0 1.25rem;
  border: 0;
  border-radius: var(--radius-control);
  background: var(--tone-ink);
  color: var(--tone-bg);
  font: inherit;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}

.solid-link:hover {
  background: color-mix(in srgb, var(--tone-ink) 88%, var(--tone-bg));
}

/* The story's chrome: progress segments and the close cross on top, steps at the bottom */
.bar {
  position: absolute;
  top: calc(var(--plate-inset) + 18px);
  right: calc(var(--plate-inset) + var(--frame-pad));
  left: calc(var(--plate-inset) + var(--frame-pad));
  z-index: 2;
  display: flex;
  gap: var(--space-6);
  align-items: center;
  justify-content: flex-end;
  color: var(--tone-ink);
}

.progress {
  display: flex;
  flex: 1;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.progress li {
  flex: 1;
}

.segment {
  display: block;
  width: 100%;
  height: 24px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.segment::before {
  content: '';
  display: block;
  height: 4px;
  border-radius: 2px;
  background: color-mix(in srgb, currentColor 30%, transparent);
  background-image: linear-gradient(currentColor, currentColor);
  background-repeat: no-repeat;
  background-size: 0% 100%;
  transition: background-size 0.45s var(--ease-out);
}

.segment.done::before,
.segment.current::before {
  background-size: 100% 100%;
}

.close {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--control-height);
  height: var(--control-height);
  margin-right: -10px;
  border-radius: 50%;
  color: inherit;
}

.close:hover {
  background: color-mix(in srgb, currentColor 14%, transparent);
}

.steps {
  position: absolute;
  right: calc(var(--plate-inset) + var(--frame-pad));
  bottom: calc(var(--plate-inset) + var(--frame-pad) - 0.5rem);
  z-index: 2;
  display: flex;
  gap: var(--space-3);
  align-items: center;
  color: var(--tone-ink);
}

.step {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  justify-content: center;
  min-width: var(--control-height);
  height: var(--control-height);
  padding: 0 var(--space-3);
  border: 1px solid color-mix(in srgb, currentColor 45%, transparent);
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  transition: background-color var(--duration-fast);
}

.step.forward {
  padding: 0 1.1rem 0 1.35rem;
  border-color: var(--tone-ink);
  background: var(--tone-ink);
  color: var(--tone-bg);
}

.step:hover:not(:disabled) {
  background: color-mix(in srgb, currentColor 14%, transparent);
}

.step.forward:hover {
  background: color-mix(in srgb, var(--tone-ink) 88%, var(--tone-bg));
}

.step:disabled {
  opacity: 0.35;
  cursor: default;
}

/* The one authored motion: the next plate is laid over the last like a turned page. */
.wipe-forward-enter-active,
.wipe-backward-enter-active {
  z-index: 1;
  transition: clip-path 0.55s var(--ease-out);
}

.wipe-forward-leave-active,
.wipe-backward-leave-active {
  transition: opacity 0.55s linear;
}

.wipe-forward-leave-to,
.wipe-backward-leave-to {
  opacity: 0.6;
}

.wipe-forward-enter-from {
  clip-path: inset(0 0 0 100%);
}

.wipe-backward-enter-from {
  clip-path: inset(0 100% 0 0);
}

.wipe-forward-enter-active .content,
.wipe-backward-enter-active .content {
  transition:
    opacity 0.5s var(--ease-out) 0.12s,
    translate 0.5s var(--ease-out) 0.12s;
}

.wipe-forward-enter-from .content,
.wipe-backward-enter-from .content {
  opacity: 0;
  translate: 0 14px;
}

@media (max-width: 899px) {
  .recap {
    --plate-inset: 10px;
  }

  .content {
    bottom: calc(var(--frame-pad) + 4rem);
  }

  .split {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-8);
  }

  .fan,
  .calendar,
  .feature-cover {
    justify-self: start;
    justify-content: flex-start;
    order: -1;
  }

  .wall {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 8px;
    margin-top: var(--space-6);
  }

  .strip {
    display: none;
  }

  .mini-months {
    display: grid;
  }

  .shelf {
    flex-direction: column;
    gap: 10px;
    margin-top: var(--space-6);
  }

  .shelf li {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr);
    column-gap: 14px;
    width: auto;
  }

  .shelf-cover {
    grid-row: span 2;
  }

  .shelf .book-title {
    align-self: end;
    margin-top: 0;
  }

  .facts {
    grid-template-columns: repeat(2, minmax(0, max-content));
  }
}

@media (min-width: 600px) and (max-width: 899px) {
  .mini-months {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
}

@media (max-height: 640px) and (min-width: 900px) {
  .fan-cover {
    width: 96px;
  }

  .strip {
    width: min(100%, 56rem);
  }
}

@media (prefers-reduced-motion: reduce) {
  .recap,
  .segment::before {
    transition: none;
  }

  .wipe-forward-enter-active,
  .wipe-backward-enter-active,
  .wipe-forward-leave-active,
  .wipe-backward-leave-active,
  .wipe-forward-enter-active .content,
  .wipe-backward-enter-active .content {
    transition: none;
  }

  .day.read,
  .sq.read {
    animation: none;
  }
}
</style>
