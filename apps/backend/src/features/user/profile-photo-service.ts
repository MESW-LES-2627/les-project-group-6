import { profilePhotoFolder } from '../image-upload/image.js';
import type { UploadTicket } from '../image-upload/image-storage.js';
import type { ImageUploads } from '../image-upload/image-uploads.js';
import type { IUserRepository } from './user-repository.js';
import type { User } from './user.js';

// Application service: the reader's own profile picture (#251, F-PROF-01). The file goes
// straight to storage with a signed ticket, like group covers (#217); without a picture
// the app shows the reader's initials.
export class ProfilePhotoService {
  constructor(
    private readonly users: IUserRepository,
    private readonly images: ImageUploads,
  ) {}

  /** A ticket to upload a new picture; refuses anything but a JPG, PNG or WebP up to 5 MB. */
  uploadTicket(user: User, contentType: unknown, size: unknown): Promise<UploadTicket> {
    return this.images.issue(profilePhotoFolder(user.id.value), contentType, size);
  }

  /** Makes the uploaded image the profile picture and returns its public URL. */
  async set(user: User, path: unknown): Promise<string> {
    const url = await this.images.confirmPublic(profilePhotoFolder(user.id.value), path);
    user.changePhoto(url);
    await this.users.save(user);
    return url;
  }

  /** Back to the initials avatar. */
  async remove(user: User): Promise<void> {
    user.changePhoto(null);
    await this.users.save(user);
  }
}
