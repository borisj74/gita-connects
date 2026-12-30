import { expect, it } from 'vitest';
import { verses } from '../data/index.js';
import { REPEATS, repeatsOf } from './repeats.js';
import { exact, scholarly } from './words.js';

const RUN = 5;

it('has every pair of verses that share five or more words in a row, and no other', () => {
  const lines = verses.map((v) => {
    const words = scholarly(v.transliteration).toLowerCase().match(/[\p{L}\p{M}'’]+/gu)!.map((w) => exact(w).replace(/'/g, ''));
    const speaker = words.indexOf('uvāca');
    // Who speaks takes up to three words. 1.25 and 2.10 have the word in the verse itself.
    return speaker > 0 && speaker < 3 && /^(arjuna|sañjaya|dhṛtarāśtra|śrī)$/.test(words[0]) ? words.slice(speaker + 1) : words;
  });
  const places = new Map<string, number[]>();
  lines.forEach((words, i) => {
    for (let n = 0; n + RUN <= words.length; n++) {
      const run = words.slice(n, n + RUN).join(' ');
      places.set(run, [...(places.get(run) ?? []), i]);
    }
  });
  const pairs = new Set<string>();
  for (const at of places.values()) {
    for (const a of at) for (const b of at) if (a < b) pairs.add(`${verses[a].id} ${verses[b].id}`);
  }
  expect([...pairs].sort()).toEqual(REPEATS.map((p) => p.join(' ')).sort());
});

it('names the other verse from both sides', () => {
  expect([repeatsOf('2.58'), repeatsOf('2.68'), repeatsOf('2.47')]).toEqual([['2.68'], ['2.58'], []]);
});
