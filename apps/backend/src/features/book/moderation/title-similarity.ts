/** Lowercase, without accents, only letters, digits and single spaces. */
export function foldTitle(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// The trigrams of each word, padded like pg_trgm ("dune" -> "  d", " du", "dun", "une", "ne ").
function trigrams(folded: string): Set<string> {
  const grams = new Set<string>();
  for (const word of folded.split(' ').filter(Boolean)) {
    const padded = `  ${word} `;
    for (let i = 0; i + 3 <= padded.length; i += 1) grams.add(padded.slice(i, i + 3));
  }
  return grams;
}

/** pg_trgm's `similarity` on folded titles: shared trigrams over all trigrams, from 0 to 1. */
export function titleSimilarity(a: string, b: string): number {
  const left = trigrams(foldTitle(a));
  const right = trigrams(foldTitle(b));
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const gram of left) if (right.has(gram)) shared += 1;
  return shared / (left.size + right.size - shared);
}
