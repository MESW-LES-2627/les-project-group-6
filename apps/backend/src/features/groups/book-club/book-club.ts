import crypto from 'node:crypto';
import { isoDay } from '../../../utils/calendar.js';
import { DatePeriod, type DatePeriodRules } from '../../../utils/date-period.js';
import { BusinessRuleViolationError, InvalidValueError } from '../../../utils/errors.js';
import { Uuid } from '../../../utils/uuid.js';
import type { BookId } from '../../book/book.js';
import {
  GroupId,
  GroupPrivacy,
  MembershipList,
  type GroupName,
  type Membership,
} from '../group/group.js';
import type { UserId } from '../../user/user.js';

export class RoundId extends Uuid {
  declare private readonly brand: 'RoundId';

  static of(raw: unknown): RoundId {
    return new RoundId(Uuid.parse(raw, 'round id'));
  }

  static generate(): RoundId {
    return new RoundId(crypto.randomUUID());
  }
}

export class InvalidRoundPeriodError extends InvalidValueError {}

export const MAX_ROUND_DAYS = 365;

const ROUND_DAYS: DatePeriodRules = {
  maxDays: MAX_ROUND_DAYS,
  thing: 'round',
  endLabel: 'deadline',
  invalid: InvalidRoundPeriodError,
};

// Value object: the calendar days of a round, from its start to its deadline
// (inclusive, UTC). The book must be finished before the day after the deadline.
export class RoundPeriod extends DatePeriod {
  static of(start: unknown, deadline: unknown): RoundPeriod {
    return new RoundPeriod(...DatePeriod.validate(start, deadline, ROUND_DAYS));
  }

  /** A round that starts on the day of `now` and ends on `deadline`. */
  static startingOn(now: Date, deadline: unknown): RoundPeriod {
    return RoundPeriod.of(isoDay(now), deadline);
  }

  /** The last day of the round. */
  get deadline(): string {
    return this.endDate;
  }
}

export type RoundOutcome = 'active' | 'completed' | 'not-completed';

export interface RoundState {
  id: RoundId;
  number: number;
  bookId: BookId;
  period: RoundPeriod;
  createdAt: Date;
}

// Entity inside the BookClub aggregate: the club reads one book by a deadline.
export class Round {
  readonly id: RoundId;
  readonly number: number;
  readonly bookId: BookId;
  readonly period: RoundPeriod;
  readonly createdAt: Date;

  private constructor(state: RoundState) {
    this.id = state.id;
    this.number = state.number;
    this.bookId = state.bookId;
    this.period = state.period;
    this.createdAt = state.createdAt;
  }

  static start(number: number, bookId: BookId, period: RoundPeriod, now: Date): Round {
    return new Round({ id: RoundId.generate(), number, bookId, period, createdAt: now });
  }

  static reconstitute(state: RoundState): Round {
    return new Round(state);
  }

  /** The members expected to finish: everyone who joined before the round ended. */
  expectedReaders(members: readonly Membership[]): Membership[] {
    return members.filter((m) => m.joinedAt < this.period.endsAt);
  }

  /** Whether `finishedAt` (when a member finished the book) is in time for this round. */
  inTime(finishedAt: Date | undefined): boolean {
    return finishedAt !== undefined && finishedAt < this.period.endsAt;
  }

  /**
   * Completed when every expected member finished the book before the deadline;
   * not completed once the deadline passed without that; active until then.
   * `finishedAt` holds when each member (by user id) marked the book as finished.
   */
  outcome(
    members: readonly Membership[],
    finishedAt: ReadonlyMap<string, Date>,
    now: Date,
  ): RoundOutcome {
    const expected = this.expectedReaders(members);
    const everyone =
      expected.length > 0 && expected.every((m) => this.inTime(finishedAt.get(m.userId.value)));
    if (everyone) return 'completed';
    return now >= this.period.endsAt ? 'not-completed' : 'active';
  }
}

export class RoundStillActiveError extends BusinessRuleViolationError {
  constructor() {
    super('The current round is still active: wait for the deadline or for everyone to finish');
  }
}

export interface NewBookClubProps {
  adminId: UserId;
  name: GroupName;
  description?: string | null;
  bookId: BookId;
  deadline: unknown;
  /** Omitted means invite-only (the default). */
  privacy?: GroupPrivacy;
}

export interface BookClubState {
  id: GroupId;
  name: GroupName;
  description: string;
  adminId: UserId;
  members: readonly Membership[];
  /** At least one round, in order. */
  rounds: Round[];
  /** Omitted means invite-only, as for groups created before the option existed. */
  privacy?: GroupPrivacy;
  /** Public URL of the cover image (#217); null shows the default cover. */
  coverUrl?: string | null;
  createdAt: Date;
}

// Aggregate root: a group that reads one book together per round. The creator is
// its admin and first member, and picks the book of every round.
export class BookClub {
  readonly id: GroupId;
  readonly name: GroupName;
  readonly description: string;
  readonly membership: MembershipList;
  readonly privacy: GroupPrivacy;
  readonly coverUrl: string | null;
  readonly createdAt: Date;
  private readonly _rounds: Round[];

  private constructor(state: BookClubState) {
    if (state.rounds.length === 0)
      throw new InvalidValueError('A book club has at least one round');
    this.id = state.id;
    this.name = state.name;
    this.description = state.description;
    this.membership = new MembershipList(state.adminId, state.members);
    this.privacy = state.privacy ?? GroupPrivacy.inviteOnly();
    this.coverUrl = state.coverUrl ?? null;
    this.createdAt = state.createdAt;
    this._rounds = [...state.rounds].sort((a, b) => a.number - b.number);
  }

  /** Round 1 starts today with the chosen book. */
  static create(props: NewBookClubProps, now: Date = new Date()): BookClub {
    return new BookClub({
      id: GroupId.generate(),
      name: props.name,
      description: props.description?.trim() ?? '',
      adminId: props.adminId,
      members: MembershipList.foundedBy(props.adminId, now).members,
      rounds: [Round.start(1, props.bookId, RoundPeriod.startingOn(now, props.deadline), now)],
      privacy: props.privacy ?? GroupPrivacy.inviteOnly(),
      createdAt: now,
    });
  }

  static reconstitute(state: BookClubState): BookClub {
    return new BookClub(state);
  }

  get adminId(): UserId {
    return this.membership.adminId;
  }

  get members(): readonly Membership[] {
    return this.membership.members;
  }

  get rounds(): readonly Round[] {
    return this._rounds;
  }

  get currentRound(): Round {
    return this._rounds[this._rounds.length - 1]!;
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

  /**
   * The admin picks the next book once the current round is over (everyone
   * finished, or the deadline passed). The new round starts today.
   */
  startNextRound(
    by: UserId,
    bookId: BookId,
    deadline: unknown,
    currentOutcome: RoundOutcome,
    now: Date,
  ): Round {
    this.requireAdmin(by, 'start a new round');
    if (currentOutcome === 'active') throw new RoundStillActiveError();
    const round = Round.start(
      this.currentRound.number + 1,
      bookId,
      RoundPeriod.startingOn(now, deadline),
      now,
    );
    this._rounds.push(round);
    return round;
  }
}
