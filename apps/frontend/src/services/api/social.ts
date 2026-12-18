// Friends' activity (F-SOC-03), friends, profiles and friendships (F-PROF-02, F-SOC-02).
import type { GroupKind, GroupMember } from '@/types/groups';
import { initialsOf } from '@/utils/groups';
import type { ApiEarnedBadge, ApiStreak, ProfilePart } from './account';
import { JSON_HEADERS, apiFetch, ensureOk, getJson, id, sendJson } from './http';
import type { ApiLibraryItem } from './library';

/** What happened; `badge-earned` joins once badges exist. */
export type ApiActivityKind = 'review-added' | 'book-finished';

export interface ApiActivityEvent {
  id: string;
  kind: ApiActivityKind;
  occurredAt: string;
  actor: { id: string; username: string; displayName: string; photoUrl: string | null };
  book: { id: string; title: string; coverUrl: string | null };
  /** Stars, for `review-added` only. */
  rating: number | null;
}

export interface ApiActivityPage {
  events: ApiActivityEvent[];
  /** Pass back to load older events; null on the last page. */
  nextCursor: string | null;
}

/** My friends' latest events, newest first, a page at a time. */
export async function getFriendsActivity(cursor?: string | null): Promise<ApiActivityPage> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return getJson<ApiActivityPage>(`/me/activity${query}`, "Failed to load your friends' activity");
}

export interface ApiFriend {
  userId: string;
  displayName: string;
  username: string;
  /** Profile picture (F-PROF-01); null shows the initials. */
  photoUrl?: string | null;
}

export interface ApiGroupInvite {
  id: string;
  groupId: string;
  inviteeId: string;
  inviterId: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface ApiPendingInvite extends ApiGroupInvite {
  groupName: string;
  groupKind: GroupKind;
  inviterName: string;
}

export function mapApiFriend(friend: ApiFriend): GroupMember {
  return {
    id: friend.userId,
    name: friend.displayName,
    initials: initialsOf(friend.displayName),
    handle: friend.username,
    photoUrl: friend.photoUrl ?? null,
  };
}

/** The reader's accepted friends, with their name and username (F-SOC-01). */
export async function getFriendList(): Promise<ApiFriend[]> {
  return getJson<ApiFriend[]>('/me/friends', 'Failed to load friends');
}

export async function getFriends(): Promise<GroupMember[]> {
  const friends = await getFriendList();
  return friends.map(mapApiFriend);
}

/** A friend with a reading session running right now (F-SOC-04). */
export interface ApiFriendReadingNow {
  userId: string;
  displayName: string;
  username: string;
  photoUrl: string | null;
  book: { id: string; title: string; coverUrl: string | null };
  startedAt: string;
}

/** The reader's friends who are reading right now, most recent start first. */
export async function getFriendsReadingNow(): Promise<ApiFriendReadingNow[]> {
  return getJson<ApiFriendReadingNow[]>(
    '/me/friends/reading-now',
    'Failed to load friends reading now',
  );
}

export type FriendshipStatusWithViewer =
  'self' | 'none' | 'friends' | 'pending_sent' | 'pending_received';

export interface ApiUserProfile {
  id: string;
  username: string;
  displayName: string;
  photoUrl: string | null;
  bio: string | null;
  timezone: string;
  profileVisibility: 'public' | 'private';
  createdAt: string;
  isSelf: boolean;
  /** False only when every part of the profile is hidden from the viewer (#287). */
  isVisible: boolean;
  /** #287: the parts hidden from the viewer; their fields come back null or 0. */
  hiddenParts?: ProfilePart[];
  friendshipStatus: FriendshipStatusWithViewer;
  friendRequestId: string | null;
  /** The same streak as `GET /me/streak` (F-READ-04); null when the profile is hidden. */
  streak: ApiStreak | null;
  /** Books in progress and finished, without folders or tags (F-PROF-01); null when hidden. */
  books: ApiLibraryItem[] | null;
  /** #287: their friends (F-SOC-01); null when their friends list is hidden from me. */
  friends?: ApiFriend[] | null;
  /** Permanent awards only. Null when their stats are hidden from me (#287). */
  badges: ApiEarnedBadge[] | null;
  totalMinutes: number;
  sessionsCount: number;
}

export interface ApiFriendship {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  respondedAt: string | null;
}

export interface UserSearchResult {
  id: string;
  username: string;
  displayName: string;
  photoUrl: string | null;
  bio: string | null;
  profileVisibility: 'public' | 'private';
}

export async function getUserProfile(username: string): Promise<ApiUserProfile> {
  const clean = username.trim().replace(/^@/, '');
  return getJson<ApiUserProfile>(
    `/users/${encodeURIComponent(clean)}`,
    'Failed to load user profile',
  );
}

/** F-SOC-02, F-EXP-01: search readers by username or display name. */
export async function searchUsers(
  query: string,
  signal?: AbortSignal,
): Promise<UserSearchResult[]> {
  const clean = query.trim().replace(/^@/, '');
  if (!clean) return [];
  return getJson<UserSearchResult[]>(
    `/users?q=${encodeURIComponent(clean)}`,
    'Failed to search readers',
    { signal },
  );
}

export async function sendFriendRequest(targetUserId: string): Promise<ApiFriendship> {
  return sendJson<ApiFriendship>(
    'POST',
    '/friend-requests',
    { targetUserId },
    'Failed to send friend request',
  );
}

/** A pending request addressed to the reader, with who sent it. */
export interface ApiIncomingRequest extends ApiFriendship {
  requester: { displayName: string; username: string } | null;
}

export async function getFriendRequests(): Promise<ApiIncomingRequest[]> {
  return getJson<ApiIncomingRequest[]>('/me/friend-requests', 'Failed to load friend requests');
}

export async function acceptFriendRequest(friendRequestId: string): Promise<ApiFriendship> {
  return sendJson<ApiFriendship>(
    'POST',
    `/friend-requests/${id(friendRequestId)}/accept`,
    {},
    'Failed to accept friend request',
  );
}

export async function declineFriendRequest(friendRequestId: string): Promise<void> {
  await ensureOk(
    await apiFetch(`/friend-requests/${id(friendRequestId)}/decline`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: '{}',
    }),
    'Failed to decline friend request',
  );
}

export async function removeFriend(userId: string): Promise<void> {
  await ensureOk(
    await apiFetch(`/friends/${id(userId)}`, { method: 'DELETE' }),
    'Failed to remove friend',
  );
}
