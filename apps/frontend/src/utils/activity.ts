import type { ApiActivityEvent } from '@/services/api';

/** "Ana reviewed", "Ana finished": the verb before the book title (F-SOC-03). */
export function activityVerb(event: ApiActivityEvent): string {
  switch (event.kind) {
    case 'review-added':
      return 'reviewed';
    case 'book-finished':
      return 'finished';
  }
}

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago", else "4 Oct". */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return then.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
