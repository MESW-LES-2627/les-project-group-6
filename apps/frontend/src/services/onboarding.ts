/**
 * F-ONB-01 (welcome step): the welcome story is shown once, the first time someone opens
 * the site. This browser remembers that it was shown.
 */
const WELCOME_KEY = 'bookmarked.welcome-seen';

/** True once the welcome story was shown in this browser, or when storage is blocked. */
export function hasSeenWelcome(): boolean {
  try {
    return window.localStorage.getItem(WELCOME_KEY) === '1';
  } catch {
    // Blocked storage (private mode) could never remember it: skip the story, never loop on it.
    return true;
  }
}

export function markWelcomeSeen(): void {
  try {
    window.localStorage.setItem(WELCOME_KEY, '1');
  } catch {
    // See hasSeenWelcome().
  }
}
