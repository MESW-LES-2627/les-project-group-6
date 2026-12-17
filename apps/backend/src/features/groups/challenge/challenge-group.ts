import { DatePeriod, type DatePeriodRules } from '../../../utils/date-period.js';
import { InvalidValueError } from '../../../utils/errors.js';
import type { UserId } from '../../user/user.js';
import {
  GroupId,
  GroupPrivacy,
  MembershipList,
  type GroupName,
  type Membership,
} from '../group/group.js';

// #191: no streak; a challenge streak would need a per-day reading history.
export const WIN_METRICS = ['minutes', 'pages', 'books'] as const;
export type WinMetricType = (typeof WIN_METRICS)[number];

export class InvalidWinMetricError extends InvalidValueError {
  constructor(raw: unknown) {
    super(`Win metric must be one of ${WIN_METRICS.join(', ')}, got ${String(raw)}`);
  }
}

export class WinMetric {
  private constructor(readonly value: WinMetricType) {}

  static of(raw: unknown): WinMetric {
    if (!WIN_METRICS.includes(raw as WinMetricType)) throw new InvalidWinMetricError(raw);
    return new WinMetric(raw as WinMetricType);
  }
}

export class InvalidMetricGoalError extends InvalidValueError {
  constructor(raw: unknown) {
    super(`Metric goal must be a whole number >= 0, got ${String(raw)}`);
  }
}

// What a member must reach to complete the challenge, in the unit of the win metric.
export class MetricGoal {
  private constructor(readonly value: number) {}

  /** No target: whoever has the highest score wins. */
  static none(): MetricGoal {
    return new MetricGoal(0);
  }

  static of(raw: unknown): MetricGoal {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
      throw new InvalidMetricGoalError(raw);
    }
    return new MetricGoal(raw);
  }

  get isOpen(): boolean {
    return this.value === 0;
  }
}

export class InvalidChallengePeriodError extends InvalidValueError {}

export const MAX_CHALLENGE_DAYS = 365;

const CHALLENGE_DAYS: DatePeriodRules = {
  maxDays: MAX_CHALLENGE_DAYS,
  thing: 'challenge',
  endLabel: 'end date',
  invalid: InvalidChallengePeriodError,
};

export type ChallengeStatus = 'scheduled' | 'active' | 'completed';

// Value object: the inclusive calendar days a challenge runs, in UTC.
export class ChallengePeriod extends DatePeriod {
  static of(start: unknown, end: unknown): ChallengePeriod {
    return new ChallengePeriod(...DatePeriod.validate(start, end, CHALLENGE_DAYS));
  }

  /** A period of `days` days starting on `start`, as the create form sends it. */
  static lasting(start: unknown, days: unknown): ChallengePeriod {
    return ChallengePeriod.of(start, DatePeriod.endOf(start, days, CHALLENGE_DAYS));
  }

  statusAt(now: Date): ChallengeStatus {
    if (now < this.startsAt) return 'scheduled';
    if (now >= this.endsAt) return 'completed';
    return 'active';
  }
}

export interface Challenge {
  period: ChallengePeriod;
  winMetric: WinMetric;
  metricGoal: MetricGoal;
}

export interface NewChallengeGroupProps {
  adminId: UserId;
  name: GroupName;
  description?: string | null;
  period: ChallengePeriod;
  winMetric: WinMetric;
  metricGoal?: MetricGoal;
  /** Omitted means invite-only (the default). */
  privacy?: GroupPrivacy;
}

export interface ChallengeGroupState {
  id: GroupId;
  name: GroupName;
  description: string;
  adminId: UserId;
  members: readonly Membership[];
  challenge: Challenge;
  /** Omitted means invite-only, as for groups created before the option existed. */
  privacy?: GroupPrivacy;
  /** Public URL of the cover image (#217); null shows the default cover. */
  coverUrl?: string | null;
  createdAt: Date;
}

// Aggregate root: a group whose members compete in one challenge. The creator
// is its admin and its first member.
export class ChallengeGroup {
  readonly id: GroupId;
  readonly name: GroupName;
  readonly description: string;
  readonly membership: MembershipList;
  readonly challenge: Challenge;
  readonly privacy: GroupPrivacy;
  readonly coverUrl: string | null;
  readonly createdAt: Date;

  private constructor(state: ChallengeGroupState) {
    this.id = state.id;
    this.name = state.name;
    this.description = state.description;
    this.membership = new MembershipList(state.adminId, state.members);
    this.challenge = state.challenge;
    this.privacy = state.privacy ?? GroupPrivacy.inviteOnly();
    this.coverUrl = state.coverUrl ?? null;
    this.createdAt = state.createdAt;
  }

  static create(props: NewChallengeGroupProps, now: Date = new Date()): ChallengeGroup {
    return new ChallengeGroup({
      id: GroupId.generate(),
      name: props.name,
      description: props.description?.trim() ?? '',
      adminId: props.adminId,
      members: MembershipList.foundedBy(props.adminId, now).members,
      challenge: {
        period: props.period,
        winMetric: props.winMetric,
        metricGoal: props.metricGoal ?? MetricGoal.none(),
      },
      privacy: props.privacy ?? GroupPrivacy.inviteOnly(),
      createdAt: now,
    });
  }

  /** Rebuilds a group that already exists (used by the repository). */
  static reconstitute(state: ChallengeGroupState): ChallengeGroup {
    return new ChallengeGroup(state);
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

  statusAt(now: Date): ChallengeStatus {
    return this.challenge.period.statusAt(now);
  }
}
