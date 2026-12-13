<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import {
  createReadingGoal,
  getReadingGoals,
  type ApiGoalMetric,
  type ApiReadingGoal,
} from '@/services/api';

// #263 (F-READ-05): this year's reading goals at the bottom of my profile. A year has at
// most one goal in books and one in minutes, so the + shows while one of them is still free.
const MAX_TARGET = 1_000_000;

const metrics: { id: ApiGoalMetric; label: string; unit: (n: number) => string }[] = [
  { id: 'books', label: 'Books', unit: (n) => (n === 1 ? 'book' : 'books') },
  { id: 'minutes', label: 'Minutes', unit: (n) => (n === 1 ? 'minute' : 'minutes') },
];

/** Goals follow UTC calendar years, like the API. */
const year = new Date().getUTCFullYear();

const goals = ref<ApiReadingGoal[]>([]);
const loading = ref(true);
const loadError = ref('');

const adding = ref(false);
const metric = ref<ApiGoalMetric>('books');
const target = ref<number | null>(null);
const saving = ref(false);
const formError = ref('');

const freeMetrics = computed(() =>
  metrics.filter((m) => !goals.value.some((g) => g.metric === m.id)),
);
const canAdd = computed(() => !loading.value && !loadError.value && freeMetrics.value.length > 0);

const ordered = computed(() =>
  metrics.flatMap((m) => goals.value.filter((g) => g.metric === m.id)),
);

const metricOf = (id: ApiGoalMetric) => metrics.find((m) => m.id === id)!;
const format = (n: number) => n.toLocaleString('en-GB');
const reached = (goal: ApiReadingGoal) => goal.progress >= goal.target;

onMounted(async () => {
  try {
    goals.value = await getReadingGoals(year);
  } catch (error) {
    loadError.value = (error as Error).message;
  } finally {
    loading.value = false;
  }
});

function openForm(): void {
  metric.value = freeMetrics.value[0]?.id ?? 'books';
  target.value = null;
  formError.value = '';
  adding.value = true;
}

async function save(): Promise<void> {
  const value = target.value;
  if (value === null || !Number.isInteger(value) || value < 1 || value > MAX_TARGET) {
    formError.value = `Enter a whole number from 1 to ${format(MAX_TARGET)}.`;
    return;
  }
  saving.value = true;
  formError.value = '';
  try {
    const goal = await createReadingGoal({ metric: metric.value, target: value, year });
    goals.value = [...goals.value, goal];
    adding.value = false;
  } catch (error) {
    formError.value = (error as Error).message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="goals" aria-labelledby="goals-title">
    <div class="section-heading">
      <h2 id="goals-title" class="section-title">Reading goals {{ year }}</h2>
      <button
        v-if="canAdd && !adding"
        type="button"
        class="add"
        aria-label="Add a reading goal"
        @click="openForm"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>

    <p v-if="loading" class="muted note" role="status">Loading your goals…</p>
    <p v-else-if="loadError" class="goal-error" role="alert">{{ loadError }}</p>
    <template v-else>
      <ul v-if="ordered.length > 0" class="list">
        <li v-for="goal in ordered" :key="goal.id" class="goal">
          <div class="goal-head">
            <span class="goal-name">{{ metricOf(goal.metric).label }}</span>
            <span class="muted goal-count">
              {{ format(goal.progress) }} of {{ format(goal.target) }}
              {{ metricOf(goal.metric).unit(goal.target) }}
            </span>
          </div>
          <progress
            class="progress-bar"
            :max="goal.target"
            :value="Math.min(goal.progress, goal.target)"
            :aria-label="`${metricOf(goal.metric).label} goal progress`"
          ></progress>
          <span v-if="reached(goal)" class="reached">Goal reached</span>
        </li>
      </ul>
      <p v-else-if="!adding" class="muted note">
        No goals for {{ year }} yet. Set one in books, minutes or both.
      </p>

      <form v-if="adding" class="form" novalidate @submit.prevent="save">
        <div class="field">
          <label for="goal-metric">Goal in</label>
          <select id="goal-metric" v-model="metric" class="field-input">
            <option v-for="m in freeMetrics" :key="m.id" :value="m.id">{{ m.label }}</option>
          </select>
        </div>
        <div class="field">
          <label for="goal-target">Target for {{ year }}</label>
          <input
            id="goal-target"
            v-model.number="target"
            class="field-input"
            type="number"
            inputmode="numeric"
            min="1"
            :max="MAX_TARGET"
            step="1"
            :placeholder="metric === 'books' ? 'e.g. 24' : 'e.g. 6000'"
            :aria-invalid="formError ? 'true' : undefined"
            :aria-describedby="formError ? 'goal-error' : undefined"
          />
        </div>
        <div class="actions">
          <button type="submit" class="button button-small" :disabled="saving">
            {{ saving ? 'Saving…' : 'Save goal' }}
          </button>
          <button type="button" class="button-outline" :disabled="saving" @click="adding = false">
            Cancel
          </button>
        </div>
        <p v-if="formError" id="goal-error" class="goal-error" role="alert">{{ formError }}</p>
      </form>
    </template>
  </section>
</template>

<style scoped>
.goals {
  padding: 36px 0 44px;
}

.add {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: 50%;
  background: var(--color-surface);
  color: var(--color-primary);
  cursor: pointer;
  transition: background-color var(--duration-fast);
}

.add:hover {
  background: var(--color-surface-hover);
}

.note {
  margin: var(--space-4) 0 0;
  font-size: var(--font-size-sm);
}

.list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  gap: var(--space-6);
  margin: var(--space-6) 0 0;
  padding: 0;
  list-style: none;
}

.goal {
  display: grid;
  gap: var(--space-2);
}

.goal-head {
  display: flex;
  gap: var(--space-3);
  align-items: baseline;
  justify-content: space-between;
}

.goal-name {
  font-weight: 600;
}

.goal-count {
  font-size: var(--font-size-sm);
}

.reached {
  color: var(--color-copper);
  font-size: var(--font-size-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.form {
  display: grid;
  grid-template-columns: minmax(0, 10rem) minmax(0, 14rem);
  gap: var(--space-4);
  align-items: end;
  margin-top: var(--space-6);
}

.field {
  display: grid;
  gap: var(--space-1);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.actions {
  display: flex;
  grid-column: 1 / -1;
  gap: var(--space-3);
}

.goal-error {
  grid-column: 1 / -1;
  margin: var(--space-3) 0 0;
  color: var(--color-error);
  font-size: var(--font-size-sm);
}

@media (max-width: 599px) {
  .form {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
