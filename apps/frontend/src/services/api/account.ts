// The signed-in reader's profile (F-AUTH-01).
import { JSON_HEADERS, apiFetch, ensureOk, getJson, sendJson } from './http';

/** The parts of a profile a reader can show or hide (#287, F-PROF-02). */
export type ProfilePart = 'books' | 'stats' | 'reviews' | 'activity' | 'readingNow' | 'friendsList';

/** Who can see a part: only the reader, their friends, or every reader. */
export type Audience = 'only_me' | 'friends' | 'everyone';

/** One audience per part, as `GET /me` returns it. */
export type ApiVisibility = Record<ProfilePart, Audience>;

export interface ApiMe {
  id: string;
  email: string;
  username: string;
  displayName: string;
  bio?: string | null;
  timezone: string;
  photoUrl: string | null;
  profileVisibility: string;
  /** #287: who can see each part of the profile. */
  visibility?: ApiVisibility;
  /** #180: may open the moderation queue. */
  isPlatformAdmin?: boolean;
  createdAt: string;
  streakType?: string;
  /** Live streak: 0 once a whole day was missed (F-READ-04). */
  currentStreak?: number;
  longestStreak?: number;
  /** Today already counts for the streak. */
  readToday?: boolean;
}

export interface ApiStreakDay {
  date: string;
  read: boolean;
}

export interface ApiStreak {
  current: number;
  longest: number;
  /** Today already counts for the streak. */
  readToday: boolean;
  /** Last day (YYYY-MM-DD, reader's timezone) that counted, or null before the first one. */
  lastReadDate: string | null;
  streakType: string;
  freezesLeft: number;
  days: ApiStreakDay[];
}

export interface ApiEarnedBadge {
  id: string;
  name: string;
  description: string;
  earnedAt: string;
  icon?: string;
  /** Image data supplied only for an unlocked badge with an icon. */
  iconUrl?: string;
}

export interface ApiBadgeProgress extends Omit<ApiEarnedBadge, 'earnedAt'> {
  earnedAt: string | null;
  progress: number;
  target: number;
  unit: 'books' | 'days' | 'minutes' | 'sessions';
}

export interface ApiSecretBadgePlaceholder {
  /** The opaque slot identifier supplied by the API. */
  id: string;
  name: '???';
  earnedAt: null;
}

export type ApiBadgeCatalogueEntry = ApiBadgeProgress | ApiSecretBadgePlaceholder;

export interface CreateProfilePayload {
  username: string;
  displayName: string;
  timezone: string;
}

/** The reader's profile; rejects with ApiError code `PROFILE_REQUIRED` before sign-up is finished. */
export async function getMe(): Promise<ApiMe> {
  const response = await ensureOk(await apiFetch('/me'), 'Failed to load your profile');
  return response.json() as Promise<ApiMe>;
}

/** The reader's live streak statistics and 28-day reading calendar grid. */
export async function getStreak(): Promise<ApiStreak> {
  const response = await ensureOk(await apiFetch('/me/streak'), 'Failed to load your streak');
  return response.json() as Promise<ApiStreak>;
}

/** The signed-in reader's badge catalogue, including live progress (F-GAM-01). */
export function getBadges(): Promise<ApiBadgeCatalogueEntry[]> {
  return getJson<ApiBadgeCatalogueEntry[]>('/me/badges', 'Failed to load your badges');
}

/** What the reader can change on their own profile (F-PROF-01). */
export interface UpdateMePayload {
  displayName?: string;
  timezone?: string;
  /** Up to 160 characters; an empty bio clears it. */
  bio?: string | null;
  /** Private: only friends see the profile and reviews (F-PROF-02). */
  profileVisibility?: 'public' | 'private';
  /** #287: only the parts to change; the others keep their audience. */
  visibility?: Partial<ApiVisibility>;
}

export async function updateMe(payload: UpdateMePayload): Promise<ApiMe> {
  return sendJson<ApiMe>('PATCH', '/me', payload, 'Failed to save your profile');
}

/** Creates the `users` row for the signed-in Supabase account. */
export async function createMe(payload: CreateProfilePayload): Promise<ApiMe> {
  const response = await ensureOk(
    await apiFetch('/me', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) }),
    'Failed to create your profile',
  );
  return response.json() as Promise<ApiMe>;
}

/** Public check used by the sign-up form before the account is created. */
export async function isUsernameAvailable(username: string): Promise<boolean> {
  const response = await ensureOk(
    await apiFetch(`/usernames/${encodeURIComponent(username)}/availability`),
    'Failed to check the username',
  );
  const body = (await response.json()) as { available?: unknown };
  return body.available === true;
}
