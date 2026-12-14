<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';

import FriendActivity from '@/components/home/FriendActivity.vue';
import FriendsReadingNow from '@/components/home/FriendsReadingNow.vue';
import PageSkeleton from '@/components/layout/PageSkeleton.vue';
import BookCoverImage from '@/components/library/BookCoverImage.vue';
import SessionCard from '@/components/session/SessionCard.vue';
import { mockHome } from '@/mocks/home';
import {
  acceptFriendRequest,
  answerInvite,
  ApiError,
  declineFriendRequest,
  getActiveReadingSession,
  getBook,
  getChallengeGroup,
  getExplore,
  getFriendRequests,
  getPendingInvites,
  getStreak,
  getUserBookClubs,
  getUserGroups,
  getUserLibrary,
  type ApiLibraryItem,
  type ApiStreak,
  type ApiReadingSession,
} from '@/services/api';
import { session } from '@/stores/session';
import type {
  BedsideBook,
  ChallengeSummary,
  ClubSummary,
  HomeFriendRequest,
  HomeInvitation,
  HomeSession,
  TrendingBook,
} from '@/types/home';
import {
  firstNameOf,
  greetingFor,
  pickBedside,
  toChallengeSummary,
  toClubSummary,
  toFriendRequest,
  toHomeSession,
  toInvitation,
  toTrending,
} from '@/utils/home';

// Every section loads from the API on its own, so one failing request does not blank
// the page. Friends' activity (F-SOC-03) and "reading now" (F-SOC-04) load in their own
// components. The goals are not built yet and still come from src/mocks/home.ts.
const { goals } = mockHome;

// #148: the streak comes from GET /me/streak; a failure shows a short message instead.
const streak = ref<ApiStreak | null>(null);
const streakState = ref<'loading' | 'ready' | 'error'>('loading'); // same states as Load

const now = new Date();
const greeting = greetingFor(now);
const firstName = computed(() => firstNameOf(session.state.me?.displayName));
const dateLine = now.toLocaleDateString('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});

type Load = 'loading' | 'ready' | 'error';

const bedside = ref<BedsideBook | null>(null);
const activeSession = ref<ApiReadingSession | null>(null);
/** The running session's card (#226); null when no session is running. */
const sessionCard = ref<HomeSession | null>(null);
const libraryEmpty = ref(false);
const bedsideState = ref<Load>('loading');

const challenges = ref<ChallengeSummary[]>([]);
const clubs = ref<ClubSummary[]>([]);
const groupsState = ref<Load>('loading');

const friendRequests = ref<HomeFriendRequest[]>([]);
const invitations = ref<HomeInvitation[]>([]);
const message = ref('');
const route = useRoute();
const requestTarget = computed(() => {
  const id = route.query.friendRequest;
  return typeof id === 'string' ? id : null;
});
const requestsState = ref<Load>('loading');

const trending = ref<TrendingBook[]>([]);
const trendingState = ref<Load>('loading');

async function loadBedside() {
  try {
    const [library, active, myClubs] = await Promise.all([
      getUserLibrary(),
      getActiveReadingSession(),
      getUserBookClubs().catch(() => []),
    ]);
    activeSession.value = active;
    bedside.value = pickBedside(library, active, myClubs);
    libraryEmpty.value = library.length === 0;
    bedsideState.value = 'ready';
    if (active) void loadSessionCard(active, library);
  } catch {
    bedsideState.value = 'error';
  }
}

// A session can run on a book that is no longer on the shelf: fetch it then, and still
// show the card without details if that fails.
async function loadSessionCard(active: ApiReadingSession, library: ApiLibraryItem[]) {
  const shelved = library.find((item) => item.book.id === active.bookId)?.book;
  const book = shelved ?? (await getBook(active.bookId).catch(() => null));
  sessionCard.value = toHomeSession(active, book);
}

async function loadGroups() {
  try {
    const meId = session.state.me?.id ?? '';
    const [groups, myClubs] = await Promise.all([getUserGroups(), getUserBookClubs()]);
    const active = groups.filter((group) => group.status === 'active');
    const details = await Promise.all(active.map((group) => getChallengeGroup(group.id)));
    challenges.value = details.map((detail) => toChallengeSummary(detail, meId, now));
    clubs.value = myClubs
      .filter((club) => club.round.outcome === 'active')
      .map((club) => toClubSummary(club));
    groupsState.value = 'ready';
  } catch {
    groupsState.value = 'error';
  }
}

watch(
  requestTarget,
  async (id, _previous, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    requestsState.value = 'loading';
    message.value = '';
    try {
      const requests = await getFriendRequests();
      if (!current) return;
      friendRequests.value = requests.map(toFriendRequest);
      requestsState.value = 'ready';
    } catch {
      if (!current) return;
      friendRequests.value = [];
      requestsState.value = 'error';
    }
    if (id) {
      await nextTick();
      if (current)
        (
          document.getElementById(`friend-request-${id}`) ??
          document.getElementById('friend-request-status')
        )?.focus();
    }
  },
  { immediate: true },
);

async function loadInvitations() {
  invitations.value = (await getPendingInvites().catch(() => [])).map(toInvitation);
}

async function loadStreak() {
  try {
    streak.value = await getStreak();
    streakState.value = 'ready';
  } catch {
    streakState.value = 'error';
  }
}

async function loadTrending() {
  try {
    trending.value = toTrending(await getExplore());
    trendingState.value = 'ready';
  } catch {
    trendingState.value = 'error';
  }
}

onMounted(() => {
  void loadBedside();
  void loadGroups();
  void loadInvitations();
  void loadTrending();
  void loadStreak();
});

const bedsidePercent = computed(() =>
  bedside.value ? Math.round((bedside.value.currentPage / bedside.value.pages) * 100) : 0,
);
const pagesToGo = computed(() =>
  bedside.value ? Math.max(0, bedside.value.pages - bedside.value.currentPage) : 0,
);

const booksToGo = goals.booksGoal - goals.booksRead;
const minutesToGo = goals.minutesGoal - goals.minutesRead;
const goalBars = [
  {
    label: `${goals.booksRead} of ${goals.booksGoal} books`,
    percent: Math.round((goals.booksRead / goals.booksGoal) * 100),
  },
  {
    label: `${goals.minutesRead.toLocaleString('en-US')} of ${goals.minutesGoal.toLocaleString('en-US')} counted minutes`,
    percent: Math.round((goals.minutesRead / goals.minutesGoal) * 100),
  },
];

// The last seven days, oldest first, as the API marks them (reader's timezone).
const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const week = computed(() =>
  (streak.value?.days ?? []).slice(-7).map((d, i, all) => {
    const date = new Date(`${d.date}T12:00:00`);
    const isToday = i === all.length - 1;
    const name = date.toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    return {
      key: d.date,
      letter: WEEKDAY_LETTERS[date.getDay()],
      day: date.getDate(),
      read: d.read,
      isToday,
      label: `${name}, ${d.read ? 'read' : 'no reading'}${isToday ? ', today' : ''}`,
    };
  }),
);

const hasRequests = computed(() => friendRequests.value.length > 0 || invitations.value.length > 0);
const hasGroups = computed(() => challenges.value.length > 0 || clubs.value.length > 0);

async function respondToFriend(request: HomeFriendRequest, accept: boolean) {
  try {
    if (accept) await acceptFriendRequest(request.id);
    else await declineFriendRequest(request.id);
    friendRequests.value = friendRequests.value.filter((r) => r.id !== request.id);
    message.value = accept
      ? `You and ${request.name} are now friends.`
      : `You declined ${request.name}'s request.`;
  } catch (error) {
    if (error instanceof ApiError && [404, 409].includes(error.status)) {
      friendRequests.value = friendRequests.value.filter(({ id }) => id !== request.id);
      message.value = 'This friend request is no longer pending.';
    } else {
      message.value = (error as Error).message;
    }
  }
}

async function respondToInvite(invite: HomeInvitation, accept: boolean) {
  try {
    await answerInvite(invite.id, accept ? 'accept' : 'decline');
    invitations.value = invitations.value.filter((i) => i.id !== invite.id);
    message.value = accept ? `You joined ${invite.title}.` : `You declined ${invite.title}.`;
    if (accept) void loadGroups();
  } catch (error) {
    message.value = (error as Error).message;
  }
}
</script>

<template>
  <main class="page-column home">
    <header class="greeting">
      <h1>
        {{ greeting }}<template v-if="firstName">, {{ firstName }}</template
        >.
      </h1>
      <p class="greeting-line">{{ dateLine }}</p>
    </header>

    <SessionCard v-if="sessionCard" :session="sessionCard" />

    <section
      class="bedside"
      :aria-labelledby="bedsideState === 'loading' ? undefined : 'bedside-title'"
    >
      <template v-if="bedside">
        <RouterLink
          class="bedside-cover"
          :to="`/library/${bedside.id}`"
          tabindex="-1"
          aria-hidden="true"
        >
          <BookCoverImage :src="bedside.cover" :title="bedside.title" />
        </RouterLink>
        <div class="bedside-body">
          <h2 id="bedside-title" class="bedside-title">{{ bedside.title }}</h2>
          <p v-if="bedside.author || bedside.club" class="bedside-author">
            {{ bedside.author }}<template v-if="bedside.author && bedside.club"> · </template
            ><template v-if="bedside.club">reading with {{ bedside.club }}</template>
          </p>
          <div class="bedside-progress">
            <progress
              class="progress-bar"
              :value="bedside.currentPage"
              :max="bedside.pages"
              :aria-label="`${bedside.title} progress`"
            ></progress>
            <p class="progress-label">
              <span
                >Page {{ bedside.currentPage }} of {{ bedside.pages }} · {{ bedsidePercent }}%</span
              >
              <span class="muted">{{ pagesToGo }} pages to go</span>
            </p>
          </div>
          <div class="bedside-actions">
            <RouterLink class="button" :to="`/session/${activeSession?.bookId ?? bedside.id}`">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M8 5.5v13l10-6.5z" />
              </svg>
              {{ activeSession ? 'Continue session' : 'Start session' }}
            </RouterLink>
            <RouterLink class="text-link" :to="`/library/${bedside.id}`">Book details</RouterLink>
          </div>
        </div>
      </template>
      <div v-else-if="bedsideState === 'loading'" class="bedside-body bedside-loading">
        <PageSkeleton variant="detail" cover :rail="false" label="Finding your book…" />
      </div>
      <div v-else class="bedside-body">
        <h2 id="bedside-title" class="bedside-title">Nothing on your bedside yet</h2>
        <p v-if="bedsideState === 'error'" class="note" role="alert">
          We could not load your reading. Please refresh the page.
        </p>
        <template v-else>
          <p class="note">
            {{
              libraryEmpty
                ? 'Your library is empty. Add your first book to start a reading session.'
                : 'Start a book from your library and it will wait for you here.'
            }}
          </p>
          <div class="bedside-actions">
            <RouterLink class="button" :to="libraryEmpty ? '/explore' : '/library'">
              {{ libraryEmpty ? 'Explore books' : 'Open your library' }}
            </RouterLink>
          </div>
        </template>
      </div>

      <aside class="glance" aria-label="Your week and goals">
        <section aria-labelledby="week-title">
          <div class="section-heading">
            <h2 id="week-title" class="section-title">This week</h2>
            <span v-if="streak" class="section-meta">
              {{ streak.freezesLeft }} {{ streak.freezesLeft === 1 ? 'freeze' : 'freezes' }} left
            </span>
          </div>
          <p v-if="streakState === 'error'" class="note" role="alert">
            We could not load your streak.
          </p>
          <ol v-else-if="streak" class="week" aria-label="Reading days, last 7 days">
            <li v-for="day in week" :key="day.key">
              <span class="week-letter" aria-hidden="true">{{ day.letter }}</span>
              <span :class="['week-day', { read: day.read, today: day.isToday && day.read }]">
                <span aria-hidden="true">{{ day.day }}</span>
                <span class="sr-only">{{ day.label }}</span>
              </span>
            </li>
          </ol>
          <p v-if="streak" class="streak-line">
            <strong>{{ streak.current }} {{ streak.current === 1 ? 'day' : 'days' }}</strong> in a
            row
          </p>
        </section>

        <section class="goals-block" aria-labelledby="goals-title">
          <div class="section-heading">
            <h2 id="goals-title" class="section-title">Your {{ goals.year }} goals</h2>
            <a class="text-link" href="#">Edit</a>
          </div>
          <div class="goals">
            <div v-for="bar in goalBars" :key="bar.label">
              <p class="goal-label">
                <span>{{ bar.label }}</span>
                <span class="section-meta">{{ bar.percent }}%</span>
              </p>
              <progress
                class="progress-bar"
                :value="bar.percent"
                max="100"
                :aria-label="bar.label"
              ></progress>
            </div>
          </div>
          <p class="note">
            <template v-if="goals.onSchedule">On schedule · </template>{{ booksToGo }} books and
            {{ minutesToGo.toLocaleString('en-US') }} min to go.
          </p>
        </section>
      </aside>
    </section>

    <div class="columns">
      <div class="column">
        <section class="section ruled" aria-labelledby="groups-title">
          <div class="section-heading heading-gap">
            <h2 id="groups-title" class="section-title">Your groups</h2>
            <RouterLink class="text-link" to="/groups">All groups</RouterLink>
          </div>
          <Transition name="skeleton-swap" mode="out-in">
            <PageSkeleton
              v-if="groupsState === 'loading'"
              key="loading"
              variant="rows"
              :count="3"
              label="Loading your groups…"
            />
            <p v-else-if="groupsState === 'error'" key="error" class="note" role="alert">
              We could not load your groups. Please refresh the page.
            </p>
            <p v-else-if="!hasGroups" key="empty" class="note">
              No active challenges or book clubs.
              <RouterLink class="text-link" to="/groups/new">Create one</RouterLink>
            </p>
            <ul v-else key="list" class="group-list">
              <li
                v-for="challenge in challenges"
                :key="challenge.id"
                class="group-row clickable-card clickable-row"
              >
                <span class="rank-tile card-lift" aria-hidden="true">
                  {{ challenge.rank ? `#${challenge.rank}` : '—'
                  }}<span>of {{ challenge.readers }}</span>
                </span>
                <div class="group-body">
                  <div class="group-line">
                    <RouterLink class="group-name card-link" :to="`/groups/${challenge.id}`">
                      {{ challenge.name }}
                    </RouterLink>
                    <span class="section-meta">
                      {{ challenge.daysLeft }} {{ challenge.daysLeft === 1 ? 'day' : 'days' }} left
                    </span>
                  </div>
                  <p class="group-meta">Challenge · {{ challenge.score }}</p>
                  <progress
                    class="progress-bar"
                    :value="challenge.progress"
                    max="100"
                    aria-label="Challenge progress"
                  ></progress>
                </div>
              </li>
              <li
                v-for="club in clubs"
                :key="club.id"
                class="group-row clickable-card clickable-row"
              >
                <span class="small-cover card-lift" aria-hidden="true">
                  <BookCoverImage :src="club.cover" :title="club.bookTitle" />
                </span>
                <div class="group-body">
                  <div class="group-line">
                    <RouterLink class="group-name card-link" :to="`/groups/${club.id}`">
                      {{ club.name }} · {{ club.bookTitle }}
                    </RouterLink>
                    <span class="section-meta">deadline {{ club.deadline }}</span>
                  </div>
                  <p class="group-meta">
                    Book club · {{ club.finished }} of {{ club.total }} finished
                  </p>
                  <progress
                    class="progress-bar gold"
                    :value="club.total ? Math.round((club.finished / club.total) * 100) : 0"
                    max="100"
                    aria-label="Club members finished"
                  ></progress>
                </div>
              </li>
            </ul>
          </Transition>
        </section>

        <FriendActivity />
      </div>

      <aside class="column" aria-label="Your reading at a glance">
        <section :class="['section', { ruled: hasRequests }]" aria-labelledby="now-title">
          <h2 id="now-title" class="section-title heading-gap">Reading now</h2>
          <FriendsReadingNow />
        </section>

        <section
          v-if="hasRequests || requestTarget"
          class="section"
          aria-labelledby="waiting-title"
        >
          <h2 id="waiting-title" class="section-title heading-gap">Waiting for you</h2>
          <p
            v-if="
              requestTarget && !message && !friendRequests.some(({ id }) => id === requestTarget)
            "
            id="friend-request-status"
            tabindex="-1"
            role="status"
          >
            {{
              requestsState === 'loading'
                ? 'Loading the friend request…'
                : requestsState === 'error'
                  ? 'Could not load the friend request.'
                  : 'This friend request is no longer pending.'
            }}
          </p>
          <div class="requests">
            <div
              v-for="request in friendRequests"
              :key="request.id"
              :id="`friend-request-${request.id}`"
              tabindex="-1"
              :class="['request', { 'clickable-card clickable-row': request.username }]"
            >
              <p class="request-line">
                <RouterLink
                  v-if="request.username"
                  class="request-name card-link"
                  :to="{ name: 'user-profile', params: { username: request.username } }"
                  >{{ request.name }}</RouterLink
                >
                <strong v-else>{{ request.name }}</strong> wants to be friends
              </p>
              <div class="request-actions">
                <button
                  type="button"
                  class="button button-small card-action"
                  @click="respondToFriend(request, true)"
                >
                  Accept
                </button>
                <button
                  type="button"
                  class="button-outline card-action"
                  @click="respondToFriend(request, false)"
                >
                  Decline
                </button>
              </div>
            </div>
            <div v-for="invite in invitations" :key="invite.id">
              <p class="request-line">
                <strong>{{ invite.title }}</strong> · {{ invite.detail }}
              </p>
              <div class="request-actions">
                <button
                  type="button"
                  class="button button-small"
                  @click="respondToInvite(invite, true)"
                >
                  Accept
                </button>
                <button
                  type="button"
                  class="button-outline"
                  @click="respondToInvite(invite, false)"
                >
                  Decline
                </button>
              </div>
            </div>
          </div>
        </section>
        <p v-if="message" class="note status" role="status">{{ message }}</p>
      </aside>
    </div>

    <section class="section trending-section" aria-labelledby="trending-title">
      <div class="section-heading heading-gap">
        <!-- Not "this week": the e2e test finds the week strip's heading by "This week" -->
        <h2 id="trending-title" class="section-title">Trending now</h2>
        <RouterLink class="text-link" to="/explore">Explore</RouterLink>
      </div>
      <Transition name="skeleton-swap" mode="out-in">
        <PageSkeleton
          v-if="trendingState === 'loading'"
          key="loading"
          variant="cards"
          card="row"
          :count="4"
          label="Loading trending books…"
        />
        <p v-else-if="trendingState === 'error'" key="error" class="note" role="alert">
          We could not load what is trending.
        </p>
        <p v-else-if="!trending.length" key="empty" class="note">
          Nobody has started a book this week yet.
        </p>
        <ul v-else key="list" class="trending">
          <li v-for="book in trending" :key="book.id">
            <div class="trending-cover">
              <BookCoverImage :src="book.cover" :title="book.title" />
            </div>
            <div>
              <p class="trending-title">{{ book.title }}</p>
              <p class="note">{{ book.note }}</p>
            </div>
          </li>
        </ul>
      </Transition>
    </section>
  </main>
</template>

<style scoped>
.home {
  /* The app shell is a flex column; without a width the centred column shrinks to its content */
  width: 100%;
  padding-block: var(--space-12) 0;
}

.greeting h1 {
  margin: 0;
  font-family: var(--font-body);
  font-size: var(--font-size-2xl);
  font-weight: 600;
  letter-spacing: -0.015em;
}

.greeting-line {
  margin: var(--space-2) 0 0;
  color: var(--color-text-muted);
}

/* The book on the bedside table, with this week and the year's goals beside it */
.bedside {
  display: grid;
  grid-template-columns: 180px minmax(0, 1fr) minmax(0, 22rem);
  gap: var(--space-10);
  align-items: center;
  margin-top: var(--space-10);
  padding-bottom: var(--space-10);
  border-bottom: 1px solid var(--color-border);
}

.bedside-cover {
  display: block;
}

.bedside-body {
  min-width: 0;
}

/* While the book loads, the skeleton takes the cover and body columns. */
.bedside-loading {
  grid-column: 1 / 3;
}

.glance {
  display: flex;
  flex-direction: column;
  gap: var(--space-8);
  align-self: stretch;
  justify-content: center;
  padding-left: var(--space-10);
  border-left: 1px solid var(--color-border);
}

.week {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  margin: var(--space-4) 0 0;
  padding: 0;
  list-style: none;
  text-align: center;
}

.week li {
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: center;
}

.week-letter {
  color: var(--color-text-muted);
  font-size: var(--font-size-caption);
}

.week-day {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  color: var(--color-text-muted);
  font-size: var(--font-size-xs);
}

.week-day.read {
  background: var(--color-streak-read);
  color: var(--color-primary);
  font-weight: 600;
}

.week-day.today {
  background: var(--color-primary);
  color: var(--color-on-primary-strong);
}

.streak-line {
  margin: var(--space-3) 0 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.streak-line strong {
  color: var(--color-text);
  font-weight: 600;
}

.goals-block .goals {
  margin-top: var(--space-4);
}

.bedside-title {
  margin: 0;
  font-family: var(--font-heading);
  font-size: var(--font-size-2xl);
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: -0.015em;
}

.bedside-author {
  margin: var(--space-2) 0 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-md);
}

.bedside-progress {
  margin-top: var(--space-6);
}

.progress-label {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-4);
  justify-content: space-between;
  margin: var(--space-2) 0 0;
  font-size: var(--font-size-sm);
}

.bedside-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3) var(--space-6);
  align-items: center;
  margin-top: var(--space-6);
}

.bedside-actions .text-link {
  font-size: var(--font-size-base);
}

.last-session {
  margin: var(--space-4) 0 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.columns {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  column-gap: 64px;
}

.column {
  min-width: 0;
}

.section {
  padding: var(--space-10) 0 34px;
}

.ruled {
  border-bottom: 1px solid var(--color-border);
}

.heading-gap {
  margin-bottom: 22px;
}

.group-list {
  display: flex;
  flex-direction: column;
  gap: 28px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.group-row {
  display: flex;
  gap: 20px;
  align-items: center;
  margin: calc(-1 * var(--space-2)) calc(-1 * var(--space-3));
  padding: var(--space-2) var(--space-3);
}

.rank-tile {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 64px;
  aspect-ratio: 2 / 3;
  border: 1px solid var(--color-border);
  border-radius: 3px;
  background: var(--color-surface-muted);
  color: var(--color-primary);
  font-size: 1.375rem;
  font-weight: 600;
  line-height: 1;
  text-decoration: none;
}

.rank-tile span {
  margin-top: var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--font-size-2xs);
  font-weight: 400;
}

.small-cover {
  display: block;
  flex: none;
  width: 64px;
}

.group-body {
  flex: 1;
  min-width: 0;
}

.group-line {
  display: flex;
  flex-wrap: wrap;
  gap: 2px var(--space-3);
  align-items: baseline;
  justify-content: space-between;
}

.group-name {
  font-weight: 600;
  transition: color var(--duration-fast);
}

.group-meta {
  margin: 2px 0 var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.gold {
  color: var(--color-gold);
}

.gold::-webkit-progress-value {
  background: var(--color-gold);
}

.gold::-moz-progress-bar {
  background: var(--color-gold);
}

.note {
  margin: var(--space-4) 0 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.goals {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.goal-label {
  display: flex;
  justify-content: space-between;
  margin: 0 0 var(--space-2);
  font-size: var(--font-size-sm);
}

cite {
  font-family: var(--font-heading);
  font-style: italic;
}

.requests {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.request-line {
  margin: 0;
}

.request.clickable-card {
  margin: calc(-1 * var(--space-2)) calc(-1 * var(--space-3));
  padding: var(--space-2) var(--space-3);
}

.request-line strong,
.request-name {
  font-weight: 600;
  transition: color var(--duration-fast);
}

.request-actions {
  display: flex;
  gap: 10px;
  margin-top: 10px;
}

.status {
  margin-bottom: var(--space-6);
}

.trending-section {
  padding-bottom: 56px;
  border-top: 1px solid var(--color-border);
}

.trending {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--space-6) var(--space-10);
  margin: 0;
  padding: 0;
  list-style: none;
}

.trending li {
  display: flex;
  gap: var(--space-4);
  align-items: center;
}

.trending-cover {
  flex: none;
  width: 56px;
}

.trending-title {
  margin: 0;
  font-family: var(--font-heading);
  font-size: 1.0625rem;
  font-weight: 600;
}

.trending .note {
  margin-top: 2px;
}

@media (max-width: 899px) {
  .columns {
    grid-template-columns: minmax(0, 1fr);
  }

  .column:first-child .section:last-child {
    border-bottom: 1px solid var(--color-border);
  }

  .bedside {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-6);
  }

  .bedside-cover {
    width: 140px;
  }

  .bedside-loading {
    grid-column: auto;
  }

  .glance {
    padding-top: var(--space-6);
    padding-left: 0;
    border-top: 1px solid var(--color-border);
    border-left: 0;
  }
}
</style>
