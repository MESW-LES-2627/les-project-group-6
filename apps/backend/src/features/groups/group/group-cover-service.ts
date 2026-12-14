import { NotFoundError } from '../../../utils/errors.js';
import { groupCoverFolder } from '../../image-upload/image.js';
import type { UploadTicket } from '../../image-upload/image-storage.js';
import type { ImageUploads } from '../../image-upload/image-uploads.js';
import { UserId } from '../../user/user.js';
import { GroupId, NotGroupAdminError, type GroupRoster } from './group.js';
import type { IGroupRosterRepository } from './group-roster-repository.js';

// Application service: the group's cover image (#217), for any group category.
// Only the admin changes it; without one the app shows the default cover.
export class GroupCoverService {
  constructor(
    private readonly rosters: IGroupRosterRepository,
    private readonly images: ImageUploads,
  ) {}

  /** A ticket to upload a new cover straight to storage. */
  async uploadTicket(
    groupId: unknown,
    userId: unknown,
    contentType: unknown,
    size: unknown,
  ): Promise<UploadTicket> {
    const group = await this.requireAdmin(groupId, userId);
    return this.images.issue(groupCoverFolder(group.groupId.value), contentType, size);
  }

  /** Sets the uploaded image as the cover and returns its public URL. */
  async set(groupId: unknown, userId: unknown, path: unknown): Promise<string> {
    const group = await this.requireAdmin(groupId, userId);
    const url = await this.images.confirmPublic(groupCoverFolder(group.groupId.value), path);
    await this.rosters.setCover(group.groupId, url);
    return url;
  }

  /** Back to the default cover. */
  async remove(groupId: unknown, userId: unknown): Promise<void> {
    const group = await this.requireAdmin(groupId, userId);
    await this.rosters.setCover(group.groupId, null);
  }

  /** A non-member gets 404, as if the group did not exist; a member who is not the admin 403. */
  private async requireAdmin(groupId: unknown, userId: unknown): Promise<GroupRoster> {
    const group = await this.rosters.findById(GroupId.of(groupId));
    const reader = UserId.of(userId);
    if (!group || !group.isMember(reader)) throw new NotFoundError('Group');
    if (!group.isAdmin(reader)) throw new NotGroupAdminError('change the group cover');
    return group;
  }
}
