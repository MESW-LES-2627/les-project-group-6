// @req F-ONB-01
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasSeenWelcome, markWelcomeSeen } from '../onboarding';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('welcome story flag (F-ONB-01)', () => {
  it('is not seen in a browser that never opened the site', () => {
    expect(hasSeenWelcome()).toBe(false);
  });

  it('remembers that the welcome story was shown', () => {
    markWelcomeSeen();

    expect(hasSeenWelcome()).toBe(true);
    expect(window.localStorage.getItem('bookmarked.welcome-seen')).toBe('1');
  });

  it('counts blocked storage as seen, so the visitor is never held on the story', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => markWelcomeSeen()).not.toThrow();
    expect(hasSeenWelcome()).toBe(true);
  });
});
