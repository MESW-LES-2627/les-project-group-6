<script setup lang="ts">
import { onMounted, ref } from 'vue';

import BookCoverImage from '@/components/library/BookCoverImage.vue';
import PagePlate from '@/components/layout/PagePlate.vue';
import PageSkeleton from '@/components/layout/PageSkeleton.vue';
import {
  approveBook,
  getModerationQueue,
  rejectBook,
  type ApiModerationItem,
} from '@/services/api';
import { formatLongDate } from '@/utils/groups';

// #180, #181: platform admins review the books readers added by hand. The automatic checks
// only flag; approving makes a book public, rejecting keeps it with its creator.
const items = ref<ApiModerationItem[]>([]);
const loading = ref(true);
const loadError = ref('');
const message = ref('');
/** The book whose rejection reason is being written, if any. */
const rejecting = ref<string | null>(null);
const reason = ref('');
const reasonError = ref('');
const busy = ref<string | null>(null);

const STATUS_LABEL: Record<ApiModerationItem['status'], string> = {
  flagged: 'Flagged',
  'checks-passed': 'Checks passed',
  'pending-review': 'Pending review',
};

onMounted(async () => {
  try {
    items.value = await getModerationQueue();
  } catch {
    loadError.value = 'We could not load the moderation queue. Please refresh the page.';
  } finally {
    loading.value = false;
  }
});

function remove(item: ApiModerationItem) {
  items.value = items.value.filter((i) => i.id !== item.id);
}

async function approve(item: ApiModerationItem) {
  busy.value = item.id;
  try {
    await approveBook(item.id);
    remove(item);
    message.value = `"${item.title}" is now in the catalogue.`;
  } catch (error) {
    message.value = (error as Error).message;
  } finally {
    busy.value = null;
  }
}

function startReject(item: ApiModerationItem) {
  rejecting.value = item.id;
  reason.value = '';
  reasonError.value = '';
}

function cancelReject() {
  rejecting.value = null;
  reasonError.value = '';
}

async function confirmReject(item: ApiModerationItem) {
  const text = reason.value.trim();
  if (!text) {
    reasonError.value = 'Write why the book is rejected; its creator will see it.';
    return;
  }
  busy.value = item.id;
  try {
    await rejectBook(item.id, text);
    remove(item);
    rejecting.value = null;
    message.value = `"${item.title}" was rejected.`;
  } catch (error) {
    message.value = (error as Error).message;
  } finally {
    busy.value = null;
  }
}
</script>

<template>
  <main class="moderation">
    <PagePlate title="Moderation" title-id="moderation-title">
      <p>Books readers added by hand · {{ items.length }} waiting</p>
    </PagePlate>

    <div class="page-column">
      <p v-if="message" class="status" role="status">{{ message }}</p>

      <PageSkeleton v-if="loading" variant="list" label="Loading the moderation queue…" />
      <p v-else-if="loadError" class="empty" role="alert">{{ loadError }}</p>
      <p v-else-if="!items.length" class="empty">Nothing to review.</p>

      <ul v-else class="queue" aria-labelledby="moderation-title">
        <li v-for="item in items" :key="item.id">
          <article class="item" :aria-labelledby="`book-${item.id}`">
            <div class="cover">
              <BookCoverImage :src="item.coverUrl" :title="item.title" />
            </div>
            <div class="body">
              <p :class="['badge', item.status]">{{ STATUS_LABEL[item.status] }}</p>
              <h2 :id="`book-${item.id}`" class="title">{{ item.title }}</h2>
              <p v-if="item.authors.length" class="authors">{{ item.authors.join(', ') }}</p>
              <p v-if="item.reason" class="reason">{{ item.reason }}</p>
              <dl class="facts">
                <template v-if="item.isbn13">
                  <dt>ISBN</dt>
                  <dd>{{ item.isbn13 }}</dd>
                </template>
                <template v-if="item.pageCount">
                  <dt>Pages</dt>
                  <dd>{{ item.pageCount }}</dd>
                </template>
                <template v-if="item.publishedYear">
                  <dt>Published</dt>
                  <dd>{{ item.publishedYear }}</dd>
                </template>
              </dl>
              <p v-if="item.description" class="description">{{ item.description }}</p>
              <p class="added-by">
                Added by
                {{ item.addedBy ? `@${item.addedBy.username}` : 'a deleted account' }}
                on {{ formatLongDate(item.createdAt.slice(0, 10)) }}
              </p>

              <form
                v-if="rejecting === item.id"
                class="reject-form"
                @submit.prevent="confirmReject(item)"
              >
                <label :for="`reason-${item.id}`">Reason for rejecting</label>
                <textarea
                  :id="`reason-${item.id}`"
                  v-model="reason"
                  rows="2"
                  maxlength="500"
                  :aria-invalid="reasonError ? 'true' : undefined"
                  :aria-describedby="reasonError ? `reason-error-${item.id}` : undefined"
                />
                <p v-if="reasonError" :id="`reason-error-${item.id}`" class="error" role="alert">
                  {{ reasonError }}
                </p>
                <div class="actions">
                  <button type="submit" class="button button-small" :disabled="busy === item.id">
                    Reject book
                  </button>
                  <button type="button" class="button-outline" @click="cancelReject">Cancel</button>
                </div>
              </form>
              <div v-else class="actions">
                <button
                  type="button"
                  class="button button-small"
                  :disabled="busy === item.id"
                  @click="approve(item)"
                >
                  Approve
                </button>
                <button
                  type="button"
                  class="button-outline"
                  :disabled="busy === item.id"
                  @click="startReject(item)"
                >
                  Reject
                </button>
              </div>
            </div>
          </article>
        </li>
      </ul>
    </div>
  </main>
</template>

<style scoped>
.moderation {
  padding-bottom: var(--space-12);
}

.page-column {
  padding-top: var(--space-6);
}

.queue {
  display: grid;
  gap: var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}

.item {
  display: grid;
  grid-template-columns: 96px 1fr;
  gap: var(--space-4);
  padding: var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}

.body {
  display: grid;
  gap: var(--space-2);
  align-content: start;
  min-width: 0;
}

.badge {
  justify-self: start;
  margin: 0;
  padding: 2px var(--space-2);
  border-radius: var(--radius-sm);
  font-size: var(--font-size-2xs);
  font-weight: var(--font-weight-semibold);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-on-primary-strong);
}

.badge.flagged {
  background: var(--color-burgundy);
}

.badge.checks-passed {
  background: var(--color-gold);
  color: var(--color-dark-brown);
}

.badge.pending-review {
  background: var(--color-copper);
}

.title {
  margin: 0;
  font-family: var(--font-heading);
  font-size: var(--font-size-md);
}

.authors,
.added-by {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.reason {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-left: 3px solid var(--color-burgundy);
  background: var(--color-surface-muted);
  font-size: var(--font-size-sm);
}

.facts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-4);
  margin: 0;
  font-size: var(--font-size-xs);
}

.facts dt {
  color: var(--color-text-muted);
}

.facts dd {
  margin: 0 0 0 var(--space-1);
}

.facts dt,
.facts dd {
  display: inline;
}

.description {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  font-size: var(--font-size-sm);
  -webkit-line-clamp: 3;
  line-clamp: 3;
  -webkit-box-orient: vertical;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.reject-form {
  display: grid;
  gap: var(--space-2);
}

.reject-form label {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
}

.reject-form textarea {
  padding: var(--space-2);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  font: inherit;
}

.error {
  margin: 0;
  color: var(--color-error);
  font-size: var(--font-size-sm);
}

.status,
.empty {
  margin: 0 0 var(--space-4);
  color: var(--color-text-muted);
}

@media (max-width: 480px) {
  .item {
    grid-template-columns: 72px 1fr;
  }
}
</style>
