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

/** The app's own words about a verse, without the marks for emphasis. */
export const inOurWords = (text: string) => text.replace(/\*/g, '');
