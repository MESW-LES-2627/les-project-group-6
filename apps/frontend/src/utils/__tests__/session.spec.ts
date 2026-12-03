// @req F-READ-01
import { describe, expect, it } from 'vitest';

import { formatClock, formatDuration } from '../session';

describe('formatDuration', () => {
  it('formats minutes and hours like the summary shows them', () => {
    expect(formatDuration(0)).toBe('Under a minute');
    expect(formatDuration(59)).toBe('Under a minute');
    expect(formatDuration(45 * 60 + 30)).toBe('45 min');
    expect(formatDuration(65 * 60)).toBe('1 h 05 min');
    expect(formatDuration(2 * 3600 + 30 * 60)).toBe('2 h 30 min');
  });
});

describe('formatClock', () => {
  it('shows hours, minutes and seconds like the session timer', () => {
    expect(formatClock(0)).toBe('00:00:00');
    expect(formatClock(125)).toBe('00:02:05');
    expect(formatClock(3 * 3600 + 7 * 60 + 9)).toBe('03:07:09');
  });

  it('never shows a negative or fractional time', () => {
    expect(formatClock(-5)).toBe('00:00:00');
    expect(formatClock(61.9)).toBe('00:01:01');
  });
});
