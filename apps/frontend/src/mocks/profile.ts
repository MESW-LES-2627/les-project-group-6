import type { UnbuiltProfileSections } from '@/types/profile';

// Mock data only for the profile sections whose features are not built yet: the unread
// notification count (F-NOTIF) and the chapter and XP level. The user, books, shelf,
// folders, streak, reading time, challenges won and monthly recap come from the API.
// Remove each part when its endpoint exists.

export const mockProfile: UnbuiltProfileSections = {
  unreadNotifications: 3,
  chapter: {
    number: 'VII',
    title: 'The Quiet Explorer',
    nextNumber: 'VIII',
    xp: 640,
    xpToNext: 1000,
  },
};
