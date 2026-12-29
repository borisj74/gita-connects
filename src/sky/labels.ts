/**
 * Chapter names on the sky: spaced capitals on a few short lines, like the
 * names on a star map.
 */

/**
 * The number and name, folded onto a few lines of even width, each at most
 * about `max` letters. The number stays with the first word, and a dash with
 * the word before it.
 */
export function fold(number: number, name: string, max: number): string[] {
  const words = name
    .normalize('NFC')
    .toUpperCase()
    .split(' ')
    .reduce<string[]>((out, w) => {
      if (w === '–') out[out.length - 1] += ' –';
      else out.push(w);
      return out;
    }, []);
  words[0] = `${number} ${words[0]}`;

  let best: { cost: number; lines: string[] } | null = null;
  const tryFrom = (k: number, lines: string[]) => {
    if (k === words.length) {
      const sizes = lines.map((l) => l.length);
      const widest = Math.max(...sizes);
      const cost =
        sizes.reduce((sum, n) => sum + Math.max(0, n - max) ** 2 * 50 + (widest - n) ** 2, 0) +
        lines.length * max * 6;
      if (!best || cost < best.cost) best = { cost, lines };
      return;
    }
    tryFrom(k + 1, [...lines.slice(0, -1), `${lines[lines.length - 1]} ${words[k]}`]);
    tryFrom(k + 1, [...lines, words[k]]);
  };
  tryFrom(1, [words[0]]);
  return best!.lines;
}

/**
 * Josefin Sans has Ā and Ī but none of these. The plain letter is drawn and
 * the dot added under it, so a word never changes font halfway.
 */
const DOTTED: Record<string, string> = { Ṛ: 'R', Ṣ: 'S', Ṇ: 'N', Ṭ: 'T', Ḍ: 'D', Ḥ: 'H', Ḷ: 'L', Ṃ: 'M' };

export function splitDots(text: string): { plain: string; dots: number[] } {
  const letters = [...text];
  return {
    plain: letters.map((l) => DOTTED[l] ?? l).join(''),
    dots: letters.flatMap((l, i) => (DOTTED[l] ? [i] : [])),
  };
}

/** Where the names begin to shrink in step with the constellations. */
const FOLLOW = 5 / 18;
/** Below this size a name can't be read, and every chapter shows its number instead. */
export const LEAST_NAME = 9;
/** A number standing alone never gets smaller than this. */
export const NUMBER_SIZE = 12;

/** How big chapter names are at this zoom. Below LEAST_NAME none is shown. */
export const nameSize = (z: number): number => (z < FOLLOW ? (12 * z) / FOLLOW : Math.min(19, 9.5 + 9 * z));

/** In parts of the letters' size: from one line to the next, the dot under a letter, and the air above and below it. */
const LINE = 1.24;
export const DOT = 0.07;
export const DOT_GAP = 0.075;
const DOT_ROOM = 0.2;

/** How far down each line of a name goes from its top, to the line's middle, and how high it all is. */
export function rowsOf(lines: readonly string[], size: number): { at: number[]; h: number } {
  const at: number[] = [];
  let y = 0;
  for (const text of lines) {
    at.push(y + (size * LINE) / 2);
    // A line with dots pushes the next one down, so nobody reads them as belonging to it.
    y += size * (LINE + (splitDots(text).dots.length ? DOT_ROOM : 0));
  }
  return { at, h: y };
}

/** The app's own words about a verse, without the marks for emphasis. */
export const inOurWords = (text: string) => text.replace(/\*/g, '');
