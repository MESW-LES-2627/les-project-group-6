import type { UnbuiltProfileSections } from '@/types/profile';

// Mock data only for the profile section whose feature is not built yet: the chapter and
// XP level. The user, books, shelf, folders, streak, reading time, challenges won,
// notifications and monthly recap come from the API. Remove it when its endpoint exists.

export const mockProfile: UnbuiltProfileSections = {
  chapter: {
    number: 'VII',
    title: 'The Quiet Explorer',
    nextNumber: 'VIII',
    xp: 640,
    xpToNext: 1000,
  },
};
