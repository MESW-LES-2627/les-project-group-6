<script setup lang="ts">
import { computed, ref } from 'vue';

import ImagePicker from '@/components/media/ImagePicker.vue';
import { requestBookCoverUpload, type NewBookPayload } from '@/services/api';
import { useImageUpload } from '@/services/image-upload';

// F-BOOK-02: a reader adds a book that no source knows. Only the title is required;
// the cover is optional (#217): it is uploaded first and the book is sent with its path.
// Without one, the book shows the default cover with its title.
const props = defineProps<{
  initialTitle?: string;
  saving: boolean;
  error?: string;
  /** The server's answer about the ISBN (e.g. another book has it), shown on its field. */
  isbnError?: string;
}>();
const emit = defineEmits<{ submit: [book: NewBookPayload]; cancel: [] }>();

const title = ref(props.initialTitle ?? '');
const author = ref('');
const pageCount = ref('');
const isbn13 = ref('');
const description = ref('');
const publishedYear = ref('');
const titleError = ref(false);
const pagesError = ref(false);
const yearError = ref(false);
const isbnInvalid = ref(false);
const cover = ref<File | null>(null);
const { uploading, error: coverError, upload } = useImageUpload(requestBookCoverUpload);
const busy = computed(() => props.saving || uploading.value);

/** An ISBN-13 as the API takes it: 13 digits (hyphens and spaces allowed) with a valid check digit. */
function validIsbn13(raw: string): boolean {
  const digits = raw.replace(/[-\s]/g, '');
  if (!/^\d{13}$/.test(digits)) return false;
  const sum = [...digits].reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return sum % 10 === 0;
}

// #197: the year breaks ties in Trending; the API takes 1000 up to the current UTC year.
const MIN_YEAR = 1000;
const currentYear = new Date().getUTCFullYear();

async function submit() {
  const trimmedTitle = title.value.trim();
  const pagesText = pageCount.value.trim();
  const pages = pagesText ? Number(pagesText) : undefined;
  titleError.value = !trimmedTitle;
  pagesError.value = pages !== undefined && (!Number.isInteger(pages) || pages <= 0);
  const yearText = publishedYear.value.trim();
  // Digits only: Number() would accept "1e3" or " 0x7b2 ".
  const year = yearText ? (/^\d+$/.test(yearText) ? Number(yearText) : NaN) : undefined;
  yearError.value =
    year !== undefined && (!Number.isInteger(year) || year < MIN_YEAR || year > currentYear);
  const isbnText = isbn13.value.trim();
  isbnInvalid.value = isbnText !== '' && !validIsbn13(isbnText);
  if (titleError.value || pagesError.value || yearError.value || isbnInvalid.value) return;

  const book: NewBookPayload = { title: trimmedTitle };
  const authorName = author.value.trim();
  if (authorName) book.authors = [authorName];
  if (year !== undefined) book.publishedYear = year;
  if (pages !== undefined) book.pageCount = pages;
  if (isbnText) book.isbn13 = isbnText;
  if (description.value.trim()) book.description = description.value.trim();
  if (cover.value) {
    const path = await upload(cover.value);
    if (!path) return;
    book.coverPath = path;
  }
  emit('submit', book);
}
</script>

<template>
  <section class="panel add-book" aria-labelledby="add-book-title">
    <h2 id="add-book-title" class="panel-heading">Add this book</h2>
    <p class="muted intro">
      Can't find it? Add it yourself and it goes straight to your library as "Not started".
    </p>

    <form class="fields" novalidate @submit.prevent="submit">
      <div class="field">
        <label for="add-book-title-input">Title</label>
        <input
          id="add-book-title-input"
          v-model="title"
          class="field-input"
          type="text"
          maxlength="300"
          :aria-invalid="titleError"
          aria-describedby="add-book-title-error"
        />
        <p v-if="titleError" id="add-book-title-error" class="error" role="alert">
          Title is required
        </p>
      </div>

      <div class="row">
        <div class="field">
          <label for="add-book-author">Author · optional</label>
          <input id="add-book-author" v-model="author" class="field-input" type="text" />
        </div>
        <div class="field">
          <label for="add-book-year">Year published · optional</label>
          <input
            id="add-book-year"
            v-model="publishedYear"
            class="field-input"
            type="text"
            inputmode="numeric"
            :aria-invalid="yearError"
            aria-describedby="add-book-year-error"
          />
          <p v-if="yearError" id="add-book-year-error" class="error" role="alert">
            Year must be a whole number from {{ MIN_YEAR }} to {{ currentYear }}
          </p>
        </div>
      </div>

      <div class="row">
        <div class="field">
          <label for="add-book-pages">Pages · optional</label>
          <input
            id="add-book-pages"
            v-model="pageCount"
            class="field-input"
            type="text"
            inputmode="numeric"
            :aria-invalid="pagesError"
            aria-describedby="add-book-pages-error"
          />
          <p v-if="pagesError" id="add-book-pages-error" class="error" role="alert">
            Pages must be a whole number above 0
          </p>
        </div>
        <div class="field">
          <label for="add-book-isbn">ISBN-13 · optional</label>
          <input
            id="add-book-isbn"
            v-model="isbn13"
            class="field-input"
            type="text"
            inputmode="numeric"
            :aria-invalid="isbnInvalid || !!isbnError"
            aria-describedby="add-book-isbn-error"
          />
          <p v-if="isbnInvalid" id="add-book-isbn-error" class="error" role="alert">
            Enter a valid 13-digit ISBN, or leave it empty
          </p>
          <p v-else-if="isbnError" id="add-book-isbn-error" class="error" role="alert">
            {{ isbnError }}. Check the number, or leave it empty.
          </p>
        </div>
      </div>

      <div class="field">
        <label for="add-book-description">Description · optional</label>
        <textarea
          id="add-book-description"
          v-model="description"
          class="field-input textarea"
          rows="3"
        />
      </div>

      <div class="field">
        <span id="add-book-cover-label" class="label">Cover · optional</span>
        <div class="cover-row" aria-labelledby="add-book-cover-label" role="group">
          <ImagePicker v-model="cover" label="Choose a cover image" :disabled="busy" />
          <span v-if="!cover" class="muted hint">JPEG, PNG or WebP, up to 5 MB</span>
        </div>
        <p v-if="coverError" class="error" role="alert">{{ coverError }}</p>
      </div>

      <p v-if="error" class="error" role="alert">{{ error }}</p>

      <div class="actions">
        <button type="button" class="button-outline button-small" @click="emit('cancel')">
          Cancel
        </button>
        <button type="submit" class="button button-small" :disabled="busy">
          {{ uploading ? 'Uploading cover…' : saving ? 'Adding…' : 'Add to my library' }}
        </button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.intro {
  margin: var(--space-2) 0 var(--space-4);
}

.fields {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.field {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.field label,
.field .label {
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.cover-row {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}

.hint {
  font-size: var(--font-size-sm);
}

.row {
  display: flex;
  gap: var(--space-4);
}

.textarea {
  height: auto;
  padding: var(--space-2) var(--space-3);
  resize: vertical;
}

.error {
  margin: 0;
  color: var(--color-error);
  font-size: var(--font-size-sm);
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-3);
}

@media (max-width: 599px) {
  .row {
    flex-direction: column;
  }
}
</style>
