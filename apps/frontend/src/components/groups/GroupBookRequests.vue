<script setup lang="ts">
import { onMounted, ref } from 'vue';

import {
  answerBookRequest,
  authorLine,
  getBookRequests,
  getMyBookRequests,
  getRequestableBooks,
  requestGroupBook,
  type ApiBookRequestStatus,
  type ApiMyBookRequest,
  type ApiRequestedBook,
} from '@/services/api';

// #178 (F-BOOK-02): a book a reader added themselves counts in a challenge only once the
// admin allows it, and only for that reader. A member asks for one of their added books
// they have not finished; the admin sees only the title, authors and description the reader
// typed in, and answers. The admin's own books count as soon as they add them.
const props = defineProps<{ groupId: string; isAdmin: boolean }>();

/** Requests waiting for the admin's answer (admin only). */
const requests = ref<ApiRequestedBook[]>([]);
/** The reader's own added books they can still ask for. */
const mine = ref<ApiRequestedBook[]>([]);
/** The reader's requests in this challenge and where each one stands, newest first. */
const sent = ref<ApiMyBookRequest[]>([]);

const STATUS_LABELS: Record<ApiBookRequestStatus, string> = {
  requested: 'Waiting for the admin',
  approved: 'Counts',
  rejected: 'Rejected',
};
const loaded = ref(false);
const busy = ref('');
const message = ref('');
const error = ref('');

onMounted(async () => {
  try {
    const [own, pending, answered] = await Promise.all([
      getRequestableBooks(props.groupId),
      props.isAdmin ? getBookRequests(props.groupId) : Promise.resolve([]),
      getMyBookRequests(props.groupId),
    ]);
    mine.value = own;
    requests.value = pending;
    sent.value = answered;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    loaded.value = true;
  }
});

async function act(
  book: ApiRequestedBook,
  list: typeof mine,
  action: () => Promise<string>,
): Promise<void> {
  busy.value = book.bookId;
  message.value = '';
  error.value = '';
  try {
    message.value = await action();
    list.value = list.value.filter((b) => b.bookId !== book.bookId);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = '';
  }
}

const counts = (book: ApiRequestedBook) => `“${book.title}” now counts in this challenge.`;

const request = (book: ApiRequestedBook) =>
  act(book, mine, async () => {
    const request = await requestGroupBook(props.groupId, book.bookId);
    sent.value = [
      { bookId: book.bookId, title: book.title, authors: book.authors, status: request.status },
      ...sent.value,
    ];
    return request.status === 'approved' ? counts(book) : `Request sent for “${book.title}”.`;
  });

const answer = (book: ApiRequestedBook, choice: 'approve' | 'reject') =>
  act(book, requests, async () => {
    await answerBookRequest(props.groupId, book.bookId, choice);
    return choice === 'approve' ? counts(book) : `“${book.title}” was rejected.`;
  });
</script>

<template>
  <section class="book-requests" aria-labelledby="book-requests-title">
    <h2 id="book-requests-title" class="section-title heading-gap">
      {{ isAdmin ? 'Book requests' : 'Request a book' }}
    </h2>

    <template v-if="isAdmin">
      <p class="lede">
        Members ask for books they added themselves to count for them here. You see only what they
        typed in.
      </p>
      <ul v-if="requests.length" class="request-list" aria-label="Requests to answer">
        <li v-for="book in requests" :key="book.bookId">
          <div class="book">
            <p class="book-title">{{ book.title }}</p>
            <p v-if="book.authors.length" class="book-authors">
              {{ authorLine(book.authors) }}
            </p>
            <p v-if="book.description" class="book-description">{{ book.description }}</p>
          </div>
          <div class="actions">
            <button
              type="button"
              class="button button-small"
              :disabled="busy === book.bookId"
              :aria-label="`Accept ${book.title}`"
              @click="answer(book, 'approve')"
            >
              Accept
            </button>
            <button
              type="button"
              class="button-outline button-small"
              :disabled="busy === book.bookId"
              :aria-label="`Reject ${book.title}`"
              @click="answer(book, 'reject')"
            >
              Reject
            </button>
          </div>
        </li>
      </ul>
      <p v-else-if="loaded && !error" class="hint">No book requests to answer.</p>
    </template>

    <h3 v-if="isAdmin" class="block-title">Your added books</h3>
    <p class="lede">
      {{
        isAdmin
          ? 'Books you added yourself count for you here as soon as you add them.'
          : 'Books you added yourself count for you here only once the admin allows them. Other members see only its title.'
      }}
    </p>
    <ul v-if="mine.length" class="request-list" aria-label="Your added books">
      <li v-for="book in mine" :key="book.bookId">
        <div class="book">
          <p class="book-title">{{ book.title }}</p>
          <p v-if="book.authors.length" class="book-authors">{{ authorLine(book.authors) }}</p>
        </div>
        <button
          type="button"
          class="button-outline button-small"
          :disabled="busy === book.bookId"
          :aria-label="`${isAdmin ? 'Add' : 'Request'} ${book.title}`"
          @click="request(book)"
        >
          {{ isAdmin ? 'Add' : 'Request' }}
        </button>
      </li>
    </ul>
    <p v-else-if="loaded && !error" class="hint">
      You have no added books left to {{ isAdmin ? 'add' : 'request' }}. Books you added appear here
      until you finish them.
    </p>

    <template v-if="sent.length">
      <h3 class="block-title">Your requests</h3>
      <ul class="request-list" aria-label="Your requests">
        <li v-for="book in sent" :key="book.bookId">
          <div class="book">
            <p class="book-title">{{ book.title }}</p>
            <p v-if="book.authors.length" class="book-authors">
              {{ authorLine(book.authors) }}
            </p>
          </div>
          <span :class="['status', `status-${book.status}`]">
            {{ STATUS_LABELS[book.status] }}
          </span>
        </li>
      </ul>
    </template>

    <p v-if="message" class="hint" role="status">{{ message }}</p>
    <p v-if="error" class="request-error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.book-requests {
  padding: var(--space-10) 0;
  border-bottom: 1px solid var(--color-border);
}

.block-title {
  margin: var(--space-8) 0 0;
  font-family: var(--font-body);
  font-size: var(--font-size-base);
  font-weight: 600;
}

.heading-gap {
  margin-bottom: 22px;
}

.lede {
  margin: 6px 0 var(--space-6);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.request-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}

.request-list li {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  justify-content: space-between;
}

.book {
  min-width: 0;
}

.book p {
  margin: 0;
}

.book-title {
  font-weight: 600;
}

.book-authors,
.book-description {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.book-description {
  margin-top: var(--space-1) !important;
  overflow-wrap: anywhere;
}

.actions {
  display: flex;
  flex: none;
  gap: var(--space-2);
}

.request-list button {
  flex: none;
}

.status {
  flex: none;
  padding: 2px var(--space-2);
  border: 1px solid var(--color-border);
  border-radius: 999px;
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
  white-space: nowrap;
}

.status-approved {
  border-color: var(--color-primary);
  color: var(--color-primary);
  font-weight: 600;
}

.status-rejected {
  border-color: var(--color-error);
  color: var(--color-error);
}

.hint {
  margin: var(--space-3) 0 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.request-error {
  margin: var(--space-3) 0 0;
  color: var(--color-error);
  font-size: var(--font-size-sm);
}
</style>
