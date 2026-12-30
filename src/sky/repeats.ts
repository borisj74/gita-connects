/**
 * Verses that share five or more words in a row, not counting who speaks. The
 * parts of a word written with hyphens count as words. Worked out once from the
 * transliteration in src/data/verses; repeats.test.ts works them out again.
 */
export const REPEATS: readonly (readonly [string, string])[] = [
  ['2.58', '2.68'],
  ['3.23', '4.11'],
  ['3.35', '18.47'],
  ['8.21', '15.6'],
  ['9.34', '18.65'],
  ['11.18', '11.38'],
  ['12.6', '18.57'],
  ['12.14', '12.16'],
  ['16.18', '18.53'],
  ['18.3', '18.5'],
];

/** The verses that repeat words of this one. */
export const repeatsOf = (id: string): string[] =>
  REPEATS.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));
