// Image uploads (#217): a ticket from the API, then the file goes straight to Storage.
import { apiFetch, ensureOk, id, sendJson } from './http';

/** A one-time signed upload: where the file goes in Storage and the token that allows it. */
export interface UploadTicket {
  bucket: string;
  path: string;
  token: string;
}

/** The size and type of the image about to be uploaded. */
export interface UploadRequest {
  contentType: string;
  size: number;
}

/** A ticket for a picture in the group chat (members only). */
export async function requestChatUpload(
  groupId: string,
  request: UploadRequest,
): Promise<UploadTicket> {
  return sendJson(
    'POST',
    `/groups/${id(groupId)}/chat/uploads`,
    request,
    'Failed to prepare the upload',
  );
}

/** A ticket for a new profile picture (#251, F-PROF-01). */
export async function requestProfilePhotoUpload(request: UploadRequest): Promise<UploadTicket> {
  return sendJson('POST', '/me/photo/uploads', request, 'Failed to prepare the upload');
}

/** Makes the uploaded file the reader's profile picture; returns the link to show. */
export async function setProfilePhoto(path: string): Promise<string> {
  const body = await sendJson<{ photoUrl: string }>(
    'PUT',
    '/me/photo',
    { path },
    'Failed to save the picture',
  );
  return body.photoUrl;
}

/** Removes the profile picture, so the initials show again. */
export async function removeProfilePhoto(): Promise<void> {
  await ensureOk(await apiFetch('/me/photo', { method: 'DELETE' }), 'Failed to remove the picture');
}

/** A ticket for a new group cover (admin only). */
export async function requestGroupCoverUpload(
  groupId: string,
  request: UploadRequest,
): Promise<UploadTicket> {
  return sendJson(
    'POST',
    `/groups/${id(groupId)}/cover/uploads`,
    request,
    'Failed to prepare the upload',
  );
}

/** Makes the uploaded file the group's cover; returns the link to show. */
export async function setGroupCover(groupId: string, path: string): Promise<string> {
  const body = await sendJson<{ coverUrl: string }>(
    'PUT',
    `/groups/${id(groupId)}/cover`,
    { path },
    'Failed to save the cover',
  );
  return body.coverUrl;
}

/** Removes the group's cover, so the default cover shows again. */
export async function removeGroupCover(groupId: string): Promise<void> {
  await ensureOk(
    await apiFetch(`/groups/${id(groupId)}/cover`, { method: 'DELETE' }),
    'Failed to remove the cover',
  );
}

/** A ticket for the cover of a book the reader adds by hand (F-BOOK-02). */
export async function requestBookCoverUpload(request: UploadRequest): Promise<UploadTicket> {
  return sendJson('POST', '/book/cover-uploads', request, 'Failed to prepare the upload');
}
