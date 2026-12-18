<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';

import { markWelcomeSeen } from '@/services/onboarding';

// F-ONB-01 (welcome step): what Bookmarked is, told once to a first-time visitor as a short
// story of bookplates, the same form as the recap. Nothing advances on its own; the last
// plate leads to sign-up or login. Skip goes straight to login.
const router = useRouter();

const SLIDES = ['welcome', 'track', 'together', 'start'] as const;
type Slide = (typeof SLIDES)[number];

const TONES: Record<Slide, string> = {
  welcome: 'burgundy',
  track: 'brown',
  together: 'copper',
  start: 'cream',
};

/** One reading week: the days read so far fill in, today is marked. */
const WEEK = [
  { letter: 'M', read: true },
  { letter: 'T', read: true },
  { letter: 'W', read: true },
  { letter: 'T', read: true },
  { letter: 'F', read: true, today: true },
  { letter: 'S', read: false },
  { letter: 'S', read: false },
];

const index = ref(0);
const direction = ref<'forward' | 'backward'>('forward');

const slide = computed<Slide>(() => SLIDES[index.value]!);
const tone = computed(() => TONES[slide.value]);
const isLast = computed(() => index.value === SLIDES.length - 1);

function go(to: number) {
  if (to < 0 || to >= SLIDES.length || to === index.value) return;
  direction.value = to > index.value ? 'forward' : 'backward';
  index.value = to;
}

const next = () => go(index.value + 1);
const previous = () => go(index.value - 1);

function onKey(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'ArrowRight') next();
  else if (event.key === 'ArrowLeft') previous();
  else if (event.key === 'Escape') void router.push({ name: 'login' });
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

onMounted(() => {
  // Shown once: from here on, opening the site goes straight to login.
  markWelcomeSeen();
  window.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <main :class="['welcome', `tone-${tone}`]">
    <div class="story" role="region" aria-roledescription="carousel" aria-label="About Bookmarked">
      <h1 class="sr-only">Welcome to Bookmarked</h1>
      <div class="stage" @click="onStageClick">
        <Transition :name="`wipe-${direction}`">
          <section
            :key="slide"
            :class="['plate', `plate-${TONES[slide]}`, `slide-${slide}`]"
            role="group"
            aria-roledescription="slide"
            :aria-label="`${index + 1} of ${SLIDES.length}`"
          >
            <div class="frame">
              <div v-if="slide === 'welcome'" class="content split">
                <div class="words">
                  <p class="display">Bookmarked</p>
                  <p class="lead">A fitness tracker for books.</p>
                  <p class="note">
                    Time your reading, keep a streak going, and read alongside your friends.
                  </p>
                </div>
                <svg
                  class="ribbon"
                  viewBox="0 0 14 30"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path d="M0 0h14v29l-7-5.4L0 29z" fill="currentColor" />
                </svg>
              </div>

              <div v-else-if="slide === 'track'" class="content split">
                <div class="words">
                  <p class="lead">Press start, read, press finish.</p>
                  <p class="display">Every minute, counted.</p>
                  <p class="note">
                    Each session is timed for you, so your reading time is real. Finished sessions
                    keep your streak alive and move you towards your goal for the year.
                  </p>
                </div>
                <ol class="week" aria-hidden="true">
                  <li v-for="(day, i) in WEEK" :key="i">
                    <span class="weekday">{{ day.letter }}</span>
                    <span
                      :class="['day', { read: day.read, today: day.today }]"
                      :style="{ '--i': i }"
                    ></span>
                  </li>
                </ol>
              </div>

              <div v-else-if="slide === 'together'" class="content">
                <p class="lead">Reading is better shared.</p>
                <p class="display">Read together.</p>
                <dl class="ways">
                  <div>
                    <dt>Challenges</dt>
                    <dd>Race your friends over a week or a month, on any book.</dd>
                  </div>
                  <div>
                    <dt>Book clubs</dt>
                    <dd>One book, one deadline, and the round counts only if everyone finishes.</dd>
                  </div>
                  <div>
                    <dt>Group chat</dt>
                    <dd>Talk about the book as you go.</dd>
                  </div>
                </dl>
              </div>

              <div v-else class="content">
                <p class="lead">Badges, levels and a recap of every month.</p>
                <h2 class="display small">Ready for your first page?</h2>
                <p class="note">
                  Earn XP as you read, and see your month and your year told back to you as a story.
                </p>
                <div class="actions">
                  <RouterLink class="solid-link" :to="{ name: 'login', query: { mode: 'signup' } }">
                    Create an account
                  </RouterLink>
                  <RouterLink class="text-link" :to="{ name: 'login' }">
                    I already have an account
                  </RouterLink>
                </div>
              </div>
            </div>
          </section>
        </Transition>
      </div>

      <div class="bar">
        <ol class="progress">
          <li v-for="(kind, i) in SLIDES" :key="kind">
            <button
              type="button"
              :class="['segment', { done: i < index, current: i === index }]"
              :aria-label="`Go to part ${i + 1} of ${SLIDES.length}`"
              :aria-current="i === index ? 'step' : undefined"
              @click="go(i)"
            ></button>
          </li>
        </ol>
        <RouterLink v-if="!isLast" class="skip" :to="{ name: 'login' }">Skip</RouterLink>
      </div>

      <div class="steps">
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
          Next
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
      <p class="sr-only" aria-live="polite">Part {{ index + 1 }} of {{ SLIDES.length }}</p>
    </div>
  </main>
</template>

<style scoped>
/* The page owns the whole viewport, like the recap story: no app header, the plate is the page. */
.welcome {
  --plate-inset: 14px;
  --frame-pad: clamp(1.25rem, 4vw, 3.5rem);

  min-height: 100dvh;
  padding: 0;
  background: var(--tone-bg);
  color: var(--tone-ink);
  transition: background-color 0.45s var(--ease-out);
}

.welcome ::selection {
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

.tone-cream,
.plate-cream {
  --tone-bg: var(--color-cream);
  --tone-ink: var(--color-dark-brown);
  --tone-mark: var(--color-burgundy);
}

.welcome :focus-visible {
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

/* The bookplate's inner frame, as on the profile and the recap */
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
  font-size: clamp(3rem, min(9vw, 15dvh), 6rem);
  font-weight: 700;
  line-height: 0.95;
  letter-spacing: -0.035em;
  text-wrap: balance;
}

.display.small {
  font-size: clamp(2.5rem, min(7vw, 12dvh), 5rem);
}

.lead {
  margin: 0 0 var(--space-3);
  font-size: clamp(1.25rem, 2.6vw, 1.75rem);
  font-weight: 500;
  line-height: 1.25;
}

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

/* Welcome: the brand's ribbon, drawn long, hanging beside the name */
.ribbon {
  justify-self: end;
  width: clamp(56px, 7vw, 96px);
  height: clamp(150px, 52dvh, 440px);
  color: var(--tone-mark);
  transform-origin: top;
  animation: hang 0.9s var(--ease-out) 0.1s both;
}

@keyframes hang {
  from {
    clip-path: inset(0 0 100% 0);
  }

  to {
    clip-path: inset(0 0 0 0);
  }
}

/* Track: one reading week, the days read filling in, today in the plate's mark colour */
.week {
  display: flex;
  gap: clamp(6px, 1vw, 10px);
  justify-self: end;
  margin: 0;
  padding: 0 0 var(--space-2);
  list-style: none;
}

.week li {
  display: grid;
  gap: 8px;
  justify-items: center;
}

.weekday {
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.day {
  display: block;
  width: clamp(30px, 4vw, 48px);
  aspect-ratio: 1;
  border: 1px solid color-mix(in srgb, var(--tone-ink) 35%, transparent);
  border-radius: var(--radius-control);
}

.day.read {
  border-color: var(--tone-ink);
  background: var(--tone-ink);
  animation: fill-day 0.42s var(--ease-out) both;
  animation-delay: calc(var(--i) * 90ms + 0.35s);
}

.day.today {
  border-color: var(--tone-mark);
  background: var(--tone-mark);
}

@keyframes fill-day {
  from {
    background: transparent;
    scale: 0.7;
  }
}

/* Together: the three ways of reading with friends, set like the recap's facts */
.ways {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 15rem));
  gap: var(--space-6) var(--space-10);
  margin: var(--space-8) 0 0;
}

.ways dt {
  font-size: clamp(1.125rem, 1.8vw, 1.375rem);
  font-weight: 700;
  letter-spacing: -0.01em;
}

.ways dd {
  margin: var(--space-2) 0 0;
  font-size: var(--font-size-base);
  line-height: 1.45;
  text-wrap: pretty;
}

/* Start: the way in */
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3) var(--space-6);
  align-items: center;
  margin-top: var(--space-8);
}

.solid-link {
  display: inline-flex;
  align-items: center;
  height: var(--control-height);
  padding: 0 1.35rem;
  border-radius: var(--radius-control);
  background: var(--tone-ink);
  color: var(--tone-bg);
  font-size: var(--font-size-base);
  font-weight: 600;
  text-decoration: none;
  transition: background-color var(--duration-fast);
}

.solid-link:hover {
  background: color-mix(in srgb, var(--tone-ink) 88%, var(--tone-bg));
}

.text-link,
.skip {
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

.text-link:hover,
.skip:hover {
  text-decoration-thickness: 2px;
}

/* The story's chrome: progress segments and Skip on top, steps at the bottom */
.bar {
  position: absolute;
  top: calc(var(--plate-inset) + 18px);
  right: calc(var(--plate-inset) + var(--frame-pad));
  left: calc(var(--plate-inset) + var(--frame-pad));
  z-index: 2;
  display: flex;
  gap: var(--space-6);
  align-items: center;
  /* Keeps the segments in place on the last plate, where Skip is gone */
  min-height: var(--control-height);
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

.skip {
  flex: none;
  font-size: var(--font-size-sm);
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

/* The one authored motion, shared with the recap: the next plate is laid over the last like
   a turned page. */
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
  .welcome {
    --plate-inset: 10px;
  }

  .content {
    bottom: calc(var(--frame-pad) + 4rem);
  }

  .split {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-6);
  }

  .ribbon,
  .week {
    justify-self: start;
    order: -1;
  }

  .ribbon {
    width: 40px;
    height: clamp(96px, 18dvh, 160px);
  }

  .ways {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
    margin-top: var(--space-6);
  }
}

@media (prefers-reduced-motion: reduce) {
  .welcome,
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

  .ribbon,
  .day.read {
    animation: none;
  }
}
</style>
