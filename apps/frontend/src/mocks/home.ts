import type { UnbuiltHomeSections } from '@/types/home';

// Mock data only for the Home sections whose features are not built yet: yearly
// goals. Every other Home section comes from the API. Remove it when its endpoint exists.
export const mockHome: UnbuiltHomeSections = {
  goals: {
    year: 2026,
    booksRead: 18,
    booksGoal: 24,
    minutesRead: 4280,
    minutesGoal: 6000,
    onSchedule: true,
  },
};
