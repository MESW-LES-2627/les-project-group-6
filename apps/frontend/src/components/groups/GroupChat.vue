<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

import MemberAvatar from '@/components/groups/MemberAvatar.vue';
import ImagePicker from '@/components/media/ImagePicker.vue';
import {
  deleteGroupMessage,
  editGroupMessage,
  getGroupMessages,
  requestChatUpload,
  sendGroupMessage,
  type ApiChatMessage,
} from '@/services/api';
import { uploadImage } from '@/services/image-upload';
import { connectChatSocket, type ChatSocket } from '@/services/chat-socket';
import type { ChatMessage, GroupMember } from '@/types/groups';

const props = defineProps<{
  messages: ChatMessage[];
  me: GroupMember;
  label: string;
  placeholder: string;
  /** When set, the chat is live: history from the API and new messages over the socket. */
  groupId?: string;
  /** Live chat: who the author ids belong to. */
  members?: GroupMember[];
  /** Live chat: admins may delete anyone's message. */
  isAdmin?: boolean;
}>();

const items = ref<ChatMessage[]>(props.groupId ? [] : [...props.messages]);
const draft = ref('');
/** #217: a picture to send with the next message (live chat only). */
const picture = ref<File | null>(null);
const error = ref('');
/** Id of the message whose three-dot menu is open, if any. */
const openMenuId = ref<string | null>(null);
/** The menu opens upward when the message is too close to the bottom of the chat. */
const menuUp = ref(false);
/** Id of the message being edited in place, if any. */
const editingId = ref<string | null>(null);
const editDraft = ref('');
const inputId = `chat-${props.label.replace(/\s+/g, '-').toLowerCase()}`;
let lastSeq = 0;
let socket: ChatSocket | null = null;

// The messages scroll inside the chat. New messages stay in view while the reader is at
// the bottom; if they scrolled up to read older ones, their position stays put and a
// button offers the jump back to the newest message.
const messagesEl = ref<HTMLElement | null>(null);
const atBottom = ref(true);
const hasNew = ref(false);
const BOTTOM_THRESHOLD = 24;

function nearBottom(el: HTMLElement): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_THRESHOLD;
}

function scrollToNewest() {
  const el = messagesEl.value;
  if (!el) return;
  el.scrollTop = el.scrollHeight;
  atBottom.value = true;
  hasNew.value = false;
}

function onScroll() {
  const el = messagesEl.value;
  if (!el) return;
  atBottom.value = nearBottom(el);
  if (atBottom.value) hasNew.value = false;
}

/** Scrolls after the DOM updates, but leaves a reader who scrolled up where they are. */
async function settleScroll(stick: boolean) {
  await nextTick();
  if (stick || atBottom.value) scrollToNewest();
  else hasNew.value = true;
}

function timeOf(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function authorOf(id: string): GroupMember {
  // The reader's own profile is always known, even if the member list is incomplete.
  if (id === props.me.id) return props.me;
  return (
    props.members?.find((m) => m.id === id) ?? {
      id,
      name: 'Former member',
      initials: '?',
      handle: '',
    }
  );
}

/** F-GRP-02: every message says who sent it, and the reader's own are marked "You". */
function isMine(message: ChatMessage): boolean {
  return message.author?.id === props.me.id;
}

function toItem(message: ApiChatMessage): ChatMessage {
  return {
    id: message.id,
    seq: message.seq,
    clientId: message.clientId ?? undefined,
    author: message.authorId ? authorOf(message.authorId) : undefined,
    text: message.body ?? 'Message deleted',
    time: timeOf(new Date(message.createdAt)),
    edited: message.editedAt !== null,
    deleted: message.body === null,
    imageUrl: message.body === null ? undefined : (message.imageUrl ?? undefined),
  };
}

/** Adds or replaces a message from the server; pushes and fetches may overlap. */
function upsert(message: ApiChatMessage, stick = false) {
  lastSeq = Math.max(lastSeq, message.seq);
  const item = toItem(message);
  const index = items.value.findIndex(
    (m) => m.id === message.id || (message.clientId !== null && m.clientId === message.clientId),
  );
  if (index >= 0) items.value[index] = item;
  else items.value.push(item);
  // Messages still being sent have no seq yet and stay at the bottom.
  items.value.sort((a, b) => (a.seq ?? Infinity) - (b.seq ?? Infinity));
  if (item.deleted && editingId.value === item.id) cancelEdit();
  void settleScroll(stick);
}

function markDeleted(id: string) {
  const item = items.value.find((m) => m.id === id);
  if (item) Object.assign(item, { deleted: true, text: 'Message deleted' });
  if (editingId.value === id) cancelEdit();
}

function closeMenu() {
  openMenuId.value = null;
  menuUp.value = false;
}

function onEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') return;
  closeMenu();
  editingId.value = null;
}

/** Fetches everything after the last message we have (all of the latest page at first). */
async function catchUp() {
  if (!props.groupId) return;
  try {
    const list = await getGroupMessages(props.groupId, lastSeq ? { after: lastSeq } : {});
    for (const message of list) upsert(message);
    error.value = '';
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Could not load messages';
  }
}

onMounted(() => {
  void settleScroll(true);
  document.addEventListener('click', closeMenu);
  document.addEventListener('keydown', onEscape);
  if (!props.groupId) return;
  void catchUp();
  socket = connectChatSocket(props.groupId, {
    onMessage: (message) => upsert(message),
    onEdited: (message) => upsert(message),
    onDeleted: (event) => markDeleted(event.id),
    onJoined: () => void catchUp(),
  });
});

onBeforeUnmount(() => {
  document.removeEventListener('click', closeMenu);
  document.removeEventListener('keydown', onEscape);
  socket?.close();
  for (const url of localPreviews.values()) URL.revokeObjectURL(url);
  localPreviews.clear();
});

/** Pictures waiting to be sent, by clientId, kept so a retry can upload them again. */
const pendingPictures = new Map<string, { file: File; path?: string }>();
/** Local previews of pictures being sent, revoked when the server's copy arrives. */
const localPreviews = new Map<string, string>();

function dropPreview(clientId: string | undefined) {
  if (!clientId) return;
  const url = localPreviews.get(clientId);
  if (url) URL.revokeObjectURL(url);
  localPreviews.delete(clientId);
}

async function deliver(item: ChatMessage) {
  item.pending = true;
  item.failed = false;
  const clientId = item.clientId!;
  try {
    const picture = pendingPictures.get(clientId);
    // Upload once: a retry after a failed send reuses the stored path.
    if (picture && !picture.path) {
      picture.path = await uploadImage(picture.file, (request) =>
        requestChatUpload(props.groupId!, request),
      );
    }
    const payload: { clientId: string; body: string; imagePath?: string } = {
      clientId,
      body: item.text,
    };
    if (picture?.path) payload.imagePath = picture.path;
    upsert(await sendGroupMessage(props.groupId!, payload));
    pendingPictures.delete(clientId);
    dropPreview(clientId);
  } catch (e) {
    item.pending = false;
    item.failed = true;
    error.value = e instanceof Error ? e.message : 'Could not send the message';
  }
}

function send() {
  const text = draft.value.trim();
  const file = props.groupId ? picture.value : null;
  if (!text && !file) return;
  draft.value = '';
  picture.value = null;

  if (!props.groupId) {
    items.value.push({
      id: `local-${items.value.length}`,
      author: props.me,
      text,
      time: timeOf(new Date()),
    });
    void settleScroll(true);
    return;
  }

  const clientId = crypto.randomUUID();
  let imageUrl: string | undefined;
  if (file) {
    pendingPictures.set(clientId, { file });
    imageUrl = URL.createObjectURL(file);
    localPreviews.set(clientId, imageUrl);
  }
  items.value.push({
    id: `pending-${clientId}`,
    clientId,
    author: props.me,
    text,
    time: timeOf(new Date()),
    imageUrl,
  });
  void settleScroll(true);
  void deliver(items.value[items.value.length - 1]!);
}

/** F-GRP-02: only the author edits, and only a stored message that is still there. */
function canEdit(message: ChatMessage): boolean {
  return Boolean(
    props.groupId &&
    message.author &&
    message.seq !== undefined &&
    !message.deleted &&
    message.author.id === props.me.id,
  );
}

function canDelete(message: ChatMessage): boolean {
  return Boolean(
    props.groupId &&
    message.author &&
    message.seq !== undefined &&
    !message.deleted &&
    (message.author.id === props.me.id || props.isAdmin),
  );
}

/** The three-dot menu appears when there is at least one action to offer. */
function canAct(message: ChatMessage): boolean {
  return canEdit(message) || canDelete(message);
}

function toggleMenu(id: string, event: MouseEvent) {
  if (openMenuId.value === id) {
    closeMenu();
    return;
  }
  openMenuId.value = id;
  // The chat clips anything outside its scroll box: open upward when the menu would
  // otherwise run past the bottom edge, and downward when there is room below.
  const button = event.currentTarget as HTMLElement | null;
  const container = messagesEl.value;
  const roomBelow =
    button && container
      ? container.getBoundingClientRect().bottom - button.getBoundingClientRect().bottom
      : 0;
  menuUp.value = roomBelow < 110;
}

function startEdit(message: ChatMessage) {
  editingId.value = message.id;
  editDraft.value = message.text;
  closeMenu();
}

function cancelEdit() {
  editingId.value = null;
  editDraft.value = '';
}

async function saveEdit(message: ChatMessage) {
  const text = editDraft.value.trim();
  // A picture message may lose its caption; a text message needs some text.
  if (!text && !message.imageUrl) return;
  try {
    upsert(await editGroupMessage(props.groupId!, message.id, text));
    editingId.value = null;
    error.value = '';
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Could not edit the message';
  }
}

async function remove(message: ChatMessage) {
  closeMenu();
  try {
    await deleteGroupMessage(props.groupId!, message.id);
    markDeleted(message.id);
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Could not delete the message';
  }
}
</script>

<template>
  <div class="chat">
    <div class="messages-wrap">
      <ul
        ref="messagesEl"
        class="messages"
        aria-live="polite"
        aria-label="Conversation"
        tabindex="0"
        @scroll.passive="onScroll"
      >
        <li v-for="message in items" :key="message.id">
          <p v-if="!message.author" class="system">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M5 21V4h11l-1.5 4L16 12H5" />
            </svg>
            <span>System · {{ message.text }}</span>
          </p>
          <div v-else :class="['message', { mine: isMine(message) }]">
            <MemberAvatar :initials="message.author.initials" />
            <div class="body">
              <p class="author">
                <span class="name">{{ message.author.name }}</span>
                <span v-if="isMine(message)" class="you">You</span>
                <span class="time">{{ message.time }}</span>
                <span v-if="message.edited && !message.deleted" class="edited">edited</span>
                <span v-if="message.tag" class="tag">{{ message.tag }}</span>
                <span v-if="canAct(message)" class="menu-wrap" @click.stop>
                  <button
                    type="button"
                    class="menu-button"
                    aria-label="Message actions"
                    aria-haspopup="menu"
                    :aria-expanded="openMenuId === message.id"
                    @click="toggleMenu(message.id, $event)"
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <circle cx="5" cy="12" r="1.8" />
                      <circle cx="12" cy="12" r="1.8" />
                      <circle cx="19" cy="12" r="1.8" />
                    </svg>
                  </button>
                  <span
                    v-if="openMenuId === message.id"
                    :class="['menu', { up: menuUp }]"
                    role="menu"
                  >
                    <button
                      v-if="canEdit(message)"
                      type="button"
                      role="menuitem"
                      class="menu-item"
                      @click="startEdit(message)"
                    >
                      Edit
                    </button>
                    <button
                      v-if="canDelete(message)"
                      type="button"
                      role="menuitem"
                      class="menu-item danger"
                      @click="remove(message)"
                    >
                      Delete
                    </button>
                  </span>
                </span>
              </p>
              <form
                v-if="editingId === message.id"
                class="edit-form"
                @submit.prevent="saveEdit(message)"
              >
                <input
                  v-model="editDraft"
                  class="field-input"
                  type="text"
                  aria-label="Edit message"
                />
                <button
                  type="submit"
                  class="button"
                  :disabled="!editDraft.trim() && !message.imageUrl"
                >
                  Save
                </button>
                <button type="button" class="link" @click="cancelEdit">Cancel</button>
              </form>
              <p
                v-else-if="message.text || message.deleted"
                :class="['text', { deleted: message.deleted }]"
              >
                {{ message.text }}
              </p>
              <a
                v-if="message.imageUrl && !message.deleted"
                class="picture"
                :href="message.imageUrl"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open the picture in a new tab"
              >
                <img :src="message.imageUrl" alt="Picture shared in the chat" loading="lazy" />
              </a>
              <p v-if="message.pending || message.failed" class="status">
                <span v-if="message.pending">Sending…</span>
                <template v-if="message.failed">
                  <span>Not sent.</span>
                  <button type="button" class="link" @click="deliver(message)">Retry</button>
                </template>
              </p>
            </div>
          </div>
        </li>
      </ul>

      <button v-if="hasNew" type="button" class="new-messages" @click="scrollToNewest">
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12l7 7 7-7" />
        </svg>
        New messages
      </button>
    </div>

    <p v-if="error" class="error" role="alert">{{ error }}</p>

    <form class="composer" @submit.prevent="send">
      <label :for="inputId" class="sr-only">{{ label }}</label>
      <input
        :id="inputId"
        v-model="draft"
        class="field-input"
        type="text"
        :placeholder="placeholder"
      />
      <ImagePicker v-if="groupId" v-model="picture" label="Attach a picture" />
      <button type="submit" class="button send">Send</button>
    </form>
  </div>
</template>

<style scoped>
.messages-wrap {
  position: relative;
}

/* The conversation scrolls inside the chat instead of stretching the page. */
.messages {
  display: flex;
  flex-direction: column;
  gap: 22px;
  max-height: min(50vh, 38rem);
  margin: 0;
  padding: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
  scrollbar-gutter: stable;
}

.messages:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.new-messages {
  position: absolute;
  bottom: var(--space-3);
  left: 50%;
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface);
  box-shadow: var(--shadow-menu);
  color: var(--color-primary);
  font-size: var(--font-size-sm);
  font-weight: 600;
  cursor: pointer;
  transform: translateX(-50%);
}

.new-messages:hover {
  background: var(--color-surface-hover);
}

.system {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.system svg {
  flex-shrink: 0;
}

.message {
  display: flex;
  gap: 14px;
}

.body {
  min-width: 0;
}

.author,
.text {
  margin: 0;
}

.author {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
  align-items: baseline;
  font-size: var(--font-size-sm);
}

.name {
  font-weight: 600;
}

/* F-GRP-02: the reader's own messages are tinted and carry a "You" pill. */
.message.mine .body {
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: var(--color-surface-muted);
}

.message.mine .name {
  color: var(--color-primary);
}

.you {
  padding: 1px 8px;
  border-radius: var(--radius-sm);
  background: var(--color-accent);
  color: var(--color-dark-brown);
  font-size: var(--font-size-caption);
  font-weight: 600;
  line-height: 1.4;
}

.time {
  color: var(--color-text-muted);
}

.tag {
  padding: 1px 8px;
  border-radius: var(--radius-sm);
  background: var(--color-surface-muted);
  color: var(--color-text-muted);
  font-size: var(--font-size-caption);
}

.edited {
  color: var(--color-text-muted);
  font-size: var(--font-size-caption);
}

/* The three-dot menu stays out of the way until the reader points at the message. */
.menu-wrap {
  position: relative;
  margin-left: auto;
}

.menu-button {
  display: inline-flex;
  padding: 2px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  opacity: 0;
}

.message:hover .menu-button,
.menu-button:focus-visible,
.menu-button[aria-expanded='true'] {
  opacity: 1;
}

/* There is no hover on a touch screen, so the menu must be visible to be found. */
@media (hover: none) {
  .menu-button {
    opacity: 1;
  }
}

.menu-button:hover {
  background: var(--color-surface-hover);
}

.menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 20;
  display: flex;
  min-width: 8rem;
  flex-direction: column;
  padding: var(--space-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  box-shadow: var(--shadow-menu);
}

.menu-item {
  padding: var(--space-2) var(--space-3);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text);
  font-size: var(--font-size-sm);
  text-align: left;
  cursor: pointer;
}

.menu-item:hover,
.menu-item:focus-visible {
  background: var(--color-surface-hover);
}

.menu-item.danger {
  color: var(--color-error);
}

/* Near the bottom of the scroll box there is no room below, so the menu flips up. */
.menu.up {
  top: auto;
  bottom: calc(100% + 4px);
}

.edit-form {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  margin-top: var(--space-1);
}

.text {
  max-width: 62ch;
  margin-top: 2px;
}

.picture {
  display: inline-block;
  margin-top: var(--space-1);
}

.picture img {
  display: block;
  max-width: min(100%, 18rem);
  max-height: 18rem;
  border-radius: var(--radius-md);
  object-fit: cover;
}

.text.deleted {
  color: var(--color-text-muted);
  font-style: italic;
}

.status {
  display: flex;
  gap: var(--space-3);
  margin: var(--space-1) 0 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}

.link {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-primary);
  font-size: inherit;
  cursor: pointer;
}

.link:hover {
  text-decoration: underline;
}

.error {
  margin: var(--space-4) 0 0;
  color: var(--color-error);
  font-size: var(--font-size-xs);
}

.composer {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-top: 28px;
}

.composer .field-input {
  flex: 1;
  min-width: 0;
}

.send {
  flex: none;
}
</style>
