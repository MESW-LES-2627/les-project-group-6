<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import {
  createReadingGoal,
  deleteReadingGoal,
  getReadingGoals,
  updateReadingGoal,
  type ApiGoalMetric,
  type ApiReadingGoal,
} from '@/services/api';

// #263 (F-READ-05): this year's reading goals, on Home and at the bottom of my profile.
// A year has at most one goal in books and one in minutes, so the + shows while one of
// them is still free. Goals are private and can be changed or removed at any time.
const props = withDefaults(defineProps<{ variant?: 'profile' | 'home' }>(), {
  variant: 'profile',
});

const MAX_TARGET = 1_000_000;
const TARGET_HINT = `Enter a whole number from 1 to ${MAX_TARGET.toLocaleString('en-GB')}.`;

const metrics: { id: ApiGoalMetric; label: string; unit: (n: number) => string }[] = [
  { id: 'books', label: 'Books', unit: (n) => (n === 1 ? 'book' : 'books') },
  { id: 'minutes', label: 'Minutes', unit: (n) => (n === 1 ? 'minute' : 'minutes') },
];

/** Goals follow UTC calendar years, like the API. */
const now = new Date();
const year = now.getUTCFullYear();

const goals = ref<ApiReadingGoal[]>([]);
const loading = ref(true);
const loadError = ref('');

const adding = ref(false);
const metric = ref<ApiGoalMetric>('books');
const target = ref<number | null>(null);
const saving = ref(false);
const formError = ref('');

/** The goal being edited, and its new target. */
const editingId = ref<string | null>(null);
const editTarget = ref<number | null>(null);
const editError = ref('');

const freeMetrics = computed(() =>
  metrics.filter((m) => !goals.value.some((g) => g.metric === m.id)),
);
const canAdd = computed(
  () =>
    !loading.value &&
    !loadError.value &&
    !adding.value &&
    editingId.value === null &&
    freeMetrics.value.length > 0,
);

const ordered = computed(() =>
  metrics.flatMap((m) => goals.value.filter((g) => g.metric === m.id)),
);

const metricOf = (id: ApiGoalMetric) => metrics.find((m) => m.id === id)!;
const format = (n: number) => n.toLocaleString('en-GB');
const reached = (goal: ApiReadingGoal) => goal.progress >= goal.target;
const percent = (goal: ApiReadingGoal) =>
  Math.min(100, Math.round((goal.progress / goal.target) * 100));
const validTarget = (n: number | null): n is number =>
  n !== null && Number.isInteger(n) && n >= 1 && n <= MAX_TARGET;

/** The share of the year gone by, to tell whether the reader is on pace. */
const yearElapsed = (() => {
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  return (now.getTime() - start) / (end - start);
})();

/** Home's summary line: what is left, and whether every open goal is on pace. */
const summary = computed(() => {
  if (ordered.value.length === 0) return '';
  const open = ordered.value.filter((g) => !reached(g));
  if (open.length === 0) return 'Every goal reached. Raise one if you want more.';
  const left = open
    .map(
      (g) => `${format(g.target - g.progress)} ${metricOf(g.metric).unit(g.target - g.progress)}`,
    )
    .join(' and ');
  const onPace = open.every((g) => g.progress >= g.target * yearElapsed);
  return `${onPace ? 'On schedule · ' : ''}${left} to go.`;
});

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
  if (!validTarget(target.value)) {
    formError.value = TARGET_HINT;
    return;
  }
  saving.value = true;
  formError.value = '';
  try {
    const goal = await createReadingGoal({ metric: metric.value, target: target.value });
    goals.value = [...goals.value, goal];
    adding.value = false;
  } catch (error) {
    formError.value = (error as Error).message;
  } finally {
    saving.value = false;
  }
}

function startEdit(goal: ApiReadingGoal): void {
  adding.value = false;
  editingId.value = goal.id;
  editTarget.value = goal.target;
  editError.value = '';
}

function stopEdit(): void {
  editingId.value = null;
  editError.value = '';
}

async function saveEdit(goal: ApiReadingGoal): Promise<void> {
  if (!validTarget(editTarget.value)) {
    editError.value = TARGET_HINT;
    return;
  }
  saving.value = true;
  editError.value = '';
  try {
    const saved = await updateReadingGoal(goal.id, { target: editTarget.value });
    goals.value = goals.value.map((g) => (g.id === saved.id ? saved : g));
    stopEdit();
  } catch (error) {
    editError.value = (error as Error).message;
  } finally {
    saving.value = false;
  }
}

async function remove(goal: ApiReadingGoal): Promise<void> {
  saving.value = true;
  editError.value = '';
  try {
    await deleteReadingGoal(goal.id);
    goals.value = goals.value.filter((g) => g.id !== goal.id);
    stopEdit();
  } catch (error) {
    editError.value = (error as Error).message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section :class="['goals', props.variant]" aria-labelledby="goals-title">
    <div class="section-heading">
      <h2 id="goals-title" class="section-title">
        {{ props.variant === 'home' ? `Your ${year} goals` : `Reading goals ${year}` }}
      </h2>
      <button
        v-if="canAdd"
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
            <button
              v-if="editingId !== goal.id"
              type="button"
              class="link-button edit"
              :aria-label="`Edit the ${goal.metric} goal`"
              :disabled="saving"
              @click="startEdit(goal)"
            >
              Edit
            </button>
          </div>
          <progress
            class="progress-bar"
            :max="goal.target"
            :value="Math.min(goal.progress, goal.target)"
            :aria-label="`${metricOf(goal.metric).label} goal progress`"
          ></progress>
          <span v-if="reached(goal)" class="reached">Goal reached</span>
          <span v-else class="muted percent">{{ percent(goal) }}%</span>

          <form
            v-if="editingId === goal.id"
            class="edit-form"
            novalidate
            @submit.prevent="saveEdit(goal)"
          >
            <label :for="`goal-edit-${goal.id}`" class="field">
              New target in {{ goal.metric }}
              <input
                :id="`goal-edit-${goal.id}`"
                v-model.number="editTarget"
                class="field-input"
                type="number"
                inputmode="numeric"
                min="1"
                :max="MAX_TARGET"
                step="1"
                :aria-invalid="editError ? 'true' : undefined"
                :aria-describedby="editError ? `goal-edit-error-${goal.id}` : undefined"
              />
            </label>
            <div class="actions">
              <button type="submit" class="button button-small" :disabled="saving">
                {{ saving ? 'Saving…' : 'Save' }}
              </button>
              <button type="button" class="button-outline" :disabled="saving" @click="stopEdit">
                Cancel
              </button>
              <button
                type="button"
                class="link-button delete"
                :disabled="saving"
                @click="remove(goal)"
              >
                Delete goal
              </button>
            </div>
            <p v-if="editError" :id="`goal-edit-error-${goal.id}`" class="goal-error" role="alert">
              {{ editError }}
            </p>
          </form>
        </li>
      </ul>
      <p v-else-if="!adding" class="muted note">
        No goals for {{ year }} yet. Set one in books, minutes or both.
      </p>
      <p v-if="props.variant === 'home' && summary && !adding" class="muted note summary">
        {{ summary }}
      </p>

      <form v-if="adding" class="form" novalidate @submit.prevent="save">
        <div class="field">
          <label for="goal-metric">Goal in</label>
          <select id="goal-metric" v-model="metric" class="field-input">
            <option v-for="m in freeMetrics" :key="m.id" :value="m.id">{{ m.label }}</option>
          </select>
        </div>
        <div class="field">
          <label for="goal-target">Target</label>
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
.goals.profile {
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

/* On Home the goals sit in a narrow column, one under the other */
.home .list {
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
  margin-top: var(--space-4);
}

.goal {
  display: grid;
  gap: var(--space-2);
}

.goal-head {
  display: flex;
  gap: var(--space-3);
  align-items: baseline;
}

.goal-name {
  font-weight: 600;
}

.goal-count {
  margin-left: auto;
  font-size: var(--font-size-sm);
}

.edit {
  font-size: var(--font-size-sm);
}

.percent,
.reached {
  font-size: var(--font-size-xs);
}

.reached {
  color: var(--color-copper);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.form,
.edit-form {
  display: grid;
  grid-template-columns: minmax(0, 10rem) minmax(0, 14rem);
  gap: var(--space-4);
  align-items: end;
  margin-top: var(--space-6);
}

.edit-form {
  grid-template-columns: minmax(0, 14rem);
  margin-top: var(--space-2);
}

.home .form {
  grid-template-columns: minmax(0, 1fr);
}

.field {
  display: grid;
  gap: var(--space-1);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  grid-column: 1 / -1;
  gap: var(--space-3);
  align-items: center;
}

.delete {
  margin-left: auto;
  color: var(--color-error);
  font-size: var(--font-size-sm);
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
