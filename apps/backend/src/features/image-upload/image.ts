import crypto from 'node:crypto';
import { InvalidValueError } from '../../utils/errors.js';

// Images readers upload (#217): group covers, covers of manually added books, chat
// pictures and profile pictures (#251). The file goes from the browser straight to Supabase Storage with a signed
// upload ticket; the backend only issues tickets and checks the path it gets back.

export const IMAGE_BUCKETS = ['group-covers', 'book-covers', 'chat-media', 'avatars'] as const;
export type ImageBucket = (typeof IMAGE_BUCKETS)[number];

/** Same limit as the buckets' file_size_limit (migration 0022). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
type ImageContentType = keyof typeof EXTENSIONS;

function isImageContentType(raw: unknown): raw is ImageContentType {
  return typeof raw === 'string' && Object.hasOwn(EXTENSIONS, raw);
}

export class InvalidImageError extends InvalidValueError {}

/** What the client says it will upload; the bucket enforces the same limits again. */
export class ImageFile {
  private constructor(
    readonly contentType: ImageContentType,
    readonly size: number,
  ) {}

  static of(contentType: unknown, size: unknown): ImageFile {
    if (!isImageContentType(contentType)) {
      throw new InvalidImageError('Only JPG, PNG or WebP images can be uploaded');
    }
    const bytes = typeof size === 'number' ? size : Number.NaN;
    if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > MAX_IMAGE_BYTES) {
      throw new InvalidImageError('An image must be at most 5 MB');
    }
    return new ImageFile(contentType, bytes);
  }

  get extension(): string {
    return EXTENSIONS[this.contentType];
  }
}

// A folder of a bucket that one reader may write to, e.g. `groups/<id>/` of chat-media.
// The server always builds the path, so a client cannot write elsewhere.
export class ImageFolder {
  constructor(
    readonly bucket: ImageBucket,
    readonly prefix: string,
  ) {}

  /** A fresh object path for a new upload. */
  newPath(file: ImageFile): string {
    return `${this.prefix}${crypto.randomUUID()}.${file.extension}`;
  }

  /** Throws unless `raw` is a path this folder could have issued. */
  pathOf(raw: unknown): string {
    const path = typeof raw === 'string' ? raw : '';
    const name = path.startsWith(this.prefix) ? path.slice(this.prefix.length) : '';
    if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(name)) {
      throw new InvalidImageError('This image path was not issued for this upload');
    }
    return path;
  }
}

export const groupCoverFolder = (groupId: string) =>
  new ImageFolder('group-covers', `groups/${groupId}/`);
export const bookCoverFolder = (userId: string) =>
  new ImageFolder('book-covers', `users/${userId}/`);
export const chatImageFolder = (groupId: string) =>
  new ImageFolder('chat-media', `groups/${groupId}/`);
/** #251 (F-PROF-01): a reader's profile picture, in the public avatars bucket. */
export const profilePhotoFolder = (userId: string) =>
  new ImageFolder('avatars', `users/${userId}/`);
