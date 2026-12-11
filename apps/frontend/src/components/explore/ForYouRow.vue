<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import TrendingBookCard from '@/components/explore/TrendingBookCard.vue';
import PageSkeleton from '@/components/layout/PageSkeleton.vue';
import {
  getForYou,
  mapApiBookToLibraryBook,
  type ApiForYou,
  type ApiForYouReason,
} from '@/services/api';

// F-EXP-06: books picked for the reader from the genres, themes and authors they like. With
// too few liked books it shows trending books to start with. On error the row is hidden, so
// the rest of Explore still works.
const result = ref<ApiForYou | null>(null);
const loading = ref(true);
const failed = ref(false);

onMounted(async () => {
  try {
    result.value = await getForYou();
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
});

const personal = computed(() => result.value?.source === 'personal');

function reasonText(reason: ApiForYouReason | undefined): string | undefined {
  if (!reason) return undefined;
  if (reason.kind === 'genre') return `Because you read ${reason.label}`;
  if (reason.kind === 'author') return `More from ${reason.label}`;
  return `Similar themes: ${reason.label}`;
}

const cards = computed(() =>
  (result.value?.items ?? []).map((item) => ({
    book: mapApiBookToLibraryBook(item.book),
    reason: reasonText(item.reasons[0]),
  })),
);
</script>

<template>
  <section
    v-if="!failed && (loading || cards.length > 0)"
    class="for-you"
    aria-labelledby="for-you-title"
  >
    <h2 id="for-you-title" class="title">{{ loading || personal ? 'For you' : 'Start here' }}</h2>
    <p v-if="!loading && !personal" class="muted subtitle">
      Rate a few books to get personal picks
    </p>
    <PageSkeleton
      v-if="loading"
      variant="cards"
      card="row"
      :count="4"
      label="Loading your recommendations…"
    />
    <ul v-else class="cards">
      <li v-for="card in cards" :key="card.book.id">
        <TrendingBookCard :book="card.book" :reason="card.reason" />
      </li>
    </ul>
  </section>
</template>

<style scoped>
.title {
  margin: var(--space-4) 0 var(--space-2);
  font-size: var(--font-size-xl);
}

.subtitle {
  margin: 0;
}

.cards {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-4);
  margin: var(--space-4) 0 0;
  padding: 0;
  list-style: none;
}

@media (max-width: 1099px) {
  .cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 599px) {
  .cards {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
