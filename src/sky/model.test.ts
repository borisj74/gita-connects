import { describe, it, expect } from 'vitest';
import { chapters, connections, verses } from '../data/index.js';
import { normalizeTypeId } from '../connectionTypes.js';
import { nameHome, skyModel as sky, starHome } from './model.js';
import { CHAPTER_PLACES, STAR_PLACES } from './layout.generated.js';
import { DOT, DOT_GAP, fold, LEAST_NAME, nameSize, rowsOf, splitDots } from './labels.js';

describe('the sky', () => {
  it('has a star for every verse and a place for every star', () => {
    expect(sky.count).toBe(701);
    expect(sky.count).toBe(verses.length);
    expect(Object.keys(STAR_PLACES)).toHaveLength(verses.length);
    expect(CHAPTER_PLACES).toHaveLength(18);
  });

  it('draws a chapter figure only from links in the app data', () => {
    const real = new Set(
      connections.flatMap((c) => {
        const type = normalizeTypeId(c.type);
        return [`${c.from} ${c.to} ${type}`, `${c.to} ${c.from} ${type}`];
      }),
    );
    const figure = sky.links.filter((l) => l.figure);
    expect(figure.length).toBeGreaterThan(600);
    for (const l of figure) {
      expect(real.has(`${sky.verses[l.i].id} ${sky.verses[l.j].id} ${l.type}`)).toBe(true);
      expect(sky.chapterOf[l.i]).toBe(sky.chapterOf[l.j]);
    }
  });

  it('shows every app link and invents none', () => {
    expect(sky.links).toHaveLength(connections.length);
  });

  it('names every chapter exactly as the app does', () => {
    expect(chapters).toHaveLength(18);
    for (const c of chapters) {
      expect(sky.chapters[c.number].title).toBe(c.title);
      // What is drawn, folded onto lines, still reads as the whole title.
      for (const max of [17, 30]) {
        expect(fold(c.number, c.title, max).join(' ')).toBe(`${c.number} ${c.title.normalize('NFC').toUpperCase()}`);
      }
    }
  });

  it('keeps every star apart from its neighbours, wide and tall', () => {
    for (const tall of [false, true]) {
      const at = sky.verses.map((_, i) => starHome(sky, i, tall));
      let least = Infinity;
      for (let i = 0; i < at.length; i++) {
        for (let j = i + 1; j < at.length; j++) {
          least = Math.min(least, Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]));
        }
      }
      expect(least).toBeGreaterThan(30);
    }
  });

  it('moves a chapter as one piece on a tall window', () => {
    const [a, b] = sky.chapters[7].stars;
    const wide = [starHome(sky, a, false), starHome(sky, b, false)];
    const tall = [starHome(sky, a, true), starHome(sky, b, true)];
    expect(tall[0][0] - wide[0][0]).toBeCloseTo(tall[1][0] - wide[1][0]);
    expect(tall[0][1] - wide[0][1]).toBeCloseTo(tall[1][1] - wide[1][1]);
    expect(nameHome(7, true)).not.toEqual(nameHome(7, false));
  });
});

describe('chapter names on the sky', () => {
  it('keeps the number with the first word and a dash with the word before it', () => {
    const lines = fold(4, 'Knowledge – The Fire', 12);
    expect(lines[0].startsWith('4 KNOWLEDGE –')).toBe(true);
    expect(lines.some((l) => l.startsWith('–'))).toBe(false);
  });

  it('draws letters the font lacks as a plain letter and a dot', () => {
    expect(splitDots('KṚṢṆA')).toEqual({ plain: 'KRSNA', dots: [1, 2, 3] });
    expect(splitDots('GĪTĀ')).toEqual({ plain: 'GĪTĀ', dots: [] });
  });

  it('leaves only letters Josefin Sans has', () => {
    for (const c of chapters) {
      const { plain } = splitDots(c.title.normalize('NFC').toUpperCase());
      expect(plain).toMatch(/^[A-ZĀĪŪÑ0-9 ,.'’():;–—-]+$/);
    }
  });

  it('puts air below a line with dots, so they read as its own', () => {
    for (const size of [9, 12, 19]) {
      const plain = rowsOf(['ACTION IN', 'CONSCIOUSNESS'], size);
      const dotted = rowsOf(['ACTION IN KṚṢṆA', 'CONSCIOUSNESS'], size);
      const step = dotted.at[1] - dotted.at[0];
      expect(step).toBeGreaterThan(plain.at[1] - plain.at[0]);
      // Letters stand 0.7 of their size high. The dot is nearer to the ones above it.
      const below = step - size * (0.7 + DOT_GAP + DOT * 2);
      expect(below).toBeGreaterThan(size * DOT_GAP * 3);
    }
  });

  it('shrink steadily all the way out, in step with the sky once it is far', () => {
    let last = nameSize(2.6);
    for (let z = 2.59; z > 0.05; z -= 0.01) {
      const size = nameSize(z);
      expect(size).toBeLessThanOrEqual(last);
      // No jump: a hundredth of zoom never changes the letters by more than half a pixel.
      expect(last - size).toBeLessThan(0.5);
      last = size;
    }
    expect(nameSize(0.24) / nameSize(0.12)).toBeCloseTo(2);
    expect(nameSize(0.4)).toBeCloseTo(9.5 + 9 * 0.4);
    expect(nameSize(0.2)).toBeLessThan(LEAST_NAME);
  });
});
