import { NotFoundError } from '../../utils/errors.js';
import { ImageFile, type ImageBucket, type ImageFolder } from './image.js';
import type { ImageStorage, UploadTicket } from './image-storage.js';

/** How long a chat picture link stays valid (the private chat-media bucket). */
export const CHAT_IMAGE_URL_SECONDS = 60 * 60;

// Application service shared by the three features that take images. Each feature
// checks who may write to the folder; this checks the file and talks to the store.
export class ImageUploads {
  constructor(private readonly storage: ImageStorage) {}

  /** Step 1: a signed ticket to upload one image into `folder`. */
  async issue(folder: ImageFolder, contentType: unknown, size: unknown): Promise<UploadTicket> {
    const file = ImageFile.of(contentType, size);
    return this.storage.signUpload(folder.bucket, folder.newPath(file));
  }

  /** Step 3: the path the client sent back, once checked to be in `folder` and uploaded. */
  async confirm(folder: ImageFolder, rawPath: unknown): Promise<string> {
    const path = folder.pathOf(rawPath);
    if (!(await this.storage.exists(folder.bucket, path))) throw new NotFoundError('Image');
    return path;
  }

  /** Like confirm, for public buckets: returns the URL to store. */
  async confirmPublic(folder: ImageFolder, rawPath: unknown): Promise<string> {
    const path = await this.confirm(folder, rawPath);
    return this.storage.publicUrl(folder.bucket, path);
  }

  /** Short-lived links to objects of a private bucket, by path. */
  signedUrls(bucket: ImageBucket, paths: string[]): Promise<Map<string, string>> {
    return this.storage.signedUrls(bucket, paths, CHAT_IMAGE_URL_SECONDS);
  }
}
