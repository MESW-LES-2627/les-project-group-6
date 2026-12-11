<script setup lang="ts">
import { ref, watch } from 'vue';

// A reader's round avatar: their profile picture (F-PROF-01), or their initials when they
// have none or it does not load.
const props = defineProps<{ initials: string; src?: string | null; size?: 'sm' | 'md' }>();

const failed = ref(false);
watch(
  () => props.src,
  () => (failed.value = false),
);
</script>

<template>
  <span :class="['avatar', size ?? 'md']" aria-hidden="true">
    <img v-if="src && !failed" :src="src" alt="" @error="failed = true" />
    <template v-else>{{ initials }}</template>
  </span>
</template>

<style scoped>
.avatar {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 50%;
  background: var(--color-primary);
  color: var(--color-on-primary-strong);
  font-weight: 600;
}

img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.md {
  width: 2.5rem;
  height: 2.5rem;
  font-size: var(--font-size-xs);
}

.sm {
  width: 1.75rem;
  height: 1.75rem;
  font-size: var(--font-size-2xs);
}
</style>
