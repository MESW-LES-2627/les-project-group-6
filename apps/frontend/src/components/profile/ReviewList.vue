<script setup lang="ts">
import { RouterLink } from 'vue-router';

import type { ApiProfileReview } from '@/services/api';
import { formatMonthYear } from '@/utils/date';

withDefaults(
  defineProps<{
    reviews: ApiProfileReview[];
    title?: string;
    emptyText?: string;
    /** The signed-in reader's own ratings by book id, shown under a friend's review of the same book. */
    myRatings?: Record<string, number>;
  }>(),
  { title: 'Reviews', emptyText: 'No reviews yet.', myRatings: () => ({}) },
);

const stars = [1, 2, 3, 4, 5];
</script>

<template>
  <section class="profile-reviews" aria-labelledby="profile-reviews-title">
    <div class="heading">
      <h2 id="profile-reviews-title" class="section-title">{{ title }}</h2>
      <span v-if="reviews.length > 0" class="muted count">{{ reviews.length }}</span>
    </div>
    <p v-if="reviews.length === 0" class="muted empty">{{ emptyText }}</p>
    <ul v-else class="list">
      <li v-for="review in reviews" :key="review.book.id" class="item">
        <RouterLink
          class="cover-link"
          :to="{ name: 'book-detail', params: { bookId: review.book.id } }"
          tabindex="-1"
          aria-hidden="true"
        >
          <img
            class="cover"
            :src="review.book.coverUrl || '/placeholder-cover.png'"
            alt=""
            loading="lazy"
          />
        </RouterLink>
        <div class="body">
          <RouterLink
            class="book-title"
            :to="{ name: 'book-detail', params: { bookId: review.book.id } }"
          >
            {{ review.book.title }}
          </RouterLink>
          <p class="meta">
            <span class="stars" :aria-label="`${review.rating} out of 5`">
              <span v-for="star in stars" :key="star" :class="{ off: star > review.rating }"
                >★</span
              >
            </span>
            <span class="muted date">{{ formatMonthYear(review.updatedAt.slice(0, 10)) }}</span>
          </p>
          <p v-if="review.comment" class="comment">“{{ review.comment }}”</p>
          <p v-if="myRatings[review.book.id]" class="mine">
            You gave it
            <span class="stars" :aria-label="`${myRatings[review.book.id]} out of 5`">
              <span
                v-for="star in stars"
                :key="star"
                :class="{ off: star > (myRatings[review.book.id] ?? 0) }"
                >★</span
              >
            </span>
          </p>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.profile-reviews {
  container-type: inline-size;
  padding: var(--space-8) 0 var(--space-10);
}

.heading {
  display: flex;
  gap: var(--space-2);
  align-items: baseline;
  margin-bottom: 22px;
}

.count {
  font-size: var(--font-size-sm);
  font-variant-numeric: tabular-nums;
}

.empty {
  margin: 0;
  font-size: var(--font-size-sm);
}

.list {
  display: grid;
  gap: var(--space-6);
  margin: 0;
  padding: 0;
  list-style: none;
}

/* A full-width list (my profile) reads as two columns of books. */
@container (min-width: 760px) {
  .list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: var(--space-12);
  }
}

.item {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}

.cover-link {
  display: block;
  line-height: 0;
}

.cover {
  width: 56px;
  height: 84px;
  border-radius: var(--radius-cover);
  object-fit: cover;
  background: var(--color-surface-muted);
  box-shadow: var(--shadow-cover);
  transition: transform var(--duration-lift) var(--ease-out);
}

.cover-link:hover .cover {
  transform: translateY(-2px);
}

.body {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
  padding-top: 2px;
}

.body p {
  margin: 0;
}

/* Book titles keep Lora, as on the shelf. */
.book-title {
  color: var(--color-text);
  font-family: var(--font-heading);
  font-size: var(--font-size-md);
  font-weight: var(--font-weight-semibold);
  line-height: var(--line-height-heading);
  text-decoration: none;
  text-wrap: balance;
}

.book-title:hover {
  color: var(--color-primary);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.stars {
  color: var(--color-accent);
  font-size: var(--font-size-sm);
  letter-spacing: 1px;
}

.stars .off {
  color: var(--color-track);
}

.date {
  font-size: var(--font-size-xs);
}

.comment {
  max-width: 60ch;
  margin-top: var(--space-1) !important;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-body);
  overflow-wrap: anywhere;
}

.mine {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-top: var(--space-1) !important;
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}

.mine .stars {
  font-size: var(--font-size-xs);
}
</style>
