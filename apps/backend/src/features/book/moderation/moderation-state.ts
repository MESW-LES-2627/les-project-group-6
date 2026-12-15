import { BusinessRuleViolationError, InvalidValueError } from '../../../utils/errors.js';

export const MODERATION_STATUS_TYPES = [
  'pending-review',
  'flagged',
  'checks-passed',
  'approved',
  'rejected',
] as const;

export type ModerationStatusType = (typeof MODERATION_STATUS_TYPES)[number];

/** Longest reason an automatic check or an admin can give. */
export const MAX_MODERATION_REASON_LENGTH = 500;

export class InvalidModerationTransitionError extends BusinessRuleViolationError {
  constructor(from: ModerationStatusType, to: ModerationStatusType) {
    super(
      `Cannot change a book's moderation from ${from} to ${to}`,
      'INVALID_MODERATION_TRANSITION',
    );
  }
}

function validReason(raw: unknown): string {
  const reason = typeof raw === 'string' ? raw.trim() : '';
  if (reason === '') throw new InvalidValueError('A reason is required');
  if (reason.length > MAX_MODERATION_REASON_LENGTH) {
    throw new InvalidValueError(
      `The reason must be at most ${MAX_MODERATION_REASON_LENGTH} characters`,
    );
  }
  return reason;
}

// State pattern (#180, #181): each moderation status of a reader-added book is a class that
// knows which transitions it allows and whether every reader can see the book. Catalogue
// books have no moderation state. Adding a status means adding a class, not editing a switch.
export abstract class ModerationState {
  abstract readonly type: ModerationStatusType;
  /** Whether a reader other than the creator can find and open the book. */
  abstract readonly isPublic: boolean;
  /** Why an automatic check flagged the book, or why an admin rejected it. */
  readonly reason: string | null = null;

  /** An automatic check found a problem. */
  flag(reason: string): ModerationState {
    validReason(reason);
    throw new InvalidModerationTransitionError(this.type, 'flagged');
  }

  /** Every automatic check passed; the book still waits for an admin. */
  passChecks(): ModerationState {
    throw new InvalidModerationTransitionError(this.type, 'checks-passed');
  }

  /** A platform admin makes the book public. */
  approve(): ModerationState {
    throw new InvalidModerationTransitionError(this.type, 'approved');
  }

  /** A platform admin refuses the book; it stays private to its creator. */
  reject(reason: string): ModerationState {
    validReason(reason);
    throw new InvalidModerationTransitionError(this.type, 'rejected');
  }

  static pendingReview(): ModerationState {
    return new PendingReview();
  }

  /** Rebuilds a stored state (used by the repository). */
  static from(type: string, reason: string | null): ModerationState {
    switch (type) {
      case 'pending-review':
        return new PendingReview();
      case 'flagged':
        return new Flagged(reason ?? '');
      case 'checks-passed':
        return new ChecksPassed();
      case 'approved':
        return new Approved();
      case 'rejected':
        return new Rejected(reason ?? '');
      default:
        throw new InvalidValueError(`Unknown moderation status: ${type}`);
    }
  }
}

/** Waiting for an admin; both of its decisions are allowed. */
abstract class AwaitingAdmin extends ModerationState {
  readonly isPublic = false;

  override approve(): ModerationState {
    return new Approved();
  }

  override reject(reason: string): ModerationState {
    return new Rejected(validReason(reason));
  }
}

class PendingReview extends AwaitingAdmin {
  readonly type = 'pending-review';

  override flag(reason: string): ModerationState {
    return new Flagged(validReason(reason));
  }

  override passChecks(): ModerationState {
    return new ChecksPassed();
  }
}

class Flagged extends AwaitingAdmin {
  readonly type = 'flagged';

  constructor(override readonly reason: string) {
    super();
  }
}

class ChecksPassed extends AwaitingAdmin {
  readonly type = 'checks-passed';
}

class Approved extends ModerationState {
  readonly type = 'approved';
  readonly isPublic = true;
}

class Rejected extends ModerationState {
  readonly type = 'rejected';
  readonly isPublic = false;

  constructor(override readonly reason: string) {
    super();
  }
}
