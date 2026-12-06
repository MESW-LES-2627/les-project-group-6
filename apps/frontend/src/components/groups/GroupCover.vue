<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import ImagePicker from '@/components/media/ImagePicker.vue';
import { removeGroupCover, requestGroupCoverUpload, setGroupCover } from '@/services/api';
import { useImageUpload } from '@/services/image-upload';
import { initialsOf } from '@/utils/groups';

// #217: the group's cover, or a default burgundy-and-gold cover with its initials.
// With `editable` (the admin), it also offers to upload, change and remove the cover.
const props = withDefaults(
  defineProps<{
    name: string;
    src?: string | null;
    groupId?: string;
    editable?: boolean;
    variant?: 'banner' | 'tile';
  }>(),
  { src: null, groupId: undefined, editable: false, variant: 'banner' },
);

const current = ref<string | null>(props.src);
watch(
  () => props.src,
  (next) => (current.value = next),
);
const failed = ref(false);
watch(current, () => (failed.value = false));

const initials = computed(() => initialsOf(props.name) || '?');
const showImage = computed(() => Boolean(current.value) && !failed.value);

const picked = ref<File | null>(null);
const saving = ref(false);
const error = ref('');
const { upload, error: uploadError } = useImageUpload((request) =>
  requestGroupCoverUpload(props.groupId!, request),
);

async function save() {
  const file = picked.value;
  if (!file || !props.groupId) return;
  saving.value = true;
  error.value = '';
  try {
    const path = await upload(file);
    if (!path) {
      error.value = uploadError.value;
      return;
    }
    current.value = await setGroupCover(props.groupId, path);
    picked.value = null;
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Could not save the cover.';
  } finally {
    saving.value = false;
  }
}

async function remove() {
  if (!props.groupId) return;
  saving.value = true;
  error.value = '';
  try {
    await removeGroupCover(props.groupId);
    current.value = null;
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Could not remove the cover.';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div :class="['group-cover', variant]">
    <div class="art">
      <img v-if="showImage" :src="current!" :alt="`Cover of ${name}`" @error="failed = true" />
      <span v-else class="default" role="img" :aria-label="`Default cover of ${name}`">
        {{ initials }}
      </span>
    </div>

    <div v-if="editable && groupId" class="controls">
      <ImagePicker
        v-model="picked"
        :disabled="saving"
        :label="current ? 'Choose a new cover' : 'Choose a cover'"
      />
      <button
        v-if="picked"
        type="button"
        class="button button-small"
        :disabled="saving"
        @click="save"
      >
        {{ saving ? 'Saving…' : current ? 'Change cover' : 'Upload cover' }}
      </button>
      <button
        v-if="current && !picked"
        type="button"
        class="button-outline button-small"
        :disabled="saving"
        @click="remove"
      >
        Remove cover
      </button>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
    </div>
  </div>
</template>

<style scoped>
.group-cover {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.art {
  overflow: hidden;
  background: var(--color-surface-muted);
}

.banner .art {
  width: 100%;
  height: 160px;
  border-radius: var(--radius-md);
}

.tile .art {
  width: 100%;
  aspect-ratio: 2 / 3;
  border-radius: 1px 3px 3px 1px;
}

img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.default {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  background: linear-gradient(
    135deg,
    var(--color-burgundy) 0%,
    var(--color-copper) 60%,
    var(--color-gold) 100%
  );
  color: var(--color-cream);
  font-family: var(--font-heading);
  font-size: 2.5rem;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.tile .default {
  font-size: 1.25rem;
}

.controls {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.error {
  flex-basis: 100%;
  margin: 0;
  color: var(--color-error);
  font-size: var(--font-size-xs);
}
</style>
