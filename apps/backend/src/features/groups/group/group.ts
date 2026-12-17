import crypto from 'node:crypto';
import {
  BusinessRuleViolationError,
  ForbiddenError,
  InvalidValueError,
} from '../../../utils/errors.js';
import { Uuid } from '../../../utils/uuid.js';
import type { UserId } from '../../user/user.js';

// Shared kernel of the group categories (challenge and book club): identity, name
// and membership are the same for both.

export class GroupId extends Uuid {
  declare private readonly brand: 'GroupId';

  static of(raw: unknown): GroupId {
    return new GroupId(Uuid.parse(raw, 'group id'));
  }

  static generate(): GroupId {
    return new GroupId(crypto.randomUUID());
  }
}

export class InvalidGroupNameError extends InvalidValueError {
  constructor(raw: unknown) {
    super(`Group name must be 1-100 characters, got ${String(raw)}`);
  }
}

export class GroupName {
  private constructor(readonly value: string) {}

  static of(raw: unknown): GroupName {
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (name.length === 0 || name.length > 100) throw new InvalidGroupNameError(raw);
    return new GroupName(name);
  }
}

export const MEMBER_ROLES = ['admin', 'member'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

function isMemberRole(raw: string): raw is MemberRole {
  return MEMBER_ROLES.some((role) => role === raw);
}

/** Parses the role stored for a member; a value outside the known roles is corrupt data. */
export function memberRoleOf(raw: string): MemberRole {
  if (!isMemberRole(raw)) throw new InvalidValueError(`Unknown member role: ${raw}`);
  return raw;
}

export interface Membership {
  userId: UserId;
  role: MemberRole;
  joinedAt: Date;
}

export const GROUP_KINDS = ['challenge', 'book-club'] as const;
export type GroupKind = (typeof GROUP_KINDS)[number];

function isGroupKind(raw: string): raw is GroupKind {
  return (GROUP_KINDS as readonly string[]).includes(raw);
}

export function groupKindOf(raw: string): GroupKind {
  if (!isGroupKind(raw)) throw new InvalidValueError(`Unknown group kind: ${raw}`);
  return raw;
}

export const GROUP_PRIVACIES = ['public', 'invite-only'] as const;
export type GroupPrivacyType = (typeof GROUP_PRIVACIES)[number];

export class InvalidGroupPrivacyError extends InvalidValueError {
  constructor(raw: unknown) {
    super(`Group privacy must be one of ${GROUP_PRIVACIES.join(', ')}, got ${String(raw)}`);
  }
}

/** Who may join a group: any signed-in reader, or only the readers the admin invites. */
export class GroupPrivacy {
  private constructor(readonly value: GroupPrivacyType) {}

  /** The default for every group, including groups created before the option existed. */
  static inviteOnly(): GroupPrivacy {
    return new GroupPrivacy('invite-only');
  }

  static public(): GroupPrivacy {
    return new GroupPrivacy('public');
  }

  static of(raw: unknown): GroupPrivacy {
    if (!(GROUP_PRIVACIES as readonly unknown[]).includes(raw))
      throw new InvalidGroupPrivacyError(raw);
    return new GroupPrivacy(raw as GroupPrivacyType);
  }

  get isPublic(): boolean {
    return this.value === 'public';
  }
}

export class NotGroupAdminError extends ForbiddenError {
  constructor(action: string) {
    super(`Only the group admin can ${action}`);
  }
}

export class NotGroupMemberError extends ForbiddenError {
  constructor(action: string) {
    super(`Only group members can ${action}`);
  }
}

export class AdminCannotLeaveError extends BusinessRuleViolationError {
  constructor() {
    super('The admin cannot leave while other members are in the group');
  }
}

// Value object: who belongs to a group and who runs it. The membership rules live here
// once; ChallengeGroup, BookClub and GroupRoster compose it instead of repeating them.
export class MembershipList {
  private readonly _members: readonly Membership[];

  constructor(
    readonly adminId: UserId,
    members: readonly Membership[],
  ) {
    this._members = [...members];
  }

  /** A new group: its creator is the admin and the only member. */
  static foundedBy(adminId: UserId, now: Date): MembershipList {
    return new MembershipList(adminId, [{ userId: adminId, role: 'admin', joinedAt: now }]);
  }

  get members(): readonly Membership[] {
    return this._members;
  }

  isMember(userId: UserId): boolean {
    return this._members.some((m) => m.userId.equals(userId));
  }

  isAdmin(userId: UserId): boolean {
    return this.adminId.equals(userId);
  }

  /** Throws unless the reader is a member, so they can `action`. */
  requireMember(userId: UserId, action: string): void {
    if (!this.isMember(userId)) throw new NotGroupMemberError(action);
  }

  /** Throws unless the reader is the admin, so they can `action`. */
  requireAdmin(userId: UserId, action: string): void {
    if (!this.isAdmin(userId)) throw new NotGroupAdminError(action);
  }

  /**
   * Throws unless the reader may leave (F-GRP-01): the admin stays while anyone else is
   * still in the group, so it never ends up without an admin.
   */
  requireCanLeave(userId: UserId): void {
    if (this.isAdmin(userId) && this._members.some((m) => !m.userId.equals(userId))) {
      throw new AdminCannotLeaveError();
    }
  }
}

// Who belongs to a group, whatever its category. Used by the features that work
// on any group (invites, chat) without loading the category's aggregate.
export class GroupRoster {
  readonly membership: MembershipList;

  constructor(
    readonly groupId: GroupId,
    readonly name: string,
    readonly kind: GroupKind,
    adminId: UserId,
    members: readonly Membership[],
    readonly privacy: GroupPrivacy = GroupPrivacy.inviteOnly(),
  ) {
    this.membership = new MembershipList(adminId, members);
  }

  get isPublic(): boolean {
    return this.privacy.isPublic;
  }

  get adminId(): UserId {
    return this.membership.adminId;
  }

  get members(): readonly Membership[] {
    return this.membership.members;
  }

  isMember(userId: UserId): boolean {
    return this.membership.isMember(userId);
  }

  isAdmin(userId: UserId): boolean {
    return this.membership.isAdmin(userId);
  }

  requireMember(userId: UserId, action: string): void {
    this.membership.requireMember(userId, action);
  }

  requireAdmin(userId: UserId, action: string): void {
    this.membership.requireAdmin(userId, action);
  }

  requireCanLeave(userId: UserId): void {
    this.membership.requireCanLeave(userId);
  }
}

/** Domain event: a reader became a member of a group. */
export interface MemberJoined {
  groupId: GroupId;
  userId: UserId;
  at: Date;
}

// Observer: features that react when someone joins a group (the book club adds the
// round book to their library, the chat announces them) without the invite knowing them.
export interface MemberJoinedListener {
  memberJoined(event: MemberJoined): Promise<void>;
}
