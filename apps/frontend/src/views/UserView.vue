<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';

import PageSkeleton from '@/components/layout/PageSkeleton.vue';
import BadgeAchievements from '@/components/profile/BadgeAchievements.vue';
import BookShelf from '@/components/profile/BookShelf.vue';
import CurrentlyReading from '@/components/profile/CurrentlyReading.vue';
import FriendsList from '@/components/profile/FriendsList.vue';
import HiddenPart from '@/components/profile/HiddenPart.vue';
import ProfileBookplate from '@/components/profile/ProfileBookplate.vue';
import ReadingTime from '@/components/profile/ReadingTime.vue';
import ReviewList from '@/components/profile/ReviewList.vue';
import ReadingStreak from '@/components/profile/ReadingStreak.vue';
import {
  acceptFriendRequest,
  declineFriendRequest,
  getUserProfile,
  getUserReviews,
  removeFriend,
  sendFriendRequest,
  type ApiProfileReview,
  type ApiUserProfile,
  type ProfilePart,
} from '@/services/api';
import { session } from '@/stores/session';
import type { ProfileUser, ReadingTimeStats, Streak } from '@/types/profile';
import { currentlyReadingFrom, shelfFrom } from '@/utils/profile';

const props = defineProps<{ username: string }>();
const router = useRouter();

const profile = ref<ApiUserProfile | null>(null);
const reviews = ref<ApiProfileReview[] | null>(null);
/** My own ratings by book id, so a friend's review of a book I rated shows mine too. */
const myRatings = ref<Record<string, number>>({});
const isLoading = ref(true);
const errorMessage = ref<string | null>(null);
const isNotFound = ref(false);

const actionLoading = ref(false);
const actionError = ref<string | null>(null);

const initials = computed(() => {
  const name = profile.value?.displayName || profile.value?.username || '';
  const parts = name.trim().split(/\s+/);
  const first = parts[0];
  const second = parts[1];
  if (first && second && first[0] && second[0]) {
    return (first[0] + second[0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'U';
});

const profileUser = computed<ProfileUser | null>(() => {
  if (!profile.value) return null;
  return {
    name: profile.value.displayName,
    initials: initials.value,
    photoUrl: profile.value.photoUrl,
    handle: profile.value.username,
    memberSince: profile.value.createdAt.slice(0, 10),
    bio: profile.value.bio || undefined,
    genres: [],
    privacy: profile.value.profileVisibility === 'public' ? 'public' : 'private',
  };
});

const readingTimeStats = computed<ReadingTimeStats>(() => ({
  countedMinutes: profile.value?.totalMinutes ?? 0,
  sessionsCount: profile.value?.sessionsCount ?? 0,
  importedHours: 0,
}));

// #193: the reader's real streak and calendar, the same values their own Home shows.
const streak = computed<Streak | null>(() => {
  const s = profile.value?.streak;
  if (!s) return null;
  return {
    days: s.days,
    current: s.current,
    longest: s.longest,
    readToday: s.readToday,
    freezesLeft: s.freezesLeft,
  };
});

const currentlyReading = computed(() => currentlyReadingFrom(profile.value?.books ?? []));
const shelf = computed(() => shelfFrom(profile.value?.books ?? []));
const earnedBadges = computed(
  () => profile.value?.badges?.filter(({ earnedAt }) => earnedAt) ?? null,
);

/**
 * #287: the parts of the profile the reader keeps from me. An older answer without
 * `hiddenParts` falls back to all or nothing.
 */
const ALL_PARTS: ProfilePart[] = ['books', 'stats', 'reviews', 'friendsList'];
const hiddenParts = computed<Set<ProfilePart>>(() => {
  const p = profile.value;
  if (!p) return new Set();
  return new Set(p.hiddenParts ?? (p.isVisible ? [] : ALL_PARTS));
});
const shows = (part: ProfilePart) => !hiddenParts.value.has(part);

/** The line under a hidden part: a stranger is told how to see more. */
const hiddenMessage = (what: string) =>
  profile.value?.friendshipStatus === 'friends'
    ? `${streakReader.value.name} keeps their ${what} to themselves.`
    : `${streakReader.value.name} only shares their ${what} with friends.`;

const streakReader = computed(() => ({
  name: profile.value?.displayName.trim().split(/\s+/)[0] || profile.value?.username || '',
  isFriend: profile.value?.friendshipStatus === 'friends',
}));

async function loadProfile() {
  isLoading.value = true;
  errorMessage.value = null;
  isNotFound.value = false;
  reviews.value = null;

  try {
    const data = await getUserProfile(props.username);
    if (data.isSelf) {
      void router.replace({ name: 'profile' });
      return;
    }
    profile.value = data;
    if (data.isVisible && shows('reviews')) await loadReviews(data.id);
  } catch (err: unknown) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      (err as { status: number }).status === 404
    ) {
      isNotFound.value = true;
    } else {
      errorMessage.value = err instanceof Error ? err.message : 'Failed to load user profile';
    }
  } finally {
    isLoading.value = false;
  }
}

// Their reviews and, alongside, mine: a failed request leaves an empty list.
async function loadReviews(userId: string) {
  const meId = session.state.me?.id;
  const [theirs, mine] = await Promise.all([
    getUserReviews(userId).catch(() => []),
    meId ? getUserReviews(meId).catch(() => []) : Promise.resolve([]),
  ]);
  reviews.value = theirs;
  myRatings.value = Object.fromEntries(mine.map((r) => [r.book.id, r.rating]));
}

async function handleAddFriend() {
  if (!profile.value) return;
  actionLoading.value = true;
  actionError.value = null;
  try {
    const friendship = await sendFriendRequest(profile.value.id);
    profile.value.friendshipStatus = 'pending_sent';
    profile.value.friendRequestId = friendship.id;
  } catch (err: unknown) {
    actionError.value = err instanceof Error ? err.message : 'Failed to send friend request';
  } finally {
    actionLoading.value = false;
  }
}

async function handleAcceptFriend() {
  if (!profile.value?.friendRequestId) return;
  actionLoading.value = true;
  actionError.value = null;
  try {
    await acceptFriendRequest(profile.value.friendRequestId);
    profile.value.friendshipStatus = 'friends';
    profile.value.isVisible = true;
    // The hidden profile came without streak and reading time: load them now.
    try {
      profile.value = await getUserProfile(props.username);
    } catch {
      // Keep the accepted state; the streak says it could not be loaded.
    }
    if (shows('reviews')) await loadReviews(profile.value.id);
  } catch (err: unknown) {
    actionError.value = err instanceof Error ? err.message : 'Failed to accept friend request';
  } finally {
    actionLoading.value = false;
  }
}

async function handleDeclineFriend() {
  if (!profile.value?.friendRequestId) return;
  actionLoading.value = true;
  actionError.value = null;
  try {
    await declineFriendRequest(profile.value.friendRequestId);
    profile.value.friendshipStatus = 'none';
    profile.value.friendRequestId = null;
  } catch (err: unknown) {
    actionError.value = err instanceof Error ? err.message : 'Failed to decline friend request';
  } finally {
    actionLoading.value = false;
  }
}

async function handleRemoveFriend() {
  if (!profile.value) return;
  if (!window.confirm(`Remove ${profile.value.displayName} from your friends?`)) return;
  actionLoading.value = true;
  actionError.value = null;
  try {
    await removeFriend(profile.value.id);
    profile.value.friendshipStatus = 'none';
    profile.value.friendRequestId = null;
    // #287: what a stranger sees depends on each part, so ask the server again.
    try {
      profile.value = await getUserProfile(props.username);
    } catch {
      profile.value.isVisible = false;
      profile.value.hiddenParts = ALL_PARTS;
    }
    if (!profile.value.isVisible || !shows('reviews')) reviews.value = null;
  } catch (err: unknown) {
    actionError.value = err instanceof Error ? err.message : 'Failed to remove friend';
  } finally {
    actionLoading.value = false;
  }
}

watch(
  () => props.username,
  () => void loadProfile(),
);
onMounted(() => void loadProfile());
</script>

<template>
  <main class="user-profile">
    <PageSkeleton v-if="isLoading" variant="profile" label="Loading profile…" />

    <div v-else-if="isNotFound" class="state-container not-found-state">
      <h1 class="state-title">User not found</h1>
      <p class="muted">We couldn't find a reader with username @{{ username }}.</p>
      <RouterLink to="/explore" class="back-link">Search other readers and books</RouterLink>
    </div>

    <div v-else-if="errorMessage" class="state-container error-state">
      <h1 class="state-title">Unable to load profile</h1>
      <p class="error-text">{{ errorMessage }}</p>
      <button class="retry-button" @click="loadProfile">Try again</button>
    </div>

    <template v-else-if="profile && profileUser">
      <ProfileBookplate :user="profileUser" :is-self="false">
        <template #actions>
          <div class="friend-actions">
            <p v-if="actionError" class="action-error">{{ actionError }}</p>

            <button
              v-if="profile.friendshipStatus === 'none'"
              class="action-button primary"
              :disabled="actionLoading"
              @click="handleAddFriend"
            >
              Add friend
            </button>

            <span
              v-else-if="profile.friendshipStatus === 'pending_sent'"
              class="status-badge pending"
            >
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
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              Friend request sent
            </span>

            <div v-else-if="profile.friendshipStatus === 'pending_received'" class="button-group">
              <button
                class="action-button primary"
                :disabled="actionLoading"
                @click="handleAcceptFriend"
              >
                Accept request
              </button>
              <button
                class="action-button secondary"
                :disabled="actionLoading"
                @click="handleDeclineFriend"
              >
                Decline
              </button>
            </div>

            <div v-else-if="profile.friendshipStatus === 'friends'" class="friends-status">
              <span class="status-badge confirmed">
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
                  <path d="M20 6L9 17l-5-5" />
                </svg>
                Friends
              </span>
              <button
                class="remove-friend-button"
                :disabled="actionLoading"
                title="Remove friend"
                @click="handleRemoveFriend"
              >
                Remove
              </button>
            </div>
          </div>
        </template>
      </ProfileBookplate>

      <div v-if="!profile.isVisible" class="page-column">
        <div class="private-card" role="region" aria-label="Private Profile">
          <div class="private-icon" aria-hidden="true">
            <svg
              width="36"
              height="36"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </div>
          <h2 class="private-title">This profile is private</h2>
          <p class="private-message">
            <template v-if="profile.friendshipStatus === 'none'">
              Send a friend request to @{{ profile.username }} to see their reading streak, reading
              time, and reviews.
            </template>
            <template v-else-if="profile.friendshipStatus === 'pending_sent'">
              Your friend request is pending. When @{{ profile.username }} accepts it, you'll be
              able to see their reading activity.
            </template>
            <template v-else-if="profile.friendshipStatus === 'friends'">
              @{{ profile.username }} keeps their reading activity and reviews to themselves.
            </template>
            <template v-else>
              Only mutual friends can view this reader's reading activity and reviews.
            </template>
          </p>
        </div>
      </div>

      <div v-else class="page-column">
        <!-- #287: each part shows or hides on its own, following the reader's privacy. -->
        <CurrentlyReading
          v-if="shows('books')"
          :items="currentlyReading"
          :reader="streakReader.name"
        />

        <div class="columns">
          <!-- Stats first for screen readers and on a phone; on a wide page they sit on the right, like my profile. -->
          <aside class="column stats" :aria-label="`${streakReader.name}'s reading`">
            <template v-if="shows('stats')">
              <ReadingStreak class="divided" :streak="streak" :reader="streakReader" />
              <ReadingTime :stats="readingTimeStats" />
            </template>
            <HiddenPart
              v-else
              title="Reading stats"
              :message="hiddenMessage('reading time and streak')"
            />
          </aside>
          <div class="column books">
            <BookShelf
              v-if="shows('books')"
              class="divided"
              :spines="shelf"
              :empty-text="`${streakReader.name} hasn't finished a book yet`"
            />
            <HiddenPart
              v-else
              class="divided"
              title="Books"
              :message="hiddenMessage('books and shelves')"
            />
            <template v-if="shows('reviews')">
              <ReviewList
                v-if="reviews"
                :reviews="reviews"
                :my-ratings="myRatings"
                :empty-text="`${streakReader.name} hasn't reviewed a book yet. Rated books show up here.`"
              />
            </template>
            <HiddenPart v-else title="Reviews" :message="hiddenMessage('ratings and reviews')" />
          </div>
        </div>
        <!-- #287: badges belong to the reading stats, so they follow the same choice. -->
        <BadgeAchievements v-if="shows('stats') && earnedBadges" :badges="earnedBadges" />

        <!-- #287: their friends, when their friends list is shared with me. -->
        <FriendsList
          v-if="shows('friendsList') && profile.friends"
          :key="profile.id"
          class="top-rule"
          :of="streakReader.name"
          :friends="profile.friends"
        />
        <HiddenPart
          v-else-if="!shows('friendsList')"
          class="top-rule"
          title="Friends"
          :message="hiddenMessage('friends list')"
        />
      </div>
    </template>
  </main>
</template>

<style scoped>
.user-profile {
  padding: 0;
}

.user-profile :deep(:is(h1, h2)) {
  font-family: var(--font-body);
}

.state-container {
  max-width: 36rem;
  margin: var(--space-12) auto;
  padding: var(--space-8);
  text-align: center;
}

.state-title {
  font-family: var(--font-heading);
  font-size: var(--font-size-xl);
  color: var(--color-primary);
  margin-bottom: var(--space-2);
}

.error-text {
  color: var(--color-error);
  margin-bottom: var(--space-4);
}

.back-link,
.retry-button {
  display: inline-block;
  margin-top: var(--space-4);
  padding: 8px 16px;
  background: var(--color-primary);
  color: var(--color-on-primary);
  border-radius: var(--radius-sm);
  text-decoration: none;
  font-weight: 500;
  border: none;
  cursor: pointer;
}

.friend-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-end;
}

.action-error {
  margin: 0;
  font-size: var(--font-size-xs);
  color: #ffcccc;
}

.action-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: var(--control-height, 36px);
  padding: 0 1.25rem;
  border-radius: var(--radius-control, 6px);
  font-size: var(--font-size-base);
  font-weight: 600;
  cursor: pointer;
  border: none;
  transition: opacity var(--duration-fast, 150ms);
}

.action-button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.action-button.primary {
  background: var(--color-bg);
  color: var(--color-primary);
}

.action-button.primary:hover:not(:disabled) {
  background: var(--color-surface);
}

.action-button.secondary {
  background: transparent;
  color: var(--color-on-primary);
  border: 1px solid rgb(255 230 167 / 40%);
}

.action-button.secondary:hover:not(:disabled) {
  background: rgb(255 230 167 / 15%);
}

.button-group,
.friends-status {
  display: flex;
  gap: 8px;
  align-items: center;
}

.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 4px 12px;
  border-radius: var(--radius-control, 6px);
  background: rgb(255 230 167 / 15%);
  color: var(--color-on-primary);
  font-size: var(--font-size-sm);
  font-weight: 500;
}

.remove-friend-button {
  background: transparent;
  color: rgb(255 230 167 / 70%);
  border: none;
  font-size: var(--font-size-xs);
  cursor: pointer;
  text-decoration: underline;
  padding: 4px 6px;
}

.remove-friend-button:hover:not(:disabled) {
  color: var(--color-on-primary);
}

.private-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin: var(--space-12) auto;
  max-width: 32rem;
  padding: var(--space-12) var(--space-6);
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  border-radius: var(--radius-md);
}

.private-icon {
  margin-bottom: var(--space-4);
  color: var(--color-text-muted);
}

.private-title {
  margin: 0 0 var(--space-2);
  font-family: var(--font-heading);
  font-size: var(--font-size-lg);
  color: var(--color-text);
}

.private-message {
  margin: 0;
  font-size: var(--font-size-base);
  color: var(--color-text-muted);
  line-height: var(--line-height-body);
}

.columns {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  column-gap: 64px;
  border-top: 1px solid var(--color-border);
}

.column {
  min-width: 0;
}

/* Same split as my profile: books on the left, reading stats on the right. */
.books {
  grid-column: 1;
  grid-row: 1;
}

.stats {
  grid-column: 2;
  grid-row: 1;
}

.divided {
  border-bottom: 1px solid var(--color-border);
}

.top-rule {
  border-top: 1px solid var(--color-border);
}

@media (max-width: 899px) {
  .friend-actions {
    align-items: flex-start;
  }

  .columns {
    grid-template-columns: minmax(0, 1fr);
  }

  .books,
  .stats {
    grid-column: auto;
    grid-row: auto;
  }

  .stats {
    border-bottom: 1px solid var(--color-border);
  }
}
</style>
