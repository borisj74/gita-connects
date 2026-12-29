import type { Verse } from './types.js';

/**
 * Whether a verse answers a search: by number, chapter, theme, concept or
 * transliteration. `q` is already trimmed and lower case. The toolbar search,
 * "Connect to…" and the sky's search all use this, so they find the same verses.
 */
export function matchesVerse(q: string, v: Verse): boolean {
  return (
    v.id.includes(q)
    || `chapter ${v.chapter}`.includes(q)
    || !!v.theme?.toLowerCase().includes(q)
    || v.concepts.some((c) => c.toLowerCase().includes(q))
    || v.transliteration.toLowerCase().includes(q)
  );
}
