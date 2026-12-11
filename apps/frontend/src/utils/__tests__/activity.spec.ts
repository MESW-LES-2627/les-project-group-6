// @req F-SOC-03
import { describe, expect, it } from 'vitest';

import { timeAgo } from '../activity';

describe('timeAgo', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  const ago = (ms: number) => timeAgo(new Date(now.getTime() - ms).toISOString(), now);

  it('reads naturally for recent events', () => {
    expect(ago(10_000)).toBe('just now');
    expect(ago(60_000)).toBe('1 minute ago');
    expect(ago(5 * 60_000)).toBe('5 minutes ago');
    expect(ago(3 * 3_600_000)).toBe('3 hours ago');
    expect(ago(2 * 86_400_000)).toBe('2 days ago');
  });

  it('falls back to the date after a week', () => {
    expect(timeAgo('2026-10-04T12:00:00Z', now)).toBe('4 Oct');
  });
});
