import { BusinessRuleViolationError, InvalidValueError } from '../../../utils/errors.js';
import type { BookId } from '../../book/book.js';
import { NotGroupAdminError, type GroupId, type GroupRoster } from '../group/group.js';
import type { UserId } from '../../user/user.js';

export const BOOK_REQUEST_STATUSES = ['requested', 'approved', 'rejected'] as const;
export type BookRequestStatus = (typeof BOOK_REQUEST_STATUSES)[number];

export function bookRequestStatusOf(raw: string): BookRequestStatus {
  const status = BOOK_REQUEST_STATUSES.find((s) => s === raw);
  if (!status) throw new InvalidValueError(`Unknown book request status: ${raw}`);
  return status;
}

export class BookRequestRuleError extends BusinessRuleViolationError {}

export interface GroupBookRequestState {
  groupId: GroupId;
  bookId: BookId;
  requestedBy: UserId;
  status: BookRequestStatus;
  /** When the admin answered; null while it waits. */
  answeredAt: Date | null;
}

// Aggregate root (#178, F-BOOK-02): a member asks the admin of a challenge to let one of
// their reader-added books count there, for them only. It is asked once per group and
// answered once; a rejected book cannot be asked for again.
export class GroupBookRequest {
  readonly groupId: GroupId;
  readonly bookId: BookId;
  readonly requestedBy: UserId;
  private _status: BookRequestStatus;
  private _answeredAt: Date | null;

  private constructor(state: GroupBookRequestState) {
    this.groupId = state.groupId;
    this.bookId = state.bookId;
    this.requestedBy = state.requestedBy;
    this._status = state.status;
    this._answeredAt = state.answeredAt;
  }

  /**
   * A member asks for one of their books. The admin's own request is accepted at once, as
   * they are the one who answers. Which books may be asked for (reader-added, on their
   * shelf, not finished, never asked for in this group) needs the database, so the
   * service checks it.
   */
  static ask(group: GroupRoster, by: UserId, bookId: BookId, now: Date): GroupBookRequest {
    if (group.kind !== 'challenge') {
      throw new BookRequestRuleError('Only challenge groups take requests for books');
    }
    group.requireMember(by, 'ask for a book to count');
    return new GroupBookRequest({
      groupId: group.groupId,
      bookId,
      requestedBy: by,
      ...(group.isAdmin(by)
        ? { status: 'approved', answeredAt: now }
        : { status: 'requested', answeredAt: null }),
    });
  }

  static reconstitute(state: GroupBookRequestState): GroupBookRequest {
    return new GroupBookRequest(state);
  }

  get status(): BookRequestStatus {
    return this._status;
  }

  /** Reading in an approved book counts in the challenge from this moment on. */
  get answeredAt(): Date | null {
    return this._answeredAt;
  }

  /** The admin approves or rejects the request; a request is answered once. */
  answer(group: GroupRoster, by: UserId, approve: boolean, now: Date): void {
    if (!group.isAdmin(by)) throw new NotGroupAdminError('answer book requests');
    if (this._status !== 'requested') {
      throw new BookRequestRuleError('This request was already answered');
    }
    this._status = approve ? 'approved' : 'rejected';
    this._answeredAt = now;
  }
}
