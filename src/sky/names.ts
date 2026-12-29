import type { SkyEngine } from './engine.js';
import { chapters } from '../data/index.js';
import { clamp } from './hit.js';
import { digits, placeNumbers, SHORT_LINE, SPOTS, spotAt } from './numbers.js';
import { DOT, DOT_GAP, fold, LEAST_NAME, nameSize, NUMBER_SIZE, rowsOf, splitDots } from './labels.js';

/** A name on the sky, for finding what is under a press. */
export interface NameTag {
  target: { chapter: number } | { group: string };
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Numbers for every star of a chapter: at what zoom and size, and which side of its star each stands. */
interface Numbering {
  key: string;
  size: number;
  spots: Int8Array;
}

/** The eight places around a star. */
const AROUND = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;

/** Letter sizes to try for verse numbers, the best first. */
const NUMBER_SIZES = [13, 12, 11, 10];
/** From here every chapter shows all its numbers, however little of the window it fills. */
const ALL_NUMBERS = 0.6;

type Rect = readonly [x: number, y: number, w: number, h: number];

const TITLE = "'Josefin Sans','Century Gothic',Futura,sans-serif";
const TEXT = 'Inter,system-ui,sans-serif';
const SPACING = 0.12;

/** Names on a few narrow lines for the whole sky, and wider ones close in. */
const NARROW = 17;
const WIDE = 30;
const foldAll = (max: number) =>
  Object.fromEntries(chapters.map((c) => [c.number, fold(c.number, c.title, max)])) as Record<number, string[]>;

/**
 * All the words on the sky. Each finds a place clear of the page's own
 * controls, of the stars, and of every other name. A verse's number is left out
 * where there is none; a chapter always keeps its name or its number.
 */
export class Names {
  tags: NameTag[] = [];
  /** The stars whose number shows, and the verse count that does. */
  numbered: ReadonlySet<number> = new Set();
  count: string | null = null;
  private readonly narrow = foldAll(NARROW);
  private readonly wide = foldAll(WIDE);
  private widths = new Map<string, number>();
  /** From right under a chapter's stars to where its number was last put, for one that is being held. */
  private readonly beside = new Map<number, [number, number]>();
  private readonly numberings = new Map<number, Numbering>();
  /** Chapters still to be worked out: spread over frames, so that none is slow. */
  private late = false;
  private readonly sky: SkyEngine;

  constructor(sky: SkyEngine) {
    this.sky = sky;
  }

  /** Call when a font arrives: text measured before it was measured in another. */
  remeasure(): void {
    this.widths.clear();
    this.numberings.clear();
  }

  private width(g: CanvasRenderingContext2D, text: string): number {
    const key = `${g.font}|${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      if (this.widths.size > 6000) this.widths.clear();
      w = g.measureText(text).width;
      this.widths.set(key, w);
    }
    return w;
  }

  /** `still` when nothing on the sky moves, and this drawing will stay. */
  draw(g: CanvasRenderingContext2D, still = false): void {
    const { cam, W, H, covers } = this.sky;
    const sky = this.sky;
    const tracks = 'letterSpacing' in g;
    const used: Rect[] = [...covers];
    const taken = (x: number, y: number, w: number, h: number) =>
      used.some((u) => x < u[0] + u[2] && x + w > u[0] && y < u[1] + u[3] && y + h > u[1]);
    this.tags = [];
    g.textBaseline = 'middle';
    g.textAlign = 'left';

    const setTitle = (size: number, weight: number) => {
      g.font = `${weight} ${size}px ${TITLE}`;
      if (tracks) g.letterSpacing = `${size * SPACING}px`;
    };
    const plain = () => {
      if (tracks) g.letterSpacing = '0px';
      g.globalAlpha = 1;
    };
    // Where the canvas can't space letters, thin spaces do it.
    const spaced = (t: string) => (tracks ? t : [...t].join('\u200a'));
    const edged = (t: string, x: number, y: number) => {
      g.lineJoin = 'round';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(12,19,32,.82)';
      g.strokeText(t, x, y);
      g.fillText(t, x, y);
    };
    const title = (text: string, x: number, y: number, size: number, edge: boolean) => {
      const { plain: letters, dots } = splitDots(text);
      // Chapter names are plain letters. Only a name that can land on stars gets a dark edge.
      if (edge) edged(letters, x, y);
      else g.fillText(letters, x, y);
      if (!dots.length) return;
      const chars = [...letters];
      // Right under the letters themselves, wherever this font puts their feet.
      const foot = g.measureText('N').actualBoundingBoxDescent;
      const r = Math.max(0.8, size * DOT);
      for (const i of dots) {
        const a = this.width(g, chars.slice(0, i).join(''));
        const b = this.width(g, chars.slice(0, i + 1).join('')) - (tracks ? size * SPACING : 0);
        g.beginPath();
        g.arc(x + (a + b) / 2, y + foot + size * DOT_GAP + r, r, 0, 7);
        if (edge) g.stroke();
        g.fill();
      }
    };
    const titleWidth = (t: string) => this.width(g, splitDots(t).plain);

    const quiet = sky.pulling || sky.focus !== null;

    // The reader's own constellations, under their lowest star.
    if (!sky.focus && !sky.ui.choice) {
      for (const { group, stars } of sky.groups) {
        if (!group.name) continue;
        const x = stars.reduce((s, i) => s + cam.sx(sky.x[i]), 0) / stars.length;
        const y = Math.max(...stars.map((i) => cam.sy(sky.y[i]))) + 24;
        if (y < -40 || y > H + 40 || x < -300 || x > W + 300) continue;
        setTitle(16, 600);
        const text = spaced(group.name.normalize('NFC').toUpperCase());
        const w = titleWidth(text);
        if (!taken(x - w / 2, y - 14, w, 28)) {
          used.push([x - w / 2 - 6, y - 14, w + 12, 28]);
          g.fillStyle = sky.hoverGroup === group.key ? '#ffffff' : '#f0b79f';
          g.globalAlpha = quiet ? 0.3 : 1;
          title(text, x - w / 2, y, 16, true);
          this.tags.push({ target: { group: group.key }, x: x - w / 2, y: y - 14, w, h: 28 });
        }
        plain();
      }
    }

    if (!sky.focus) this.chapterNames(g, used, taken, { setTitle, title, titleWidth, spaced, plain });

    this.verseNumbers(g, used, taken, edged, still);
    this.countVerses(g, taken, edged);
    this.edgeNumbers(g);
    if (this.late) sky.wake();
  }

  /**
   * Every chapter with a star on screen, by name or by number. Names shrink with
   * the sky; once they would be too small to read, all chapters turn to numbers.
   */
  private chapterNames(
    g: CanvasRenderingContext2D,
    used: Rect[],
    taken: (x: number, y: number, w: number, h: number) => boolean,
    pen: {
      setTitle: (size: number, weight: number) => void;
      title: (text: string, x: number, y: number, size: number, edge: boolean) => void;
      titleWidth: (text: string) => number;
      spaced: (text: string) => string;
      plain: () => void;
    },
  ): void {
    const sky = this.sky;
    const { cam, W, H, model } = sky;
    const { z } = cam.view;
    const whole = z < 0.5;
    const size = nameSize(z);
    const numbers = size < LEAST_NAME;
    const numberSize = Math.max(size, NUMBER_SIZE);
    const quiet = sky.pulling;

    // Every star in the window, by chapter: where labels must not stand, and which chapters need one.
    const stars: { x: number; y: number; chapter: number }[] = [];
    const seen = new Map<number, [number, number][]>();
    for (let i = 0; i < model.count; i++) {
      const x = cam.sx(sky.x[i]);
      const y = cam.sy(sky.y[i]);
      if (x < 0 || y < 0 || x > W || y > H) continue;
      const chapter = model.chapterOf[i];
      stars.push({ x, y, chapter });
      if (sky.panels.some((p) => x > p[0] && x < p[0] + p[2] && y > p[1] && y < p[1] + p[3])) continue;
      const own = seen.get(chapter);
      if (own) own.push([x, y]);
      else seen.set(chapter, [[x, y]]);
    }
    const onStars = (x: number, y: number, w: number, h: number) =>
      stars.some((s) => Math.abs(s.x - x) < w / 2 && Math.abs(s.y - y) < h / 2);

    const mark = (c: number, rows: string[], x: number, y: number, px: number) => {
      const hot = sky.hotChapter === c;
      const { at, h } = rowsOf(rows, px);
      const lines = rows.map(pen.spaced);
      const each = lines.map(pen.titleWidth);
      const w = Math.max(...each);
      used.push([x - w / 2 - 6, y - h / 2 - 2, w + 12, h + 4]);
      g.globalAlpha = quiet ? 0.28 : sky.selected !== null || sky.lens !== null ? 0.55 : hot ? 1 : 0.86;
      g.fillStyle = hot ? '#fff8ea' : '#f0cfae';
      lines.forEach((t, n) => pen.title(t, x - each[n] / 2, y - h / 2 + at[n], px, false));
      this.tags.push({ target: { chapter: c }, x: x - w / 2, y: y - h / 2, w, h });
      pen.plain();
      if (!hot) return;
      g.strokeStyle = 'rgba(240,183,159,.9)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x - w / 2, y + h / 2 + 3);
      g.lineTo(x + w / 2, y + h / 2 + 3);
      g.stroke();
    };

    // The full names first, so that a number never takes a name's place.
    const alone: number[] = [];
    for (const { number: c } of chapters) {
      const hot = sky.hotChapter === c;
      // A name stays when the last of its stars has left the window, if no other chapter's stars are close enough
      // to take it for theirs. A number would mark nothing.
      const starless = !seen.has(c) && !hot;
      if (numbers) {
        if (!starless) alone.push(c);
        continue;
      }
      pen.setTitle(size, hot ? 700 : 600);
      const across = (lines: string[]) => Math.max(...lines.map((t) => pen.titleWidth(pen.spaced(t))));
      let rows = (whole ? this.narrow : this.wide)[c];
      // Close in, a phone is too narrow for the long lines.
      if (!whole && across(rows) > W - 16) rows = this.narrow[c];
      const { h } = rowsOf(rows, size);
      const w = across(rows);
      const n = sky.nameIndex(c);
      let x = cam.sx(sky.x[n]);
      // A longer name grows downward, away from its stars.
      const y = cam.sy(sky.y[n]) + Math.max(0, h / 2 - size * 1.24);
      // On the whole sky none runs off the side.
      if (whole) x = clamp(x, w / 2 + 8, W - w / 2 - 8);
      const out = x - w / 2 < 0 || x + w / 2 > W || y - h / 2 < 0 || y + h / 2 > H;
      if (starless && onStars(x, y, w + 120, h + 120)) continue;
      if (!hot && (out || taken(x - w / 2, y - h / 2, w, h) || onStars(x, y, w, h - 4))) {
        if (!starless) alone.push(c);
        continue;
      }
      mark(c, rows, x, y, size);
      // Under the pointer a number opens into the name. It can still be held where the number was.
      const from = hot ? this.beside.get(c) : undefined;
      if (from) {
        const [fx, fy] = this.under(c, numberSize);
        this.tags.push({ target: { chapter: c }, x: fx + from[0] - 8, y: fy + from[1] - 10, w: 16, h: 20 });
      } else this.beside.delete(c);
    }

    // Then a number for each of the rest, right under its own stars or as near as there is room.
    for (const c of alone) {
      const hot = sky.hotChapter === c;
      pen.setTitle(numberSize, hot ? 700 : 600);
      const text = String(c);
      const w = pen.titleWidth(pen.spaced(text));
      const { h } = rowsOf([text], numberSize);
      const [fx, fy] = this.under(c, numberSize);
      const kept = this.beside.get(c);
      const [x, y] =
        hot && kept
          ? [fx + kept[0], fy + kept[1]]
          : this.spotFor(c, fx, fy, w + 4, h, seen.get(c) ?? [], stars, taken);
      if (!hot || !kept) this.beside.set(c, [x - fx, y - fy]);
      mark(c, [text], x, y, numberSize);
    }
  }

  /** The middle of a number right under a chapter's own stars, where there is no doubt whose it is. */
  private under(chapter: number, size: number): [number, number] {
    const { cam } = this.sky;
    const [x, y] = this.sky.footOf(chapter);
    return [cam.sx(x), cam.sy(y) + 8 + size * 0.62];
  }

  /** The free place nearest to right under the stars. There is always one. */
  private spotFor(
    chapter: number,
    fx: number,
    fy: number,
    w: number,
    h: number,
    own: readonly [number, number][],
    stars: readonly { x: number; y: number; chapter: number }[],
    taken: (x: number, y: number, w: number, h: number) => boolean,
  ): [number, number] {
    const { W, H } = this.sky;
    const inside = (x: number, y: number) => x > w / 2 + 4 && x < W - w / 2 - 4 && y > h / 2 + 4 && y < H - h / 2 - 4;
    const free = (x: number, y: number) => inside(x, y) && !taken(x - w / 2, y - h / 2, w, h);
    /** Clear of every star, and nearer to one of its own than to another chapter's. */
    const clear = (x: number, y: number) => {
      let mine = Infinity;
      let other = Infinity;
      for (const s of stars) {
        const dx = Math.abs(s.x - x);
        const dy = Math.abs(s.y - y);
        if (dx < w / 2 + 1 && dy < h / 2) return false;
        const d = dx * dx + dy * dy;
        if (s.chapter !== chapter) other = d < other ? d : other;
        else if (d < mine) mine = d;
      }
      return mine <= other;
    };
    if (free(fx, fy) && clear(fx, fy)) return [fx, fy];

    const ax = clamp(fx, 0, W);
    const ay = clamp(fy, 0, H);
    const far = ([x, y]: readonly [number, number]) => (x - ax) ** 2 + (y - ay) ** 2;
    const [sx, sy] = [w / 2 + 6, h / 2 + 5];
    let beside: [number, number] | null = null;
    let near: [number, number] | null = null;
    let dBeside = Infinity;
    let dNear = Infinity;
    for (const [ox, oy] of own) {
      for (const [mx, my] of AROUND) {
        const x = ox + mx * sx;
        const y = oy + my * sy;
        const d = far([x, y]);
        // The nearest place that is clear, so most need no closer look.
        if (d >= dBeside || !free(x, y)) continue;
        if (d < dNear) [near, dNear] = [[x, y], d];
        if (clear(x, y)) [beside, dBeside] = [[x, y], d];
      }
    }
    if (beside ?? near) return (beside ?? near)!;
    // All of its stars are under the page's controls or other names: the nearest open sky.
    let best: [number, number] = [clamp(fx, w, Math.max(w, W - w)), clamp(fy, h, Math.max(h, H - h))];
    let least = Infinity;
    for (let y = h; y < H; y += 12) {
      for (let x = w; x < W; x += 12) {
        const d = far([x, y]);
        if (d < least && free(x, y)) {
          least = d;
          best = [x, y];
        }
      }
    }
    return best;
  }

  /** Where each of a chapter's numbers goes at this zoom. Null while it is still to be worked out. */
  private numbering(g: CanvasRenderingContext2D, chapter: number, z: number, zk: number, still: boolean): Numbering | null {
    const sky = this.sky;
    const { stars } = sky.model.chapters[chapter];
    // In steps of zoom, so that numbers stand still while a finger wavers.
    const step = Math.round(Math.log(z) * 25);
    const key = `${step}|${sky.arrangement}`;
    const was = this.numberings.get(chapter);
    if (was?.key === key) return was;
    // A chapter moves as one piece, so while something is being moved its numbers can keep their places.
    if (was && !still && was.key.startsWith(`${step}|`)) return was;
    if (!was) {
      if (this.late) return null;
      this.late = true;
    }
    const scale = Math.exp(step / 25);
    const first = was ? Math.max(0, NUMBER_SIZES.indexOf(was.size) - 1) : 0;
    let out: Numbering | null = null;
    for (const size of NUMBER_SIZES.slice(first)) {
      g.font = `600 ${size}px ${TEXT}`;
      const all = stars.map((i) => ({
        x: sky.tx[i] * scale,
        y: sky.ty[i] * scale,
        r: (1 + sky.model.weight[i] * 2.7) * zk,
        w: this.width(g, sky.model.verses[i].id),
      }));
      out = { key, size, spots: placeNumbers(all, size, was?.spots) };
      if (!out.spots.includes(-1)) break;
    }
    this.numberings.set(chapter, out!);
    return out;
  }

  private verseNumbers(
    g: CanvasRenderingContext2D,
    used: Rect[],
    taken: (x: number, y: number, w: number, h: number) => boolean,
    edged: (t: string, x: number, y: number) => void,
    still: boolean,
  ): void {
    const sky = this.sky;
    const { cam, model, W, H } = sky;
    const { z } = cam.view;
    const limit = z > 0.62 ? 260 : z > 0.42 ? 60 : z > 0.28 ? 16 : 0;
    const zk = clamp(z ** 0.42, 0.55, 1.7);
    this.late = false;
    const all = new Map<number, Numbering | null>();
    const allOf = (chapter: number): Numbering | null => {
      if (sky.focus || sky.ui.choice || z < Math.min(ALL_NUMBERS, sky.fillZoom(chapter) * 0.85)) return null;
      let found = all.get(chapter);
      if (found === undefined) all.set(chapter, (found = this.numbering(g, chapter, z, zk, still)));
      return found;
    };
    const wanted: { i: number; x: number; y: number; rank: number; numbering: Numbering | null }[] = [];
    for (const i of model.byWeight) {
      const x = cam.sx(sky.x[i]);
      const y = cam.sy(sky.y[i]);
      if (x < 0 || x > W || y < 0 || y > H) continue;
      const rank = sky.labelRank(i);
      if (rank < 0) continue;
      const numbering = allOf(model.chapterOf[i]);
      if (rank >= 3 || limit > 0 || numbering) wanted.push({ i, x, y, rank, numbering });
    }
    // The chapter the reader is looking at: most of the stars on screen are its own.
    const share = new Map<number, number>();
    for (const n of wanted) {
      if (n.numbering) share.set(model.chapterOf[n.i], (share.get(model.chapterOf[n.i]) ?? 0) + 1);
    }
    const main = [...share].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0])[0];
    // The verse in hand first, then that chapter, then others that show all their numbers, then the best known of the rest.
    const turn = (n: (typeof wanted)[number]) =>
      n.rank >= 5 ? 0 : n.numbering ? (model.chapterOf[n.i] === main ? 1 : 2) : n.rank >= 3 ? 3 : 4;
    wanted.sort((a, b) => turn(a) - turn(b) || b.rank - a.rank);

    interface Placed {
      i: number;
      id: string;
      x: number;
      y: number;
      w: number;
      size: number;
      strong: boolean;
      from: readonly [number, number] | null;
    }
    const placed: Placed[] = [];
    const left: typeof wanted = [];
    let drawn = 0;
    const free = (x: number, y: number, w: number, h: number) =>
      x - w / 2 > 3 && x + w / 2 < W - 3 && y - h / 2 > 1 && y + h / 2 < H - 1 && !taken(x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2);
    const near = wanted.map((n) => [n.x, n.y] as const);
    const place = (n: (typeof wanted)[number], size: number): boolean => {
      const { i, rank, numbering } = n;
      const strong = rank >= 3;
      const taught = sky.taught === i;
      const { id } = model.verses[i];
      g.font = `600 ${size}px ${TEXT}`;
      const w = this.width(g, id);
      const h = digits(size);
      const r = taught ? 20 : (1 + model.weight[i] * 2.7) * zk;
      const own = numbering && !taught ? numbering.spots[model.chapters[model.chapterOf[i]].stars.indexOf(i)] : -1;
      const at = (spot: number) => {
        const [dx, dy] = spotAt(spot, r, w, h);
        return [n.x + dx, n.y + dy] as const;
      };
      let spot = -1;
      if (own >= 0 && free(...at(own), w, h)) spot = own;
      // A star near a control, a name or the window's edge looks for another side.
      const reach = numbering || rank >= 5 ? SPOTS : 4;
      for (let k = 0; spot < 0 && k < reach; k++) {
        const [x, y] = at(k);
        if (!free(x, y, w, h)) continue;
        if (numbering && near.some(([a, b]) => Math.abs(a - x) < w / 2 + 1 && Math.abs(b - y) < h / 2 + 1)) continue;
        spot = k;
      }
      if (spot < 0) {
        if (rank < 5) return false;
        spot = 0;
      }
      const [x, y] = at(spot);
      used.push([x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2]);
      placed.push({ i, id, x, y, w, size, strong, from: spot >= SHORT_LINE ? [n.x, n.y] : null });
      return true;
    };
    const settle = () => {
      const { numbering } = wanted.find((n) => turn(n) === 1) ?? {};
      if (!numbering) return;
      const { stars } = model.chapters[main];
      const own = wanted.filter((n) => turn(n) === 1);
      const slots = own.map((n) => stars.indexOf(n.i));
      const open = (x: number, y: number, w: number, h: number) =>
        free(x, y, w, h) && !near.some(([a, b]) => Math.abs(a - x) < w / 2 + 1 && Math.abs(b - y) < h / 2 + 1);
      for (const size of [...NUMBER_SIZES, 9].filter((s) => s <= numbering.size)) {
        g.font = `600 ${size}px ${TEXT}`;
        const all = own.map((n) => ({
          x: n.x,
          y: n.y,
          r: (1 + model.weight[n.i] * 2.7) * zk,
          w: this.width(g, model.verses[n.i].id),
        }));
        const spots = placeNumbers(all, size, slots.map((s) => numbering.spots[s]), open);
        if (spots.includes(-1) && size > 9) continue;
        numbering.size = size;
        spots.forEach((spot, k) => (numbering.spots[slots[k]] = spot));
        return;
      }
    };
    let settled = !still;
    for (const n of wanted) {
      if (!settled && turn(n) >= 1) {
        // At rest there is time to fit the chapter's numbers around its name and the page's controls.
        settled = true;
        settle();
      }
      if (!n.numbering && n.rank < 3 && drawn >= limit) break;
      if (place(n, n.numbering?.size ?? 13)) {
        if (!n.numbering && n.rank < 3) drawn++;
      } else if (n.numbering) left.push(n);
    }
    for (const n of left) if (!place(n, 10)) place(n, 9);

    for (const p of placed) {
      // Dimmed with its star while something else is in hand, but still there to read.
      g.globalAlpha = p.strong ? 1 : Math.max(0.42, clamp(sky.alpha[p.i], 0, 1) * 0.78);
      if (p.from) {
        g.strokeStyle = 'rgba(236,230,221,.45)';
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(...p.from);
        g.lineTo(clamp(p.from[0], p.x - p.w / 2, p.x + p.w / 2), p.y + Math.sign(p.from[1] - p.y) * digits(p.size) * 0.5);
        g.stroke();
      }
      g.font = `${p.strong ? 600 : 500} ${p.size}px ${TEXT}`;
      g.fillStyle = p.strong ? '#fff4e0' : '#ece6dd';
      edged(p.id, p.x - this.width(g, p.id) / 2, p.y);
    }
    // What a verse is about goes only where no number has to make way for it.
    g.font = `400 13px ${TEXT}`;
    for (const p of placed) {
      const { theme } = model.verses[p.i];
      const show = p.strong ? !sky.ui.choice && sky.taught !== p.i && (z > 0.75 || sky.focus !== null) : z > 1.75;
      if (!theme || !show) continue;
      const w = this.width(g, theme);
      const toRight = p.x >= cam.sx(sky.x[p.i]) - 2;
      const xs = toRight ? [p.x - p.w / 2 + w / 2, p.x + p.w / 2 - w / 2] : [p.x + p.w / 2 - w / 2, p.x - p.w / 2 + w / 2];
      const at = xs.flatMap((x) => [[x, p.y + 17], [x, p.y - 17]] as const).find(([x, y]) => free(x, y, w, 13));
      if (!at) continue;
      used.push([at[0] - w / 2 - 1, at[1] - 8, w + 2, 16]);
      g.globalAlpha = p.strong ? 1 : clamp(sky.alpha[p.i], 0, 1) * 0.72;
      g.fillStyle = '#cfc4b4';
      edged(theme, at[0] - w / 2, at[1]);
    }
    g.globalAlpha = 1;
    this.numbered = new Set(placed.map((p) => p.i));
  }

  /** How many verses the chapter under the hand has, beside its name. */
  private countVerses(
    g: CanvasRenderingContext2D,
    taken: (x: number, y: number, w: number, h: number) => boolean,
    edged: (t: string, x: number, y: number) => void,
  ): void {
    const { hotChapter, model, W, H } = this.sky;
    this.count = null;
    const tag = this.tags.find((t) => 'chapter' in t.target && t.target.chapter === hotChapter);
    if (hotChapter === null || !tag) return;
    const text = `${model.chapters[hotChapter].stars.length} verses`;
    g.font = `500 13px ${TEXT}`;
    const w = this.width(g, text);
    const [mx, my] = [tag.x + tag.w / 2, tag.y + tag.h / 2];
    const places = [
      [tag.x + tag.w + 12, my], [tag.x - w - 12, my], [mx - w / 2, tag.y + tag.h + 16], [mx - w / 2, tag.y - 14],
    ] as const;
    const inside = places.filter(([x, y]) => x > 4 && x + w < W - 4 && y > 12 && y < H - 12);
    const at = inside.find(([x, y]) => !taken(x - 2, y - 8, w + 4, 16)) ?? inside[0];
    if (!at) return;
    g.globalAlpha = 1;
    g.fillStyle = '#cfc4b4';
    edged(text, at[0], at[1]);
    this.count = text;
  }

  /** Likely verses past the edge of the window, while a line is in the hand. */
  private edgeNumbers(g: CanvasRenderingContext2D): void {
    for (const e of this.sky.edgeVerses) {
      const text = this.sky.model.verses[e.star].id;
      g.font = `600 13px ${TEXT}`;
      const w = this.width(g, text);
      const hot = this.sky.hotEdge === e.star;
      g.fillStyle = hot ? '#ece6dd' : 'rgba(33,29,25,.94)';
      g.strokeStyle = '#6b5e4c';
      g.lineWidth = 1;
      g.beginPath();
      g.roundRect(e.x - w / 2 - 12, e.y - 15, w + 24, 30, 15);
      g.fill();
      g.stroke();
      g.fillStyle = hot ? '#211d19' : '#f0b79f';
      g.fillText(text, e.x - w / 2, e.y + 1);
      g.save();
      g.translate(e.x + Math.cos(e.angle) * (w / 2 + 19), e.y + Math.sin(e.angle) * 22);
      g.rotate(e.angle);
      g.beginPath();
      g.moveTo(5, 0);
      g.lineTo(-3, -4);
      g.lineTo(-3, 4);
      g.fillStyle = '#f0b79f';
      g.fill();
      g.restore();
    }
  }
}
