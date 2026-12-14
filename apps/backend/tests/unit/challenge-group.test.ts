// @req F-GRP-04
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  ChallengeGroup,
  ChallengePeriod,
  InvalidChallengePeriodError,
  InvalidMetricGoalError,
  InvalidWinMetricError,
  MetricGoal,
  WIN_METRICS,
  WinMetric,
} from '../../src/features/groups/challenge/challenge-group.js';
import {
  GroupName,
  GroupPrivacy,
  InvalidGroupNameError,
  InvalidGroupPrivacyError,
  memberRoleOf,
} from '../../src/features/groups/group/group.js';
import { UserId } from '../../src/features/user/user.js';
import { InvalidValueError } from '../../src/utils/errors.js';

const newGroup = (adminId = UserId.generate()) =>
  ChallengeGroup.create({
    adminId,
    name: GroupName.of('November Pages'),
    period: ChallengePeriod.lasting('2026-11-01', 30),
    winMetric: WinMetric.of('minutes'),
  });

describe('ChallengeGroup', () => {
  test('the win metrics are minutes, pages and books; streak is rejected', () => {
    assert.deepStrictEqual([...WIN_METRICS], ['minutes', 'pages', 'books']);
    assert.throws(() => WinMetric.of('streak'), InvalidWinMetricError);
  });

  test('the creator is the admin and the only member', () => {
    const admin = UserId.generate();
    const group = newGroup(admin);
    assert.ok(group.adminId.equals(admin));
    assert.strictEqual(group.members.length, 1);
    assert.strictEqual(group.members[0]!.role, 'admin');
    assert.ok(group.isMember(admin));
    assert.ok(group.challenge.metricGoal.isOpen);
  });

  test('a group is invite-only unless the creator chooses public', () => {
    assert.strictEqual(newGroup().privacy.value, 'invite-only');

    const group = ChallengeGroup.create({
      adminId: UserId.generate(),
      name: GroupName.of('Summer Challenge'),
      period: ChallengePeriod.lasting('2026-11-01', 30),
      winMetric: WinMetric.of('minutes'),
      privacy: GroupPrivacy.public(),
    });
    assert.strictEqual(group.privacy.value, 'public');
    assert.ok(group.privacy.isPublic);
  });

  test('only public and invite-only are valid privacies', () => {
    assert.strictEqual(GroupPrivacy.of('public').value, 'public');
    assert.strictEqual(GroupPrivacy.of('invite-only').value, 'invite-only');
    assert.throws(() => GroupPrivacy.of('private'), InvalidGroupPrivacyError);
    assert.throws(() => GroupPrivacy.of(undefined), InvalidGroupPrivacyError);
  });

  test('the status follows the challenge period', () => {
    const group = newGroup();
    assert.strictEqual(group.statusAt(new Date('2026-10-31T23:59:59Z')), 'scheduled');
    assert.strictEqual(group.statusAt(new Date('2026-11-01T00:00:00Z')), 'active');
    assert.strictEqual(group.statusAt(new Date('2026-11-30T23:59:59Z')), 'active');
    assert.strictEqual(group.statusAt(new Date('2026-12-01T00:00:00Z')), 'completed');
  });
});

describe('Challenge value objects', () => {
  test('group names are trimmed and must not be empty', () => {
    assert.strictEqual(GroupName.of('  Sprint ').value, 'Sprint');
    assert.throws(() => GroupName.of('   '), InvalidGroupNameError);
    assert.throws(() => GroupName.of('x'.repeat(101)), InvalidGroupNameError);
  });

  test('only the three win metrics are allowed', () => {
    assert.strictEqual(WinMetric.of('books').value, 'books');
    assert.throws(() => WinMetric.of('likes'), InvalidWinMetricError);
  });

  test('a period lasting N days ends on the Nth day', () => {
    const period = ChallengePeriod.lasting('2026-11-01', 30);
    assert.strictEqual(period.endDate, '2026-11-30');
    assert.strictEqual(ChallengePeriod.lasting('2026-12-20', 14).endDate, '2027-01-02');
  });

  test('invalid periods are rejected', () => {
    assert.throws(() => ChallengePeriod.lasting('2026-02-30', 7), InvalidChallengePeriodError);
    assert.throws(() => ChallengePeriod.lasting('2026-11-01', 0), InvalidChallengePeriodError);
    assert.throws(() => ChallengePeriod.lasting('2026-11-01', 400), InvalidChallengePeriodError);
    assert.throws(
      () => ChallengePeriod.of('2026-11-10', '2026-11-01'),
      InvalidChallengePeriodError,
    );
  });

  test('a metric goal is a whole number, 0 meaning no target', () => {
    assert.strictEqual(MetricGoal.of(300).value, 300);
    assert.ok(MetricGoal.none().isOpen);
    assert.ok(MetricGoal.of(0).isOpen);
    for (const raw of [-1, 1.5, '10', null]) {
      assert.throws(() => MetricGoal.of(raw), InvalidMetricGoalError);
    }
  });

  test('member roles are parsed, and an unknown stored role is rejected', () => {
    assert.strictEqual(memberRoleOf('admin'), 'admin');
    assert.strictEqual(memberRoleOf('member'), 'member');
    assert.throws(() => memberRoleOf('owner'), InvalidValueError);
  });
});
