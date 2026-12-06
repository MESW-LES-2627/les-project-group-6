<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';

import GroupCover from '@/components/groups/GroupCover.vue';
import MemberAvatar from '@/components/groups/MemberAvatar.vue';
import BookCoverImage from '@/components/library/BookCoverImage.vue';
import type { GroupSummary } from '@/types/groups';

// Active groups get the large layout of the profile's "Currently reading";
// scheduled and completed ones a compact row.
const props = withDefaults(
  defineProps<{ group: GroupSummary; variant?: 'feature' | 'compact' }>(),
  { variant: 'feature' },
);

defineEmits<{ rematch: [group: GroupSummary] }>();

const kindLabel = computed(() => (props.group.kind === 'challenge' ? 'Challenge' : 'Book club'));
const route = computed(() => ({ name: 'group-detail', params: { groupId: props.group.id } }));
const extraReaders = computed(() => props.group.memberCount - props.group.memberInitials.length);
const readersLabel = computed(() => {
  const count = extraReaders.value;
  // API groups list no initials, so the count stands alone
  if (props.group.memberInitials.length) return `+${count}`;
  return `${count} ${count === 1 ? 'reader' : 'readers'}`;
});
</script>

<template>
  <article v-if="variant === 'feature'" class="feature clickable-card">
    <span class="visual card-lift" aria-hidden="true">
      <BookCoverImage
        v-if="group.book && !group.coverUrl"
        :src="group.book.cover"
        :title="group.book.title"
      />
      <GroupCover v-else :name="group.name" :src="group.coverUrl ?? null" variant="tile" />
    </span>

    <div class="body">
      <h3 class="name">
        <RouterLink class="card-link" :to="route">{{ group.name }}</RouterLink>
      </h3>
      <p class="meta">
        {{ kindLabel }} ·
        <template v-if="group.book"
          >reading <cite>{{ group.book.title }}</cite></template
        >
        <template v-else>{{ group.meta }}</template>
      </p>

      <div class="progress">
        <div class="progress-label">
          <span>{{ group.headline }}</span>
          <span class="muted">{{ group.detail }}</span>
        </div>
        <progress
          class="progress-bar"
          max="100"
          :value="group.progress"
          :aria-label="`${group.name} progress: ${group.progress}%`"
        ></progress>
        <div class="footer">
          <div class="readers">
            <MemberAvatar
              v-for="initials in group.memberInitials"
              :key="initials"
              :initials="initials"
              size="sm"
              class="stacked"
            />
            <span v-if="extraReaders > 0" class="more">{{ readersLabel }}</span>
          </div>
        </div>
      </div>
    </div>
  </article>

  <article v-else class="compact clickable-card clickable-row">
    <span class="small-visual" aria-hidden="true">
      <BookCoverImage
        v-if="group.book && !group.coverUrl"
        :src="group.book.cover"
        :title="group.book.title"
      />
      <GroupCover v-else :name="group.name" :src="group.coverUrl ?? null" variant="tile" />
    </span>
    <div class="compact-body">
      <RouterLink class="compact-name card-link" :to="route">{{ group.name }}</RouterLink>
      <p class="meta">{{ kindLabel }} · {{ group.headline }} · {{ group.detail }}</p>
    </div>
    <button
      v-if="group.canRematch"
      type="button"
      class="link-button rematch card-action"
      @click="$emit('rematch', group)"
    >
      Rematch
    </button>
  </article>
</template>

<style scoped>
.feature {
  display: flex;
  gap: var(--space-6);
  align-items: stretch;
  min-width: 0;
}

.visual {
  flex: none;
  width: 128px;
}

.body {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  padding: var(--space-1) 0;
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

.meta {
  margin: var(--space-1) 0 0;
  color: var(--color-text-muted);
}

cite {
  font-family: var(--font-heading);
  font-style: italic;
}

.progress {
  margin-top: auto;
  padding-top: 18px;
}

.progress-label {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  justify-content: space-between;
  margin-bottom: var(--space-2);
  font-size: var(--font-size-sm);
}

.footer {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3) var(--space-4);
  align-items: center;
  justify-content: space-between;
  margin-top: 18px;
}

.readers {
  display: flex;
  align-items: center;
}

.stacked + .stacked {
  margin-left: -6px;
}

.stacked {
  box-shadow: 0 0 0 2px var(--color-bg);
}

.more {
  margin-left: 10px;
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}

.compact {
  display: flex;
  gap: 18px;
  align-items: center;
  min-width: 0;
  margin: calc(-1 * var(--space-2)) calc(-1 * var(--space-3));
  padding: var(--space-2) var(--space-3);
}

.small-visual {
  flex: none;
  width: 64px;
}

.compact-body {
  flex: 1;
  min-width: 0;
}

.compact-name {
  font-weight: 600;
  transition: color var(--duration-fast);
}

.compact .meta {
  margin-top: 2px;
  font-size: var(--font-size-sm);
}

.rematch {
  flex: none;
  min-height: var(--control-height);
  font-size: var(--font-size-sm);
}

@media (max-width: 599px) {
  .visual {
    width: 96px;
  }
}
</style>
