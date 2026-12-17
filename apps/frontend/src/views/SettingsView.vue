<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';

import PagePlate from '@/components/layout/PagePlate.vue';
import { updateMe, type UpdateMePayload } from '@/services/api';
import { authProvider, PASSWORD_MIN_LENGTH } from '@/services/auth';
import { session } from '@/stores/session';

// #285: the reader's account settings. The profile part goes through PATCH /me, the
// password part through Supabase Auth, which first checks the current password.
const MAX_NAME = 255;

type Visibility = 'public' | 'private';
const route = useRoute();
const me = session.state.me;

/** What is saved now; the form compares against it to know what changed. */
const saved = reactive({
  displayName: me?.displayName ?? '',
  timezone: me?.timezone ?? 'Europe/Lisbon',
  profileVisibility: (me?.profileVisibility === 'public' ? 'public' : 'private') as Visibility,
});
const profile = reactive({ ...saved });
const savingProfile = ref(false);
const profileError = ref('');
const profileSaved = ref(false);

/** Every IANA time zone the browser knows, with the reader's own one always included. */
const timezones = computed(() => {
  let all: string[] = [];
  try {
    // Typed only from ES2022; every current browser has it.
    const intl = Intl as unknown as { supportedValuesOf?: (key: 'timeZone') => string[] };
    all = intl.supportedValuesOf?.('timeZone') ?? [];
  } catch {
    all = [];
  }
  return all.includes(saved.timezone) ? all : [saved.timezone, ...all];
});

const changes = computed<UpdateMePayload>(() => {
  const payload: UpdateMePayload = {};
  const name = profile.displayName.trim();
  if (name !== saved.displayName) payload.displayName = name;
  if (profile.timezone !== saved.timezone) payload.timezone = profile.timezone;
  if (profile.profileVisibility !== saved.profileVisibility) {
    payload.profileVisibility = profile.profileVisibility;
  }
  return payload;
});
const hasChanges = computed(() => Object.keys(changes.value).length > 0);

async function saveProfile(): Promise<void> {
  profileSaved.value = false;
  const name = profile.displayName.trim();
  if (name === '' || name.length > MAX_NAME) {
    profileError.value = `Your display name needs 1 to ${MAX_NAME} characters.`;
    return;
  }
  if (!hasChanges.value) return;
  savingProfile.value = true;
  profileError.value = '';
  try {
    const updated = await updateMe(changes.value);
    saved.displayName = updated.displayName;
    saved.timezone = updated.timezone;
    saved.profileVisibility = updated.profileVisibility === 'public' ? 'public' : 'private';
    Object.assign(profile, saved);
    session.updateMe({ ...saved });
    profileSaved.value = true;
  } catch (error) {
    profileError.value = (error as Error).message;
  } finally {
    savingProfile.value = false;
  }
}

// Password (F-AUTH-02). Readers who only sign in with Google have none to change.
const usesPassword = ref(true);
const password = reactive({ current: '', next: '', confirm: '' });
const savingPassword = ref(false);
const passwordError = ref('');
const passwordSaved = ref(false);

async function changePassword(): Promise<void> {
  passwordSaved.value = false;
  if (!password.current || !password.next || !password.confirm) {
    passwordError.value = 'Fill in your current password and the new one twice.';
    return;
  }
  if (password.next.length < PASSWORD_MIN_LENGTH) {
    passwordError.value = `Use at least ${PASSWORD_MIN_LENGTH} characters for the new password.`;
    return;
  }
  if (password.next !== password.confirm) {
    passwordError.value = 'The new passwords do not match.';
    return;
  }
  savingPassword.value = true;
  passwordError.value = '';
  try {
    await authProvider.changePassword(password.current, password.next);
    Object.assign(password, { current: '', next: '', confirm: '' });
    passwordSaved.value = true;
  } catch (error) {
    passwordError.value = (error as Error).message;
  } finally {
    savingPassword.value = false;
  }
}

onMounted(async () => {
  try {
    usesPassword.value = await authProvider.usesPassword();
  } catch {
    usesPassword.value = true;
  }
  // The account menu's "Privacy" opens this page on the visibility choice.
  if (route.hash === '#privacy') {
    await nextTick();
    const privacy = document.getElementById('privacy');
    privacy?.scrollIntoView?.({ block: 'center' });
    privacy?.querySelector<HTMLInputElement>('input:checked')?.focus();
  }
});
</script>

<template>
  <main class="settings">
    <PagePlate title="Settings" title-id="settings-title">
      <p>Your account and who can see your profile.</p>
    </PagePlate>

    <div class="page-column">
      <section class="block" aria-labelledby="profile-settings-title">
        <h2 id="profile-settings-title" class="section-title">Profile</h2>
        <form class="form" novalidate @submit.prevent="saveProfile">
          <label class="field" for="settings-name">
            <span>Display name</span>
            <input
              id="settings-name"
              v-model="profile.displayName"
              class="field-input"
              name="name"
              autocomplete="name"
              :maxlength="MAX_NAME"
              :aria-invalid="profileError ? 'true' : undefined"
              :aria-describedby="profileError ? 'profile-error' : undefined"
            />
          </label>

          <label class="field" for="settings-timezone">
            <span>Time zone</span>
            <select id="settings-timezone" v-model="profile.timezone" class="field-input">
              <option v-for="zone in timezones" :key="zone" :value="zone">
                {{ zone.split('_').join(' ') }}
              </option>
            </select>
            <small class="help">Your reading days and streak follow this time zone.</small>
          </label>

          <fieldset id="privacy" class="field choices">
            <legend>Who can see your profile</legend>
            <label class="choice">
              <input v-model="profile.profileVisibility" type="radio" value="private" />
              <span>
                <strong>Private</strong>
                <small class="help">Only your friends see your books, stats and reviews.</small>
              </span>
            </label>
            <label class="choice">
              <input v-model="profile.profileVisibility" type="radio" value="public" />
              <span>
                <strong>Public</strong>
                <small class="help">Every reader can see your profile.</small>
              </span>
            </label>
          </fieldset>

          <div class="actions">
            <button type="submit" class="button" :disabled="savingProfile || !hasChanges">
              {{ savingProfile ? 'Saving…' : 'Save changes' }}
            </button>
            <p v-if="profileSaved" class="ok" role="status">Your settings are saved.</p>
          </div>
          <p v-if="profileError" id="profile-error" class="error" role="alert">
            {{ profileError }}
          </p>
        </form>
      </section>

      <section class="block" aria-labelledby="password-settings-title">
        <h2 id="password-settings-title" class="section-title">Password</h2>
        <p v-if="!usesPassword" class="muted note">
          You sign in with another account, like Google, so there is no password to change here.
        </p>
        <form v-else class="form" novalidate @submit.prevent="changePassword">
          <label class="field" for="settings-current-password">
            <span>Current password</span>
            <input
              id="settings-current-password"
              v-model="password.current"
              class="field-input"
              type="password"
              name="current-password"
              autocomplete="current-password"
            />
          </label>
          <label class="field" for="settings-new-password">
            <span>New password</span>
            <input
              id="settings-new-password"
              v-model="password.next"
              class="field-input"
              type="password"
              name="new-password"
              autocomplete="new-password"
              aria-describedby="new-password-help"
            />
            <small id="new-password-help" class="help">
              At least {{ PASSWORD_MIN_LENGTH }} characters.
            </small>
          </label>
          <label class="field" for="settings-confirm-password">
            <span>Repeat the new password</span>
            <input
              id="settings-confirm-password"
              v-model="password.confirm"
              class="field-input"
              type="password"
              name="confirm-password"
              autocomplete="new-password"
            />
          </label>

          <div class="actions">
            <button type="submit" class="button" :disabled="savingPassword">
              {{ savingPassword ? 'Changing…' : 'Change password' }}
            </button>
            <p v-if="passwordSaved" class="ok" role="status">Your password was changed.</p>
          </div>
          <p v-if="passwordError" class="error" role="alert">{{ passwordError }}</p>
        </form>
      </section>
    </div>
  </main>
</template>

<style scoped>
/* The plate runs edge to edge, like the profile's bookplate */
.settings {
  padding: 0;
}

.block {
  padding: 36px 0 44px;
}

.block + .block {
  border-top: 1px solid var(--color-border);
}

.form {
  display: grid;
  gap: var(--space-4);
  max-width: 28rem;
  margin-top: var(--space-6);
}

.field {
  display: grid;
  gap: var(--space-1);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.choices {
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  border: 0;
}

.choices legend {
  margin-bottom: var(--space-2);
  padding: 0;
}

.choice {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  font-weight: 400;
  cursor: pointer;
}

.choice input {
  margin-top: 3px;
  accent-color: var(--color-primary);
}

.choice span {
  display: grid;
  gap: 2px;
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
.error,
.note {
  margin: 0;
  font-size: var(--font-size-sm);
}

.ok {
  color: var(--color-copper);
}

.error {
  color: var(--color-error);
}

.note {
  margin-top: var(--space-4);
}
</style>
