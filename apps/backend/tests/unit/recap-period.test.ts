// @req F-RET-01
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { RecapPeriod } from '../../src/features/statistics/recap/recap-period.js';
import { InvalidValueError } from '../../src/utils/errors.js';

describe('RecapPeriod', () => {
  test('a month knows its key and its first and last days', () => {
    const november = RecapPeriod.parse('2026-11');

    assert.equal(november.kind, 'month');
    assert.equal(november.key, '2026-11');
    assert.equal(november.firstDay, '2026-11-01');
    assert.equal(november.lastDay, '2026-11-30');
    assert.equal(RecapPeriod.month(2028, 2).lastDay, '2028-02-29');
    assert.equal(RecapPeriod.month(2026, 2).lastDay, '2026-02-28');
    assert.equal(RecapPeriod.month(2026, 12).lastDay, '2026-12-31');
  });

  test('a year knows its key and its first and last days', () => {
    const year = RecapPeriod.parse('2026');

    assert.equal(year.kind, 'year');
    assert.equal(year.key, '2026');
    assert.equal(year.firstDay, '2026-01-01');
    assert.equal(year.lastDay, '2026-12-31');
    assert.equal(year.contains('2026-07-14'), true);
    assert.equal(year.contains('2027-01-01'), false);
  });

  test('refuses anything that is not a month or a year', () => {
    for (const raw of [
      '2026-13',
      '2026-00',
      '2026-1',
      '26-11',
      '026',
      '20266',
      'november',
      202611,
      null,
    ]) {
      assert.throws(() => RecapPeriod.parse(raw), InvalidValueError, String(raw));
    }
    assert.throws(() => RecapPeriod.month(2026, 1.5), InvalidValueError);
    assert.throws(() => RecapPeriod.month(999, 1), InvalidValueError);
    assert.throws(() => RecapPeriod.year(10000), InvalidValueError);
    assert.throws(() => RecapPeriod.containing('30 November'), InvalidValueError);
  });

  test('on 1 December the newest recap is November', () => {
    assert.equal(RecapPeriod.lastClosedOn('2026-12-01').key, '2026-11');
  });

  test('on 15 December the newest recap is still November, not December', () => {
    const december = RecapPeriod.containing('2026-12-15');

    assert.equal(RecapPeriod.lastClosedOn('2026-12-15').key, '2026-11');
    assert.equal(december.isClosedOn('2026-12-15'), false);
    assert.equal(december.isClosedOn('2026-12-31'), false);
    assert.equal(december.isClosedOn('2027-01-01'), true);
  });

  test('crosses the year when moving between months', () => {
    assert.equal(RecapPeriod.lastClosedOn('2027-01-01').key, '2026-12');
    assert.equal(RecapPeriod.month(2026, 12).next().key, '2027-01');
    assert.equal(RecapPeriod.month(2027, 1).previous().key, '2026-12');
    assert.equal(RecapPeriod.month(2026, 5).next().key, '2026-06');
  });

  test('on 1 January the newest yearly recap is the year before', () => {
    assert.equal(RecapPeriod.lastClosedOn('2027-01-01', 'year').key, '2026');
    assert.equal(RecapPeriod.year(2026).isClosedOn('2026-12-31'), false);
    assert.equal(RecapPeriod.year(2026).isClosedOn('2027-01-01'), true);
  });

  test('on 15 June 2027 the newest yearly recap is still 2026', () => {
    assert.equal(RecapPeriod.lastClosedOn('2027-06-15', 'year').key, '2026');
    assert.equal(RecapPeriod.containing('2027-06-15', 'year').key, '2027');
    assert.equal(RecapPeriod.year(2026).next().key, '2027');
    assert.equal(RecapPeriod.year(2026).previous().key, '2025');
  });

  test('a month and a year with the same digits are different periods', () => {
    assert.equal(RecapPeriod.year(2026).equals(RecapPeriod.month(2026, 1)), false);
    assert.equal(RecapPeriod.year(2025).isBefore(RecapPeriod.year(2026)), true);
  });

  test('contains only its own days and compares by date', () => {
    const november = RecapPeriod.month(2026, 11);

    assert.equal(november.contains('2026-11-01'), true);
    assert.equal(november.contains('2026-11-30'), true);
    assert.equal(november.contains('2026-10-31'), false);
    assert.equal(november.contains('2026-12-01'), false);
    assert.equal(RecapPeriod.month(2026, 10).isBefore(november), true);
    assert.equal(november.isBefore(november), false);
    assert.equal(november.equals(RecapPeriod.parse('2026-11')), true);
  });
});
