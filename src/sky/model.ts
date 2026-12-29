import { verses, chapters, connections } from '../data/index.js';
import { normalizeTypeId } from '../connectionTypes.js';
import type { Verse } from '../types.js';
import { CHAPTER_PLACES, STAR_PLACES } from './layout.generated.js';

/** One of the app's own links, between two stars by index. */
export interface SkyLink {
  i: number;
  j: number;
  type: string;
  why: string;
  /** 0 for the first link between two verses, then 1, 2… so they don't overlap. */
  lane: number;
  /** Part of a chapter's figure: the first link between two verses of one chapter. */
  figure: boolean;
}

export interface SkyChapter {
  number: number;
  /** The app's title for the chapter, in full. */
  title: string;
  stars: number[];
  /** The middle and the lowest star of the figure, on a wide window. */
  footX: number;
  footY: number;
}

export interface SkyModel {
  count: number;
  verses: Verse[];
  at: ReadonlyMap<string, number>;
  /** Chapter number of each star. */
  chapterOf: number[];
  links: SkyLink[];
  /** For each star, the indexes of its links. */
  linksOf: number[][];
  /** For each star, 0 (few links) to 1 (the most). */
  weight: Float64Array;
  /** For each star, a fixed random number from 0 to 1. */
  phase: Float64Array;
  /** Index 0 is empty, so chapter n sits at n. */
  chapters: SkyChapter[];
  /** Star indexes, most linked first. */
  byWeight: number[];
}

const pairOf = (i: number, j: number) => `${Math.min(i, j)}-${Math.max(i, j)}`;

/** The sky's stars and lines, all from the app's own verses, chapters and links. */
export function buildModel(): SkyModel {
  const placed = verses.filter((v) => STAR_PLACES[v.id]);
  const at = new Map(placed.map((v, i) => [v.id, i]));
  const chapterOf = placed.map((v) => v.chapter);
  const linksOf: number[][] = placed.map(() => []);
  const seen = new Map<string, number>();
  const links: SkyLink[] = [];
  for (const c of connections) {
    const i = at.get(c.from);
    const j = at.get(c.to);
    if (i === undefined || j === undefined || i === j) continue;
    const pair = pairOf(i, j);
    const lane = seen.get(pair) ?? 0;
    seen.set(pair, lane + 1);
    linksOf[i].push(links.length);
    linksOf[j].push(links.length);
    links.push({
      i,
      j,
      type: normalizeTypeId(c.type),
      why: c.description,
      lane,
      figure: lane === 0 && chapterOf[i] === chapterOf[j],
    });
  }
  const most = Math.max(2, ...linksOf.map((l) => l.length));
  const weight = Float64Array.from(linksOf, (l) => Math.sqrt(Math.max(0, l.length - 1) / (most - 1)));
  const phase = Float64Array.from(placed, (_, i) => {
    const s = Math.sin(i * 91.7) * 43758.5;
    return s - Math.floor(s);
  });
  const skyChapters: SkyChapter[] = [{ number: 0, title: '', stars: [], footX: 0, footY: 0 }];
  for (const c of chapters) {
    const stars = chapterOf.flatMap((n, i) => (n === c.number ? [i] : []));
    const xs = stars.map((i) => STAR_PLACES[placed[i].id][0]);
    skyChapters[c.number] = {
      number: c.number,
      title: c.title,
      stars,
      footX: (Math.min(...xs) + Math.max(...xs)) / 2,
      footY: Math.max(...stars.map((i) => STAR_PLACES[placed[i].id][1])),
    };
  }
  return {
    count: placed.length,
    verses: placed,
    at,
    chapterOf,
    links,
    linksOf,
    weight,
    phase,
    chapters: skyChapters,
    byWeight: placed.map((_, i) => i).sort((p, q) => weight[q] - weight[p]),
  };
}

export const skyModel: SkyModel = buildModel();

/** Where a star starts, before the reader moves anything. */
export function starHome(model: SkyModel, i: number, tall: boolean): [number, number] {
  const [x, y] = STAR_PLACES[model.verses[i].id];
  const c = CHAPTER_PLACES[model.chapterOf[i] - 1];
  return tall ? [x + c.sx, y + c.sy] : [x, y];
}

/** Where a chapter's name starts. */
export function nameHome(chapter: number, tall: boolean): [number, number] {
  const c = CHAPTER_PLACES[chapter - 1];
  return tall ? [c.tx, c.ty] : [c.x, c.y];
}

/** Right under a chapter's own stars, where its number goes when its name has no room. */
export function footHome(model: SkyModel, chapter: number, tall: boolean): [number, number] {
  const c = CHAPTER_PLACES[chapter - 1];
  const { footX, footY } = model.chapters[chapter];
  return tall ? [footX + c.sx, footY + c.sy] : [footX, footY];
}
