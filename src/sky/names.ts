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
/** The largest a name gets when it is kept at the edge of the window. */
const EDGE_NAME = 16;
/** From here every chapter shows all its numbers, however little of the window it fills. */
const ALL_NUMBERS = 0.6;

type Rect = readonly [x: number, y: number, w: number, h: number];
type Taken = (x: number, y: number, w: number, h: number) => boolean;

/** A chapter's name or number, or the name of one of the reader's own constellations, where it was laid out. */
interface Title extends NameTag {
  rows: string[];
  /** How wide each row is. */
  each: number[];
  size: number;
  /** What it moves with, and where that was then. */
  from: readonly [number, number];
  /** Kept at the edge of the window, because its own place is outside. */
  edge: boolean;
}

/** A verse's number, by its distance from the star. */
interface StarNumber {
  i: number;
  dx: number;
  dy: number;
  w: number;
  size: number;
  /** Joined to its star by a short line. */
  joined: boolean;
}

interface Theme {
  i: number;
  dx: number;
  dy: number;
  w: number;
}

/** The stars in the reader's hand, for drawing them apart from the rest of the sky. */
export interface Held {
  chapter: number | null;
  stars: ReadonlySet<number>;
}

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
  private titles: Title[] = [];
  private shown: StarNumber[] = [];
  private themes: Theme[] = [];
  private countAt: readonly [number, number] = [0, 0];
  /** The numbers as last worked out at rest, and at what zoom. While the sky moves they stay by their stars. */
  private settled: StarNumber[] = [];
  private settledThemes: Theme[] = [];
  private settledZoom = 1;
  /** What the words were last laid out for. */
  private laidFor: readonly unknown[] | null = null;
  /** Numbers that have just been worked out, and how far they have come in, from 0 to 1. */
  private fresh: ReadonlySet<number> = new Set();
  private comeIn = 1;
  private used: Rect[] = [];
  private readonly narrow = foldAll(NARROW);
  private readonly wide = foldAll(WIDE);
  private widths = new Map<string, number>();
  /** From right under a chapter's stars to where its number was last put, for one that is being held. */
  private readonly beside = new Map<number, [number, number]>();
  /** Where a name was last kept at the edge. */
  private pinned: { chapter: number; x: number; y: number } | null = null;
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
    this.laidFor = null;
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

  /** Lay the words out and draw them. `still` when nothing on the sky moves. */
  draw(g: CanvasRenderingContext2D, still = false): void {
    this.lay(g, still);
    this.paint(g);
  }

  /** Everything a layout depends on once the sky is at rest. */
  private reasons(): readonly unknown[] {
    const { cam, W, H, arrangement, covers, panels, hotChapter, hoverGroup, pulling, focus, ui, centre, caught, taught, groups } = this.sky;
    const { x, y, z, cx, cy } = cam.view;
    return [x, y, z, cx, cy, W, H, arrangement, covers, panels, hotChapter, hoverGroup, pulling, focus, ui.choice, centre, caught, taught, groups];
  }

  /**
   * Find every word its place. Verse numbers are worked out only once the sky is
   * at rest: while it moves they keep their places beside their stars.
   */
  lay(g: CanvasRenderingContext2D, still: boolean): void {
    const sky = this.sky;
    const reasons = still ? this.reasons() : null;
    if (reasons && this.laidFor?.every((r, k) => r === reasons[k])) return;
    const used: Rect[] = [...sky.covers];
    const taken: Taken = (x, y, w, h) => used.some((u) => x < u[0] + u[2] && x + w > u[0] && y < u[1] + u[3] && y + h > u[1]);
    this.used = used;
    this.titles = [];
    this.tags = [];
    this.late = false;
    this.ownNames(g, used, taken);
    if (!sky.focus) this.chapterNames(g, used, taken);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    if (still) this.verseNumbers(g, used, taken);
    else this.keepNumbers(g, taken);
    this.countVerses(g, taken);
    this.numbered = new Set(this.shown.map((n) => n.i));
    this.laidFor = this.late ? null : reasons;
    if (this.late) sky.wake();
  }

  /** New numbers fade in. Returns whether any still is. */
  step(frames: number, instant: boolean): boolean {
    if (this.comeIn >= 1) return false;
    this.comeIn = instant ? 1 : Math.min(1, this.comeIn + frames / 11);
    return true;
  }

  /** Whether a small thing at this place would touch no word or control. */
  isClear(x: number, y: number, r: number): boolean {
    return !this.used.some((u) => x + r > u[0] && x - r < u[0] + u[2] && y + r > u[1] && y - r < u[1] + u[3]);
  }

  private setTitle(g: CanvasRenderingContext2D, size: number, weight: number): void {
    g.font = `${weight} ${size}px ${TITLE}`;
    if ('letterSpacing' in g) g.letterSpacing = `${size * SPACING}px`;
  }

  /** Where the canvas can't space letters, thin spaces do it. */
  private spaced(g: CanvasRenderingContext2D, text: string): string {
    return 'letterSpacing' in g ? text : [...text].join('\u200a');
  }

  private titleWidth(g: CanvasRenderingContext2D, text: string): number {
    return this.width(g, splitDots(this.spaced(g, text)).plain);
  }

  /** What a name moves with: its chapter, or the reader's stars. */
  private anchor(target: NameTag['target']): readonly [number, number] {
    const { cam, x, y, groups, nameIndex } = this.sky;
    if ('chapter' in target) {
      const n = nameIndex(target.chapter);
      return [cam.sx(x[n]), cam.sy(y[n])];
    }
    const stars = groups.find((q) => q.group.key === target.group)?.stars ?? [];
    if (!stars.length) return [0, 0];
    return [stars.reduce((s, i) => s + cam.sx(x[i]), 0) / stars.length, Math.max(...stars.map((i) => cam.sy(y[i])))];
  }

  private isHeld(target: NameTag['target'], held: Held): boolean {
    if ('chapter' in target) return target.chapter === held.chapter;
    return !!this.sky.groups.find((q) => q.group.key === target.group)?.stars.some((i) => held.stars.has(i));
  }

  /** Draw the words where they were laid out, or have been carried since. `which` leaves out the held ones, or all others. */
  paint(g: CanvasRenderingContext2D, held: Held | null = null, which: 'held' | 'rest' = 'rest'): void {
    const sky = this.sky;
    const { cam, W, H, x, y, alpha, model, hotChapter } = sky;
    const wanted = (inHand: boolean) => !held || inHand === (which === 'held');
    const tracks = 'letterSpacing' in g;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    const edged = (t: string, px: number, py: number) => {
      g.lineJoin = 'round';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(12,19,32,.82)';
      g.strokeText(t, px, py);
      g.fillText(t, px, py);
    };
    const title = (text: string, px: number, py: number, size: number, edge: boolean) => {
      const { plain: letters, dots } = splitDots(text);
      // Chapter names are plain letters. Only a name that can land on stars gets a dark edge.
      if (edge) edged(letters, px, py);
      else g.fillText(letters, px, py);
      if (!dots.length) return;
      const chars = [...letters];
      // Right under the letters themselves, wherever this font puts their feet.
      const foot = g.measureText('N').actualBoundingBoxDescent;
      const r = Math.max(0.8, size * DOT);
      for (const i of dots) {
        const a = this.width(g, chars.slice(0, i).join(''));
        const b = this.width(g, chars.slice(0, i + 1).join('')) - (tracks ? size * SPACING : 0);
        g.beginPath();
        g.arc(px + (a + b) / 2, py + foot + size * DOT_GAP + r, r, 0, 7);
        if (edge) g.stroke();
        g.fill();
      }
    };
    /** How far a name has been carried since it was laid out. */
    const carried = (t: Title): [number, number] => {
      const [ax, ay] = this.anchor(t.target);
      const [dx, dy] = [ax - t.from[0], ay - t.from[1]];
      if (!t.edge) return [dx, dy];
      // One at the edge follows only a hand that holds the name itself.
      if (!sky.heldByName) return [0, 0];
      return [clamp(t.x + dx, 8, Math.max(8, W - t.w - 8)) - t.x, clamp(t.y + dy, 8, Math.max(8, H - t.h - 8)) - t.y];
    };

    const quiet = sky.pulling || sky.focus !== null;
    for (const t of this.titles) {
      if (!wanted(!!held && this.isHeld(t.target, held))) continue;
      const own = 'group' in t.target;
      const hot = 'chapter' in t.target ? hotChapter === t.target.chapter : sky.hoverGroup === t.target.group;
      const [dx, dy] = carried(t);
      const mx = t.x + t.w / 2 + dx;
      const top = t.y + dy;
      this.setTitle(g, t.size, own ? 600 : hot ? 700 : 600);
      if (own) {
        g.globalAlpha = quiet ? 0.3 : 1;
        g.fillStyle = hot ? '#ffffff' : '#f0b79f';
        title(this.spaced(g, t.rows[0]), t.x + dx, top + t.h / 2, t.size, true);
        continue;
      }
      g.globalAlpha = sky.pulling ? 0.28 : sky.selected !== null || sky.lens !== null ? 0.55 : hot ? 1 : 0.86;
      g.fillStyle = hot ? '#fff8ea' : '#f0cfae';
      const { at } = rowsOf(t.rows, t.size);
      t.rows.forEach((row, n) => title(this.spaced(g, row), mx - t.each[n] / 2, top + at[n], t.size, false));
      g.globalAlpha = 1;
      if (hot) {
        g.strokeStyle = 'rgba(240,183,159,.9)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(t.x + dx, top + t.h + 3);
        g.lineTo(t.x + dx + t.w, top + t.h + 3);
        g.stroke();
      }
    }
    if (tracks) g.letterSpacing = '0px';

    // Numbers that no longer fit go as the sky shrinks away from where they were worked out.
    const room = clamp((cam.view.z / this.settledZoom - 0.55) / 0.3, 0, 1);
    for (const n of this.shown) {
      if (!wanted(!!held && held.stars.has(n.i))) continue;
      const strong = sky.labelRank(n.i) >= 3;
      // Dimmed with its star while something else is in hand, but still there to read.
      g.globalAlpha = (strong ? 1 : Math.max(0.42, clamp(alpha[n.i], 0, 1) * 0.78) * room) * (this.fresh.has(n.i) ? this.comeIn : 1);
      if (g.globalAlpha === 0) continue;
      const [sx, sy] = [cam.sx(x[n.i]), cam.sy(y[n.i])];
      const [px, py] = [sx + n.dx, sy + n.dy];
      if (n.joined) {
        g.strokeStyle = 'rgba(236,230,221,.45)';
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(sx, sy);
        g.lineTo(clamp(sx, px - n.w / 2, px + n.w / 2), py + Math.sign(sy - py) * digits(n.size) * 0.5);
        g.stroke();
      }
      const { id } = model.verses[n.i];
      g.font = `${strong ? 600 : 500} ${n.size}px ${TEXT}`;
      g.fillStyle = strong ? '#fff4e0' : '#ece6dd';
      edged(id, px - this.width(g, id) / 2, py);
    }
    g.font = `400 13px ${TEXT}`;
    for (const t of this.themes) {
      if (!wanted(!!held && held.stars.has(t.i))) continue;
      const strong = sky.labelRank(t.i) >= 3;
      g.globalAlpha = (strong ? 1 : clamp(alpha[t.i], 0, 1) * 0.72) * room * (this.fresh.has(t.i) ? this.comeIn : 1);
      g.fillStyle = '#cfc4b4';
      edged(model.verses[t.i].theme!, cam.sx(x[t.i]) + t.dx - t.w / 2, cam.sy(y[t.i]) + t.dy);
    }
    g.globalAlpha = 1;

    const counted = this.titles.find((t) => 'chapter' in t.target && t.target.chapter === hotChapter);
    if (this.count && counted && wanted(!!held && this.isHeld(counted.target, held))) {
      const [dx, dy] = carried(counted);
      g.font = `500 13px ${TEXT}`;
      g.fillStyle = '#cfc4b4';
      edged(this.count, this.countAt[0] + dx, this.countAt[1] + dy);
    }
    if (!held) this.edgeNumbers(g);
  }

  /** The reader's own constellations, under their lowest star. */
  private ownNames(g: CanvasRenderingContext2D, used: Rect[], taken: Taken): void {
    const { focus, ui, groups, W, H } = this.sky;
    if (focus || ui.choice) return;
    this.setTitle(g, 16, 600);
    for (const { group } of groups) {
      if (!group.name) continue;
      const target = { group: group.key };
      const from = this.anchor(target);
      const x = from[0];
      const y = from[1] + 24;
      if (y < -40 || y > H + 40 || x < -300 || x > W + 300) continue;
      const text = group.name.normalize('NFC').toUpperCase();
      const w = this.titleWidth(g, text);
      if (taken(x - w / 2, y - 14, w, 28)) continue;
      used.push([x - w / 2 - 6, y - 14, w + 12, 28]);
      this.name({ target, rows: [text], each: [w], x: x - w / 2, y: y - 14, w, h: 28, size: 16, from, edge: false });
    }
  }

  private name(t: Title): void {
    this.titles.push(t);
    this.tags.push(t);
  }

  /**
   * Every chapter with a star on screen, by name or by number. Names shrink with
   * the sky; once they would be too small to read, all chapters turn to numbers.
   */
  private chapterNames(g: CanvasRenderingContext2D, used: Rect[], taken: Taken): void {
    const sky = this.sky;
    const { cam, W, H, model } = sky;
    const { z } = cam.view;
    const whole = z < 0.5;
    const size = nameSize(z);
    const numbers = size < LEAST_NAME;
    const numberSize = Math.max(size, NUMBER_SIZE);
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

    const mark = (c: number, rows: string[], x: number, y: number, px: number, edge = false) => {
      const each = rows.map((t) => this.titleWidth(g, t));
      const w = Math.max(...each);
      const { h } = rowsOf(rows, px);
      used.push([x - w / 2 - 6, y - h / 2 - 2, w + 12, h + 4]);
      const target = { chapter: c };
      this.name({ target, rows, each, x: x - w / 2, y: y - h / 2, w, h, size: px, from: this.anchor(target), edge });
    };
    const across = (rows: string[]) => Math.max(...rows.map((t) => this.titleWidth(g, t)));

    // The full names first, so that a number never takes a name's place.
    const alone: number[] = [];
    const filling = numbers ? null : sky.filling;
    let away: { c: number; x: number; y: number } | null = null;
    for (const { number: c } of chapters) {
      const hot = sky.hotChapter === c;
      // A name stays when the last of its stars has left the window, if no other chapter's stars are close enough
      // to take it for theirs. A number would mark nothing.
      const starless = !seen.has(c) && !hot;
      if (numbers) {
        if (!starless) alone.push(c);
        continue;
      }
      this.setTitle(g, size, hot ? 700 : 600);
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
      if (c === filling && (out || sky.covers.some((u) => x - w / 2 < u[0] + u[2] && x + w / 2 > u[0] && y - h / 2 < u[1] + u[3] && y + h / 2 > u[1]))) {
        away = { c, x, y };
        continue;
      }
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

    // The chapter that fills the window keeps its name in reach at the edge, though its own place is outside.
    if (away) {
      const { c } = away;
      const px = Math.min(size, EDGE_NAME);
      const hot = sky.hotChapter === c;
      this.setTitle(g, px, hot ? 700 : 600);
      const spot = this.edgeSpot(away, [this.wide[c], this.narrow[c]].map((rows) => [rows, across(rows), rowsOf(rows, px).h] as const), taken, onStars);
      if (spot) {
        mark(c, spot.rows, spot.x, spot.y, px, true);
        this.pinned = { chapter: c, x: spot.x, y: spot.y };
      } else alone.push(c);
    } else this.pinned = null;

    // Then a number for each of the rest, right under its own stars or as near as there is room.
    for (const c of alone) {
      const hot = sky.hotChapter === c;
      this.setTitle(g, numberSize, hot ? 700 : 600);
      const text = String(c);
      const w = this.titleWidth(g, text);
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

  /** The clear place at the edge nearest to where the name was kept before, or else to where it belongs. */
  private edgeSpot(
    away: { c: number; x: number; y: number },
    shapes: readonly (readonly [rows: string[], w: number, h: number])[],
    taken: Taken,
    onStars: Taken,
  ): { rows: string[]; x: number; y: number } | null {
    const [fx, fy, fw, fh] = this.sky.open;
    const goal = this.pinned?.chapter === away.c ? this.pinned : away;
    // Clear of the stars' numbers too, where there is room for that.
    for (const [mx, my] of [[44, 40], [8, 8], [-1, -1]]) {
      for (const [rows, w, h] of shapes) {
        const [l, r, t, b] = [fx + w / 2 + 14, fx + fw - w / 2 - 14, fy + h / 2 + 8, fy + fh - h / 2 - 8];
        if (r < l || b < t) continue;
        const found: { rows: string[]; x: number; y: number }[] = [];
        let least = Infinity;
        const look = (x: number, y: number) => {
          const d = (x - goal.x) ** 2 + (y - goal.y) ** 2;
          if (d >= least || taken(x - w / 2 - 6, y - h / 2 - 4, w + 12, h + 8)) return;
          if (mx >= 0 && onStars(x, y, w + mx, h + my)) return;
          least = d;
          found.push({ rows, x, y });
        };
        const at = [clamp(goal.x, l, r), clamp(goal.y, t, b)];
        for (const y of [t, b]) {
          look(at[0], y);
          for (let x = l; x <= r; x += 14) look(x, y);
        }
        for (const x of [l, r]) {
          look(x, at[1]);
          for (let y = t; y <= b; y += 12) look(x, y);
        }
        if (found.length) return found[found.length - 1];
      }
    }
    return null;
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
    taken: Taken,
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
  private numbering(g: CanvasRenderingContext2D, chapter: number, z: number, zk: number): Numbering | null {
    const sky = this.sky;
    const { stars } = sky.model.chapters[chapter];
    // In steps of zoom, so that numbers stand still while a finger wavers.
    const step = Math.round(Math.log(z) * 25);
    // A chapter moves as one piece: only a star moved within it asks for new places.
    const [a] = stars;
    const shape = stars.reduce((sum, i, k) => sum + (sky.tx[i] - sky.tx[a]) * (k + 1) + (sky.ty[i] - sky.ty[a]) * (k + 0.37), 0);
    const key = `${step}|${shape.toFixed(1)}`;
    const was = this.numberings.get(chapter);
    if (was?.key === key) return was;
    if (this.late) return was ?? null;
    this.late = true;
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

  /** While the sky moves, every number stays beside its star, out of the way of names and controls. */
  private keepNumbers(g: CanvasRenderingContext2D, taken: Taken): void {
    const sky = this.sky;
    const { cam, x, y, W, H, model } = sky;
    const open = (i: number, dx: number, dy: number, w: number, h: number) => {
      const [px, py] = [cam.sx(x[i]) + dx, cam.sy(y[i]) + dy];
      return px - w / 2 > 3 && px + w / 2 < W - 3 && py - h / 2 > 1 && py + h / 2 < H - 1 && !taken(px - w / 2, py - h / 2, w, h);
    };
    this.shown = this.settled.filter((n) => sky.labelRank(n.i) >= 0 && open(n.i, n.dx, n.dy, n.w, digits(n.size)));
    this.themes = this.settledThemes.filter((t) => open(t.i, t.dx, t.dy, t.w, 13));
    // The verse in hand always has its number.
    const zk = clamp(cam.view.z ** 0.42, 0.55, 1.7);
    for (const i of sky.inHand) {
      if (this.shown.some((n) => n.i === i)) continue;
      g.font = `600 13px ${TEXT}`;
      const w = this.width(g, model.verses[i].id);
      const spots = Array.from({ length: SHORT_LINE }, (_, k) => spotAt(k, sky.taught === i ? 20 : (1 + model.weight[i] * 2.7) * zk, w, digits(13)));
      const [dx, dy] = spots.find((q) => open(i, q[0], q[1], w, digits(13))) ?? spots[0];
      this.shown.push({ i, dx, dy, w, size: 13, joined: false });
    }
  }

  private verseNumbers(g: CanvasRenderingContext2D, used: Rect[], taken: Taken): void {
    const sky = this.sky;
    const { cam, model, W, H } = sky;
    const { z } = cam.view;
    const limit = z > 0.62 ? 260 : z > 0.42 ? 60 : z > 0.28 ? 16 : 0;
    const zk = clamp(z ** 0.42, 0.55, 1.7);
    const all = new Map<number, Numbering | null>();
    const allOf = (chapter: number): Numbering | null => {
      if (sky.focus || sky.ui.choice || z < Math.min(ALL_NUMBERS, sky.fillZoom(chapter) * 0.85)) return null;
      let found = all.get(chapter);
      if (found === undefined) all.set(chapter, (found = this.numbering(g, chapter, z, zk)));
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
      joined: boolean;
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
      placed.push({ i, id, x, y, w, size, strong, joined: spot >= SHORT_LINE });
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
    let settled = false;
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

    // What a verse is about goes only where no number has to make way for it.
    const themes: Theme[] = [];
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
      themes.push({ i: p.i, dx: at[0] - cam.sx(sky.x[p.i]), dy: at[1] - cam.sy(sky.y[p.i]), w });
    }
    const before = new Set(this.shown.map((n) => n.i));
    const fresh = placed.flatMap((p) => (before.has(p.i) ? [] : [p.i]));
    if (fresh.length) {
      this.fresh = new Set(fresh);
      this.comeIn = 0;
    }
    this.themes = this.settledThemes = themes;
    this.settledZoom = z;
    this.shown = this.settled = placed.map((p) => ({
      i: p.i, dx: p.x - cam.sx(sky.x[p.i]), dy: p.y - cam.sy(sky.y[p.i]), w: p.w, size: p.size, joined: p.joined,
    }));
  }

  /** How many verses the chapter under the hand has, beside its name. */
  private countVerses(g: CanvasRenderingContext2D, taken: Taken): void {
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
    this.countAt = at;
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
