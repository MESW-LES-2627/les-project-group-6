<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';

import { IMAGE_ACCEPT, imageProblem } from '@/services/image-upload';

// #217: a paperclip button that picks one image, previews it and lets the reader remove it.
// The file is checked here (type and size) so a wrong one never asks the API for a ticket.
const file = defineModel<File | null>({ default: null });
const props = withDefaults(defineProps<{ label?: string; disabled?: boolean }>(), {
  label: 'Attach an image',
  disabled: false,
});

const input = ref<HTMLInputElement | null>(null);
const preview = ref('');
const problem = ref('');

function revoke() {
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = '';
}

watch(
  file,
  (next) => {
    revoke();
    if (next) preview.value = URL.createObjectURL(next);
  },
  { immediate: true },
);

onBeforeUnmount(revoke);

function open() {
  if (!props.disabled) input.value?.click();
}

function onChange(event: Event) {
  const target = event.target as HTMLInputElement;
  const picked = target.files?.[0];
  // Clear the input so picking the same file again still fires a change.
  target.value = '';
  if (!picked) return;
  const message = imageProblem(picked);
  problem.value = message ?? '';
  if (!message) file.value = picked;
}

function clear() {
  problem.value = '';
  file.value = null;
}
</script>

<template>
  <span class="picker">
    <button
      type="button"
      class="clip"
      :aria-label="label"
      :title="label"
      :disabled="disabled"
      @click="open"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path
          d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"
        />
      </svg>
    </button>
    <input
      ref="input"
      class="sr-only"
      type="file"
      :accept="IMAGE_ACCEPT"
      tabindex="-1"
      aria-hidden="true"
      @change="onChange"
    />
    <span v-if="preview" class="preview">
      <img :src="preview" :alt="`Selected image: ${file?.name ?? ''}`" />
      <button
        type="button"
        class="remove"
        :aria-label="`Remove ${file?.name ?? 'image'}`"
        :disabled="disabled"
        @click="clear"
      >
        ✕
      </button>
    </span>
    <span v-if="problem" class="problem" role="alert">{{ problem }}</span>
  </span>
</template>

<style scoped>
.picker {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.clip {
  display: inline-flex;
  padding: 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
}

.clip:hover:not(:disabled) {
  background: var(--color-surface-hover);
  color: var(--color-primary);
}

.clip:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.preview {
  position: relative;
  display: inline-block;
}

.preview img {
  display: block;
  width: 44px;
  height: 44px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  object-fit: cover;
}

.remove {
  position: absolute;
  top: -6px;
  right: -6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--color-dark-brown);
  color: var(--color-cream);
  font-size: 10px;
  line-height: 1;
  cursor: pointer;
}

.problem {
  color: var(--color-error);
  font-size: var(--font-size-xs);
}
</style>
