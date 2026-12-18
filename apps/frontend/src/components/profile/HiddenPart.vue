<script setup lang="ts">
// #287: stands in for one part of another reader's profile that they keep from the viewer.
defineProps<{ title: string; message: string }>();
</script>

<template>
  <section class="hidden-part" :aria-label="title">
    <svg
      class="lock"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
    <div>
      <h2 class="title">{{ title }}</h2>
      <p class="message">{{ message }}</p>
    </div>
  </section>
</template>

<style scoped>
.hidden-part {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  padding: var(--space-6) 0;
  color: var(--color-text-muted);
}

.lock {
  flex: none;
  margin-top: 2px;
  color: var(--color-copper);
}

.title {
  margin: 0 0 2px;
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
}

.message {
  margin: 0;
  font-size: var(--font-size-sm);
}
</style>
