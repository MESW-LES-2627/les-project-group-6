<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import PageSkeleton from '@/components/layout/PageSkeleton.vue';
import BadgeAchievements from '@/components/profile/BadgeAchievements.vue';
import ProfileBookplate from '@/components/profile/ProfileBookplate.vue';
import ProfileEditor from '@/components/profile/ProfileEditor.vue';
import ChallengesSummary from '@/components/profile/ChallengesSummary.vue';
import ChapterLevel from '@/components/profile/ChapterLevel.vue';
import CoverGrid from '@/components/profile/CoverGrid.vue';
import CurrentlyReading from '@/components/profile/CurrentlyReading.vue';
import FolderList from '@/components/profile/FolderList.vue';
import FriendsList from '@/components/profile/FriendsList.vue';
import RecapCard from '@/components/profile/RecapCard.vue';
import ReadingTime from '@/components/profile/ReadingTime.vue';
import BookShelf from '@/components/profile/BookShelf.vue';
import ReviewList from '@/components/profile/ReviewList.vue';
import ReadingGoals from '@/components/profile/ReadingGoals.vue';
import ReadingStreak from '@/components/profile/ReadingStreak.vue';
import { mockProfile } from '@/mocks/profile';
import {
  getBadges,
  getChallengeGroup,
  getLibraryFolders,
  getMe,
  getReadingStats,
  getRecap,
  getRecaps,
  getStreak,
  getUserGroups,
  getUserLibrary,
  getUserProfile,
  getUserReviews,
  updateMe,
  type ApiBadgeCatalogueEntry,
  type ApiLibraryItem,
  type ApiProfileReview,
  type ApiReadingStats,
  type ApiRecap,
  type ApiStreak,
} from '@/services/api';
import { session } from '@/stores/session';
import type { FolderSummary } from '@/types/library';
import type { ProfileUser, ReadingTimeStats, Streak } from '@/types/profile';
import {
  currentlyReadingFrom,
  foldersFrom,
  recentlyAddedFrom,
  shelfFrom,
  toProfileUser,
  wonChallenge,
} from '@/utils/profile';

// The reader, their books, shelf, folders, streak, reading statistics and reviews come from the
// API. The user, streak and reading statistics never fall back to mock data: a failed request
// shows an empty state and an error. Challenges won are counted from the reader's finished
// challenges, and the recaps are the newest month and year that are over (F-RET-01). The
// chapter is not built yet and still comes from src/mocks/profile.ts.
const user = ref<ProfileUser | null>(null);
/** F-PROF-01: the picture and bio editor, opened from the bookplate. */
const editing = ref(false);

function onPhoto(url: string | null) {
  if (user.value) user.value = { ...user.value, photoUrl: url };
  session.updateMe({ photoUrl: url });
}

function onBio(bio: string | null) {
  if (user.value) user.value = { ...user.value, bio: bio ?? undefined };
  session.updateMe({ bio });
  // Saving the bio finishes the edit, so the editor closes.
  editing.value = false;
}
/** True until the first load of the reader, stats, library and folders settles. */
const loading = ref(true);
const library = ref<ApiLibraryItem[]>([]);
const folderSummaries = ref<FolderSummary[]>([]);
const streakData = ref<ApiStreak | null>(null);
const readingStats = ref<ApiReadingStats | null>(null);
const badges = ref<ApiBadgeCatalogueEntry[] | null>(null);
// F-LIB-02: my rated books. `null` (hidden) when the API cannot be reached or refuses.
const reviews = ref<ApiProfileReview[] | null>(null);
// #124: finished challenges where the reader holds the top score (ties count for everyone).
const challengesWon = ref(0);
// F-RET-01: the newest monthly and yearly recaps; null before the first one or when it
// could not be loaded.
const recap = ref<ApiRecap | null>(null);
const yearRecap = ref<ApiRecap | null>(null);
// F-PROF-02: the reader switches their profile between public and private.
const savingPrivacy = ref(false);
const privacyError = ref<string | null>(null);

async function changePrivacy(visibility: 'public' | 'private') {
  if (!user.value) return;
  savingPrivacy.value = true;
  privacyError.value = null;
  try {
    const me = await updateMe({ profileVisibility: visibility });
    user.value = {
      ...user.value,
      privacy: me.profileVisibility === 'public' ? 'public' : 'private',
    };
  } catch {
    privacyError.value = 'We could not change who sees your profile. Try again.';
  } finally {
    savingPrivacy.value = false;
  }
}

const loadFailed = ref<{ user: boolean; streak: boolean; readingTime: boolean }>({
  user: false,
  streak: false,
  readingTime: false,
});

const EMPTY_READING_TIME: ReadingTimeStats = {
  countedMinutes: 0,
  sessionsCount: 0,
  importedHours: 0,
};

const currentlyReading = computed(() => currentlyReadingFrom(library.value));
const shelf = computed(() => shelfFrom(library.value));
const recentlyAdded = computed(() => recentlyAddedFrom(library.value));
const folders = computed(() => foldersFrom(folderSummaries.value, library.value));

// null once loading is over means the request failed: the component says so.
const streak = computed<Streak | null>(() => {
  if (!streakData.value) return null;
  const { days, current, longest, readToday, freezesLeft } = streakData.value;
  return { days, current, longest, readToday, freezesLeft };
});

const readingTime = computed<ReadingTimeStats>(() => {
  if (!readingStats.value) return EMPTY_READING_TIME;
  const { totalMinutes, sessionsCount } = readingStats.value;
  return { ...EMPTY_READING_TIME, countedMinutes: totalMinutes, sessionsCount };
});

const loadError = computed(() => {
  const failed = loadFailed.value;
  if (failed.user) return 'We could not load your profile. Refresh the page to try again.';
  if (failed.streak || failed.readingTime) {
    return 'Some of your reading stats could not be loaded. Refresh the page to try again.';
  }
  return null;
});

async function loadUser() {
  try {
    const me = await getMe();
    const [profile, mine] = await Promise.all([
      getUserProfile(me.username).catch(() => null),
      getUserReviews(me.id).catch(() => null),
    ]);
    user.value = toProfileUser(me, profile?.bio ?? null);
    reviews.value = mine;
    void loadChallengesWon(me.id);
  } catch {
    loadFailed.value.user = true;
  }
}

// A failed request leaves the count at zero.
async function loadChallengesWon(userId: string) {
  try {
    const finished = (await getUserGroups()).filter((g) => g.status === 'completed');
    const details = await Promise.all(finished.map((g) => getChallengeGroup(g.id)));
    challengesWon.value = details.filter((g) => wonChallenge(g, userId)).length;
  } catch {
    challengesWon.value = 0;
  }
}

async function loadStreak() {
  try {
    streakData.value = await getStreak();
  } catch {
    loadFailed.value.streak = true;
  }
}

async function loadReadingStats() {
  try {
    readingStats.value = await getReadingStats();
  } catch {
    loadFailed.value.readingTime = true;
  }
}

async function loadBadges() {
  badges.value = await getBadges().catch(() => null);
}

// A failed request leaves the monthly card on its empty state and hides the yearly one.
async function loadRecap() {
  try {
    const { monthly, yearly } = await getRecaps();
    const [month, year] = await Promise.all([
      monthly[0] ? getRecap(monthly[0].period) : null,
      yearly[0] ? getRecap(yearly[0].period).catch(() => null) : null,
    ]);
    recap.value = month;
    yearRecap.value = year;
  } catch {
    recap.value = null;
    yearRecap.value = null;
  }
}

// The library and folders keep their empty states when their requests fail.
async function loadLibrary() {
  const [items, folderList] = await Promise.all([
    getUserLibrary().catch(() => []),
    getLibraryFolders().catch(() => []),
  ]);
  library.value = items;
  folderSummaries.value = folderList;
}

onMounted(async () => {
  try {
    await Promise.all([
      loadUser(),
      loadStreak(),
      loadReadingStats(),
      loadLibrary(),
      loadBadges(),
      loadRecap(),
    ]);
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <main class="profile">
    <PageSkeleton v-if="loading" variant="profile" label="Loading your profile…" />

    <template v-else>
      <ProfileBookplate
        v-if="user"
        :user="user"
        :saving-privacy="savingPrivacy"
        @edit="editing = !editing"
        @change-privacy="changePrivacy"
      />

      <div class="page-column">
        <ProfileEditor
          v-if="editing && user"
          :name="user.name"
          :initials="user.initials"
          :photo-url="user.photoUrl ?? null"
          :bio="user.bio ?? null"
          @photo="onPhoto"
          @bio="onBio"
        />
        <p v-if="loadError" class="load-error" role="alert">{{ loadError }}</p>
        <p v-if="privacyError" class="load-error" role="alert">{{ privacyError }}</p>
        <CurrentlyReading :items="currentlyReading" />

        <div class="columns">
          <div class="column">
            <BookShelf class="divided" :spines="shelf" />
            <CoverGrid :books="recentlyAdded" />
          </div>
          <div class="column">
            <ChapterLevel class="divided" :chapter="mockProfile.chapter" />
            <ReadingStreak class="divided" :streak="streak" />
            <ReadingTime
              class="divided"
              :stats="readingTime"
              :reading-speed="readingStats?.readingSpeed ?? null"
            />
            <ChallengesSummary :won="challengesWon" />
          </div>
        </div>

        <BadgeAchievements :badges="badges" />
        <FolderList class="top-rule" :folders="folders" />
        <ReviewList v-if="reviews" class="top-rule" :reviews="reviews" />
        <FriendsList class="top-rule" />
        <RecapCard class="top-rule" :recap="recap" />
        <RecapCard v-if="yearRecap" class="top-rule" :recap="yearRecap" :show-all="false" />
        <ReadingGoals class="top-rule" />
      </div>
    </template>
  </main>
</template>

<style scoped>
/* The bookplate runs edge to edge, so drop the default main padding */
.profile {
  padding: 0;
}

.load-error {
  margin: var(--space-4) 0;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-error);
  border-radius: var(--radius-control);
  color: var(--color-error);
}

/* The profile name and section titles use Inter; book titles (h3) keep Lora */
.profile :deep(:is(h1, h2)) {
  font-family: var(--font-body);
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

.divided {
  border-bottom: 1px solid var(--color-border);
}

.top-rule {
  border-top: 1px solid var(--color-border);
}

@media (max-width: 899px) {
  .columns {
    grid-template-columns: minmax(0, 1fr);
  }

  /* Stacked, the left column needs a rule before the right one starts */
  .column:first-child {
    border-bottom: 1px solid var(--color-border);
  }
}
</style>
