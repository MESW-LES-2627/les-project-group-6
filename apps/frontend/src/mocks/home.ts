import type { UnbuiltHomeSections } from '@/types/home';

// Mock data only for the Home sections whose features are not built yet: yearly
// goals and friends reading now
// (F-SOC-04). Every other Home section comes from the API. Remove each part when its
// endpoint exists.
export const mockHome: UnbuiltHomeSections = {
  goals: {
    year: 2026,
    booksRead: 18,
    booksGoal: 24,
    minutesRead: 4280,
    minutesGoal: 6000,
    onSchedule: true,
  },
  readingNow: [
    { initials: 'ML', name: 'Maya Laurent', book: 'The Secret History' },
    { initials: 'JE', name: 'Jonah Ellis', book: 'Circe' },
  ],
};
