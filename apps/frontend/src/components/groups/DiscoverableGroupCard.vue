<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';

import GroupCover from '@/components/groups/GroupCover.vue';
import type { DiscoverableGroup } from '@/types/groups';

const props = defineProps<{ group: DiscoverableGroup; joining?: boolean }>();

defineEmits<{ join: [group: DiscoverableGroup] }>();

const kindLabel = computed(() => (props.group.kind === 'challenge' ? 'Challenge' : 'Book club'));
const memberLabel = computed(
  () => `${props.group.memberCount} ${props.group.memberCount === 1 ? 'member' : 'members'}`,
);
</script>

<template>
  <article class="discover-card">
    <span class="visual" aria-hidden="true">
      <GroupCover :name="group.name" :src="group.coverUrl ?? null" variant="tile" />
    </span>
    <div class="body">
      <h3 class="name">
        <RouterLink :to="{ name: 'group-detail', params: { groupId: group.id } }">
          {{ group.name }}
        </RouterLink>
      </h3>
      <p class="meta">{{ kindLabel }} · {{ memberLabel }}</p>
      <p class="dates">{{ group.detail }} · {{ group.dates }}</p>
    </div>
    <button
      type="button"
      class="button button-small join"
      :disabled="joining"
      @click="$emit('join', group)"
    >
      {{ joining ? 'Joining…' : 'Join' }}
    </button>
  </article>
</template>

<style scoped>
.discover-card {
  display: flex;
  gap: var(--space-4);
  align-items: center;
  min-width: 0;
}

.visual {
  flex: none;
  width: 64px;
}

.body {
  flex: 1;
  min-width: 0;
}

.name {
  margin: 0;
  font-family: var(--font-body);
  font-size: var(--font-size-lg);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.01em;
}

.name a {
  transition: color var(--duration-fast);
}

.meta,
.dates {
  margin: var(--space-1) 0 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.join {
  flex: none;
}

@media (max-width: 599px) {
  .discover-card {
    flex-wrap: wrap;
  }

  .join {
    width: 100%;
  }
}
</style>
