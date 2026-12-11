<script setup lang="ts">
import { RouterLink } from 'vue-router';
import BookCoverImage from '@/components/library/BookCoverImage.vue';
import type { LibraryBook } from '@/types/library';

// One book of an Explore list (F-EXP-04, F-EXP-06). The reader adds it from the book page.
// `reason` is the For you chip, e.g. "Because you read Fantasy".
defineProps<{ book: LibraryBook; metric?: string; rankLabel?: string; reason?: string }>();
</script>

<template>
  <article class="panel card clickable-card clickable-row">
    <div class="cover card-lift">
      <BookCoverImage :src="book.detailCover" :title="book.title" />
    </div>
    <div class="body">
      <span v-if="rankLabel" class="tag tag-highlight">{{ rankLabel }}</span>
      <h3 class="title">
        <RouterLink class="card-link" :to="{ name: 'book-detail', params: { bookId: book.id } }">
          {{ book.title }}
        </RouterLink>
      </h3>
      <p class="muted author">{{ book.author }}</p>
      <p v-if="metric" class="metric">{{ metric }}</p>
      <span v-if="reason" class="reason">{{ reason }}</span>
    </div>
  </article>
</template>

<style scoped>
.card {
  display: flex;
  gap: var(--space-4);
  height: 100%;
  padding: var(--space-4);
  box-sizing: border-box;
}

.cover {
  flex: none;
  width: 96px;
}

.body {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  min-width: 0;
}

.title {
  margin: var(--space-1) 0 0;
  font-size: var(--font-size-lg);
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.title .card-link {
  transition: color var(--duration-fast);
}

.author {
  margin: 0;
  font-size: var(--font-size-sm);
}

.reason {
  margin-top: var(--space-1);
  padding: 2px var(--space-2);
  border: 1px solid var(--color-gold);
  border-radius: 999px;
  background: var(--color-cream);
  color: var(--color-dark-brown);
  font-size: var(--font-size-xs);
}

.metric {
  margin: 0;
  color: var(--color-copper);
  font-size: var(--font-size-sm);
}
</style>
