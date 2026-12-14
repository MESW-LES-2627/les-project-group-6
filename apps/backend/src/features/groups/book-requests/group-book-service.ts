import type { Clock } from '../../../utils/clock.js';
import { NotFoundError } from '../../../utils/errors.js';
import { BookId } from '../../book/book.js';
import type { IGroupRosterRepository } from '../group/group-roster-repository.js';
import { GroupId, NotGroupAdminError, type GroupRoster } from '../group/group.js';
import { UserId } from '../../user/user.js';
import { BookRequestRuleError, GroupBookRequest } from './group-book.js';
import type {
  IGroupBookRepository,
  MyBookRequestView,
  RequestedBookView,
} from './group-book-repository.js';

// Application service (#178, F-BOOK-02): a member asks for one of their reader-added books
// to count in a challenge; the admin approves or rejects it (the admin's own requests are
// approved at once). Reading in that book counts for them only from the approval on.
export class GroupBookService {
  constructor(
    private readonly requests: IGroupBookRepository,
    private readonly rosters: IGroupRosterRepository,
    private readonly now: Clock = () => new Date(),
  ) {}

  /** The member's books they may still ask this group for. */
  async requestable(groupId: unknown, userId: unknown): Promise<RequestedBookView[]> {
    const group = await this.group(groupId);
    const reader = UserId.of(userId);
    group.requireMember(reader, 'ask for a book to count');
    return this.requests.requestable(group.groupId, reader);
  }

  /** The member's own requests in this group and where each one stands. */
  async mine(groupId: unknown, userId: unknown): Promise<MyBookRequestView[]> {
    const group = await this.group(groupId);
    const reader = UserId.of(userId);
    group.requireMember(reader, 'see their book requests');
    return this.requests.mine(group.groupId, reader);
  }

  async ask(groupId: unknown, userId: unknown, bookId: unknown): Promise<GroupBookRequest> {
    const group = await this.group(groupId);
    const reader = UserId.of(userId);
    const request = GroupBookRequest.ask(group, reader, BookId.of(bookId), this.now());
    const allowed = await this.requests.requestable(group.groupId, reader);
    if (!allowed.some((b) => b.bookId === request.bookId.value)) {
      throw new BookRequestRuleError(
        'You can only ask for a book you added, have not finished and did not ask for before',
      );
    }
    await this.requests.add(request);
    return request;
  }

  /** The requests waiting for the admin's answer; only the admin may read them. */
  async pending(groupId: unknown, userId: unknown): Promise<RequestedBookView[]> {
    const group = await this.group(groupId);
    if (!group.isAdmin(UserId.of(userId))) throw new NotGroupAdminError('see book requests');
    return this.requests.pending(group.groupId);
  }

  async answer(
    groupId: unknown,
    userId: unknown,
    bookId: unknown,
    approve: boolean,
  ): Promise<GroupBookRequest> {
    const group = await this.group(groupId);
    const by = UserId.of(userId);
    if (!group.isAdmin(by)) throw new NotGroupAdminError('answer book requests');
    const request = await this.requests.find(group.groupId, BookId.of(bookId));
    if (!request) throw new NotFoundError('Book request');
    request.answer(group, by, approve, this.now());
    await this.requests.save(request);
    return request;
  }

  private async group(groupId: unknown): Promise<GroupRoster> {
    const group = await this.rosters.findById(GroupId.of(groupId));
    if (!group) throw new NotFoundError('Group');
    return group;
  }
}
