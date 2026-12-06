import { ref } from 'vue';

import type { UploadTicket } from '@/services/api';
import { getSupabaseClient } from '@/services/auth';

// Signed uploads (#217): the API hands out a one-time ticket, the browser sends the file
// straight to Supabase Storage with it, and the API only ever sees the stored path.

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const IMAGE_ACCEPT = IMAGE_TYPES.join(',');
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** What the API is asked for before an upload: the file's type and size. */
export interface TicketRequest {
  contentType: string;
  size: number;
}

export type RequestTicket = (request: TicketRequest) => Promise<UploadTicket>;

/** The part of Supabase Storage the upload uses, so tests can pass a fake. */
export interface SignedUploadStorage {
  from(bucket: string): {
    uploadToSignedUrl(
      path: string,
      token: string,
      file: File,
      options: { contentType: string },
    ): Promise<{ error: { message: string } | null }>;
  };
}

/** A friendly message when the file cannot be uploaded, or null when it can. */
export function imageProblem(file: File): string | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return 'Choose a JPEG, PNG or WebP image.';
  }
  if (file.size > MAX_IMAGE_BYTES) return 'The image is too large. The limit is 5 MB.';
  if (file.size === 0) return 'The image is empty.';
  return null;
}

/** Checks the file, gets a ticket, uploads to Storage and returns the stored path. */
export async function uploadImage(
  file: File,
  requestTicket: RequestTicket,
  storage: SignedUploadStorage = getSupabaseClient().storage,
): Promise<string> {
  const problem = imageProblem(file);
  if (problem) throw new Error(problem);
  const ticket = await requestTicket({ contentType: file.type, size: file.size });
  const { error } = await storage
    .from(ticket.bucket)
    .uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type });
  if (error) throw new Error(`Could not upload the image: ${error.message}`);
  return ticket.path;
}

/** `uploadImage` with `uploading` and `error` state for a component. */
export function useImageUpload(requestTicket: RequestTicket, storage?: SignedUploadStorage) {
  const uploading = ref(false);
  const error = ref('');

  async function upload(file: File): Promise<string | null> {
    uploading.value = true;
    error.value = '';
    try {
      return await uploadImage(file, requestTicket, storage);
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Could not upload the image.';
      return null;
    } finally {
      uploading.value = false;
    }
  }

  return { uploading, error, upload };
}
