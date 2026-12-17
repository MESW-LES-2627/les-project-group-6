<script setup lang="ts">
import { computed, reactive, ref } from 'vue';

import PagePlate from '@/components/layout/PagePlate.vue';
import { updateMe, type ApiVisibility, type Audience, type ProfilePart } from '@/services/api';
import { session } from '@/stores/session';

// #287: who can see each part of the reader's profile. Saved with PATCH /me, sending
// only the parts that changed; the server applies the choices wherever the data shows.
// Activity and "reading now" never reach strangers (there is no public feed), so they
// offer only "Only me" and "Friends".
const PARTS: { part: ProfilePart; label: string; help: string; friendsOnly?: boolean }[] = [
  { part: 'books', label: 'Books and shelves', help: 'What you are reading and have finished.' },
  { part: 'stats', label: 'Reading stats and streak', help: 'Reading time, sessions and streak.' },
  { part: 'reviews', label: 'Ratings and reviews', help: 'On your profile and on book pages.' },
  {
    part: 'activity',
    label: 'Activity',
    help: 'Finished books and reviews in friends’ feeds.',
    friendsOnly: true,
  },
  {
    part: 'readingNow',
    label: 'Reading now',
    help: 'Shown to friends while a session runs.',
    friendsOnly: true,
  },
  { part: 'friendsList', label: 'Friends list', help: 'Who your friends are.' },
];

const AUDIENCES: { value: Audience; label: string }[] = [
  { value: 'only_me', label: 'Only me' },
  { value: 'friends', label: 'Friends' },
  { value: 'everyone', label: 'Everyone' },
];

const audiencesFor = (friendsOnly?: boolean) =>
  friendsOnly ? AUDIENCES.filter((a) => a.value !== 'everyone') : AUDIENCES;

/** Every part for friends: what a reader without saved choices has. */
const withDefaults = (stored: Partial<ApiVisibility> | undefined): ApiVisibility =>
  Object.fromEntries(PARTS.map(({ part }) => [part, stored?.[part] ?? 'friends'])) as ApiVisibility;

const saved = reactive(withDefaults(session.state.me?.visibility));
const choices = reactive({ ...saved });
const saving = ref(false);
const error = ref('');
const done = ref(false);

const changes = computed<Partial<ApiVisibility>>(() =>
  Object.fromEntries(
    PARTS.filter(({ part }) => choices[part] !== saved[part]).map(({ part }) => [
      part,
      choices[part],
    ]),
  ),
);
const hasChanges = computed(() => Object.keys(changes.value).length > 0);

async function save(): Promise<void> {
  if (!hasChanges.value) return;
  done.value = false;
  saving.value = true;
  error.value = '';
  try {
    const updated = await updateMe({ visibility: changes.value });
    Object.assign(saved, withDefaults(updated.visibility));
    Object.assign(choices, saved);
    session.updateMe({
      visibility: { ...saved },
      profileVisibility: updated.profileVisibility,
    });
    done.value = true;
  } catch (err) {
    error.value = (err as Error).message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <main class="privacy">
    <PagePlate title="Privacy" title-id="privacy-title">
      <p>Choose who can see each part of your profile.</p>
    </PagePlate>

    <div class="page-column">
      <section class="block" aria-labelledby="privacy-parts-title">
        <h2 id="privacy-parts-title" class="section-title">Who can see</h2>
        <form class="form" novalidate @submit.prevent="save">
          <fieldset v-for="item in PARTS" :key="item.part" class="field choices">
            <legend>
              {{ item.label }}
              <small class="help">{{ item.help }}</small>
            </legend>
            <div class="options">
              <label
                v-for="audience in audiencesFor(item.friendsOnly)"
                :key="audience.value"
                class="choice"
              >
                <input
                  v-model="choices[item.part]"
                  type="radio"
                  :name="item.part"
                  :value="audience.value"
                />
                <span>{{ audience.label }}</span>
              </label>
            </div>
          </fieldset>

          <p class="help">Your name, username and picture are always visible.</p>

          <div class="actions">
            <button type="submit" class="button" :disabled="saving || !hasChanges">
              {{ saving ? 'Saving…' : 'Save changes' }}
            </button>
            <p v-if="done" class="ok" role="status">Your privacy settings are saved.</p>
          </div>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
        </form>
      </section>
    </div>
  </main>
</template>

<style scoped>
/* The plate runs edge to edge, like the profile's bookplate */
.privacy {
  padding: 0;
}

.block {
  padding: 36px 0 44px;
}

.form {
  display: grid;
  gap: var(--space-6);
  max-width: 32rem;
  margin-top: var(--space-6);
}

.field {
  display: grid;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.choices {
  margin: 0;
  padding: 0;
  border: 0;
}

.choices legend {
  display: grid;
  gap: 2px;
  margin-bottom: var(--space-2);
  padding: 0;
}

.options {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
}

.choice {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  font-weight: 400;
  cursor: pointer;
}

.choice input {
  accent-color: var(--color-primary);
}

.help {
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
  font-weight: 400;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
  align-items: center;
}

.ok,
.error {
  margin: 0;
  font-size: var(--font-size-sm);
}

.ok {
  color: var(--color-copper);
}

.error {
  color: var(--color-error);
}
</style>
