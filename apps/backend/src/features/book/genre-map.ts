// F-EXP-06 (#218): maps Open Library subjects onto a fixed list of genres. A subject that maps
// to no genre is a theme ("dragons"); noise subjects ("fiction", "large type books") are kept
// in the database but never shown or scored.

export const GENRES = [
  'Fantasy',
  'Science Fiction',
  'Mystery',
  'Thriller',
  'Romance',
  'Horror',
  'Historical',
  'Biography',
  'Classics',
  'Young Adult',
  'Children',
  'Poetry',
  'Non-fiction',
  'Self-help',
  'Comics',
] as const;

export type Genre = (typeof GENRES)[number];

/** How many subjects of one book are stored. */
export const MAX_SUBJECTS_PER_BOOK = 30;

// First match wins, so the more specific keywords come first: science fiction before fantasy,
// and a story's genre before its audience ("juvenile fantasy" is Fantasy).
const RULES: readonly [RegExp, Genre][] = [
  [/science fiction|sci-fi|\bdystopi|space opera|time travel|cyberpunk/, 'Science Fiction'],
  [/fantasy|\bmagic\b|wizards|dragons fiction|fairy tales/, 'Fantasy'],
  [/mystery|detective|crime fiction|whodunit/, 'Mystery'],
  [/thriller|suspense|espionage|spy stories/, 'Thriller'],
  [/romance|love stories/, 'Romance'],
  [/horror|ghost stories|vampires|supernatural fiction/, 'Horror'],
  [/historical fiction|history, fiction|^history\b|\bhistory$/, 'Historical'],
  [/biography|autobiography|memoir/, 'Biography'],
  [/classic literature|^classics?$|literary classics/, 'Classics'],
  [/poetry|poems/, 'Poetry'],
  [/self-help|self-actualization|personal development|success/, 'Self-help'],
  [/comic|graphic novel|manga/, 'Comics'],
  [/young adult|\bteen/, 'Young Adult'],
  [/juvenile|children|picture books|nursery/, 'Children'],
  [/nonfiction|non-fiction|essays|science$|philosophy|psychology|economics/, 'Non-fiction'],
];

const NOISE = new Set([
  'fiction',
  'general',
  'literature',
  'large type books',
  'accessible book',
  'protected daisy',
  'in library',
  'media tie-in',
  'novel',
  'novels',
  'english fiction',
  'american fiction',
  'fiction, general',
  'translations into english',
  'open library staff picks',
  'lending library',
  'long now manual for civilization',
]);
const NOISE_PATTERNS = [/^nyt:/, /^accessible book/, /^protected daisy/, /^reading level/, /^\d/];

export interface ClassifiedSubject {
  /** Lower-cased and trimmed: the key a subject is stored under. */
  name: string;
  genre: Genre | null;
  isNoise: boolean;
}

/** The subject as stored, or null for a blank one. */
export function classifySubject(raw: string): ClassifiedSubject | null {
  const name = raw.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!name) return null;
  if (NOISE.has(name) || NOISE_PATTERNS.some((p) => p.test(name))) {
    return { name, genre: null, isNoise: true };
  }
  const genre = RULES.find(([pattern]) => pattern.test(name))?.[1] ?? null;
  return { name, genre, isNoise: false };
}

/** The first `max` distinct non-noise subjects, in the catalogue's order. */
export function pickSubjects(
  raw: readonly string[],
  max = MAX_SUBJECTS_PER_BOOK,
): ClassifiedSubject[] {
  const picked = new Map<string, ClassifiedSubject>();
  for (const value of raw) {
    if (picked.size >= max) break;
    const subject = classifySubject(value);
    if (subject && !subject.isNoise && !picked.has(subject.name)) {
      picked.set(subject.name, subject);
    }
  }
  return [...picked.values()];
}
