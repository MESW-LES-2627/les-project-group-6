<script setup lang="ts">
import { computed, ref } from 'vue';

import ImagePicker from '@/components/media/ImagePicker.vue';
import {
  removeProfilePhoto,
  requestProfilePhotoUpload,
  setProfilePhoto,
  updateMe,
} from '@/services/api';
import { useImageUpload } from '@/services/image-upload';

// #251 (F-PROF-01): the reader changes their profile picture and short bio. The picture is
// checked here (type, size) and again by the API; the bio is limited to 160 characters.
const MAX_BIO = 160;

const props = defineProps<{
  name: string;
  initials: string;
  photoUrl: string | null;
  bio: string | null;
}>();
const emit = defineEmits<{ photo: [url: string | null]; bio: [bio: string | null] }>();

const current = ref<string | null>(props.photoUrl);
const picked = ref<File | null>(null);
const savingPhoto = ref(false);
const photoError = ref('');
const { upload, error: uploadError } = useImageUpload(requestProfilePhotoUpload);

const bioText = ref(props.bio ?? '');
const savingBio = ref(false);
const bioError = ref('');
const bioSaved = ref(false);
const over = computed(() => bioText.value.trim().length - MAX_BIO);
const bioCount = computed(() =>
  over.value > 0
    ? `${over.value} character${over.value === 1 ? '' : 's'} over`
    : `${bioText.value.trim().length}/${MAX_BIO}`,
);

async function savePhoto() {
  const file = picked.value;
  if (!file) return;
  savingPhoto.value = true;
  photoError.value = '';
  try {
    const path = await upload(file);
    if (!path) {
      photoError.value = uploadError.value;
      return;
    }
    current.value = await setProfilePhoto(path);
    picked.value = null;
    emit('photo', current.value);
  } catch (e) {
    photoError.value = e instanceof Error ? e.message : 'Could not save the picture.';
  } finally {
    savingPhoto.value = false;
  }
}

async function removePhoto() {
  savingPhoto.value = true;
  photoError.value = '';
  try {
    await removeProfilePhoto();
    current.value = null;
    emit('photo', null);
  } catch (e) {
    photoError.value = e instanceof Error ? e.message : 'Could not remove the picture.';
  } finally {
    savingPhoto.value = false;
  }
}

async function saveBio() {
  if (over.value > 0) return;
  savingBio.value = true;
  bioError.value = '';
  bioSaved.value = false;
  try {
    const me = await updateMe({ bio: bioText.value.trim() });
    emit('bio', me.bio ?? null);
    bioSaved.value = true;
  } catch (e) {
    bioError.value = e instanceof Error ? e.message : 'Could not save your bio.';
  } finally {
    savingBio.value = false;
  }
}
</script>

<template>
  <section class="editor" aria-labelledby="edit-profile-title">
    <h2 id="edit-profile-title">Edit profile</h2>

    <div class="photo">
      <span class="avatar">
        <img v-if="current" :src="current" :alt="`Photo of ${name}`" />
        <template v-else>{{ initials }}</template>
      </span>
      <div class="controls">
        <ImagePicker
          v-model="picked"
          :disabled="savingPhoto"
          :label="current ? 'Choose a new picture' : 'Choose a picture'"
        />
        <button
          v-if="picked"
          type="button"
          class="button button-small"
          data-test="save-photo"
          :disabled="savingPhoto"
          @click="savePhoto"
        >
          {{ savingPhoto ? 'Saving…' : current ? 'Change picture' : 'Upload picture' }}
        </button>
        <button
          v-if="current && !picked"
          type="button"
          class="button-outline button-small"
          data-test="remove-photo"
          :disabled="savingPhoto"
          @click="removePhoto"
        >
          Remove picture
        </button>
        <p class="hint">JPG, PNG or WebP, up to 5 MB.</p>
        <p v-if="photoError" class="error" role="alert">{{ photoError }}</p>
      </div>
    </div>

    <form class="bio" @submit.prevent="saveBio">
      <label for="profile-bio">Bio</label>
      <textarea
        id="profile-bio"
        v-model="bioText"
        rows="3"
        placeholder="A line about you and what you read"
        aria-describedby="profile-bio-count"
      />
      <div class="bio-footer">
        <span
          id="profile-bio-count"
          data-test="bio-count"
          :class="['count', { over: over > 0 }]"
          aria-live="polite"
        >
          {{ bioCount }}
        </span>
        <button
          type="submit"
          class="button button-small"
          data-test="save-bio"
          :disabled="savingBio || over > 0"
        >
          {{ savingBio ? 'Saving…' : 'Save bio' }}
        </button>
      </div>
      <p v-if="bioSaved" class="saved" role="status">Bio saved.</p>
      <p v-if="bioError" class="error" role="alert">{{ bioError }}</p>
    </form>
  </section>
</template>

<style scoped>
.editor {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin: var(--space-6) 0;
  padding: var(--space-6);
  border: 1px solid var(--color-gold);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}

h2 {
  margin: 0;
  color: var(--color-burgundy);
  font-size: var(--font-size-lg);
}

.photo {
  display: flex;
  gap: var(--space-4);
  align-items: center;
}

.avatar {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 72px;
  height: 72px;
  overflow: hidden;
  border-radius: 50%;
  background: var(--color-burgundy);
  color: var(--color-cream);
  font-size: var(--font-size-lg);
  font-weight: 600;
}

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.controls {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.hint,
.count {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}

.hint {
  flex-basis: 100%;
}

.bio {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

label {
  color: var(--color-dark-brown);
  font-weight: 600;
}

textarea {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-control);
  font: inherit;
  resize: vertical;
}

.bio-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.count.over {
  color: var(--color-error);
  font-weight: 600;
}

.saved {
  margin: 0;
  color: var(--color-copper);
  font-size: var(--font-size-xs);
}

.error {
  flex-basis: 100%;
  margin: 0;
  color: var(--color-error);
  font-size: var(--font-size-xs);
}
</style>
