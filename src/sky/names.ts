import type { SkyEngine } from './engine.js';
import { chapters } from '../data/index.js';
import { clamp } from './hit.js';
import { crosses, curveOf, figureEdge, Gaps, lineEdge, type Box, type Curve } from './lines.js';
import { digits, leaveLines, placeNumbers, SHORT_LINE, SPOTS, spotAt } from './numbers.js';
import { DOT, DOT_GAP, fold, LEAST_NAME, nameSize, NUMBER_SIZE, rowsOf, splitDots } from './labels.js';
import { mix } from './physics.js';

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

/** How far the points of a star reach, as they are drawn. The small ones are plain dots. */
const pointsOf = (weight: number, zk: number) =>
  weight > 0.38 ? (0.95 + weight * 2.7) * zk * (weight > 0.62 ? 1.9 + weight * 0.9 : 2 + weight) : 0;

/** The eight places around a star. */
const AROUND = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;

/** Where the name of the reader's own constellation may go, from its lowest star, the best first. */
const OWN_PLACES = [24, 34, 44, 54, 64, 74].flatMap((dy) => [0, 30, -30, 60, -60, 90, -90].map((dx) => [dx, dy] as const));

/** The air between a word and a line that stops for it. */
const AIR = 3;

/** Letter sizes to try for verse numbers, the best first. */
const NUMBER_SIZES = [13, 12, 11, 10];
/** The largest a name gets when it is kept at the edge of the window. */
const EDGE_NAME = 16;
/** From here every chapter shows all its numbers, however little of the window it fills. */
const ALL_NUMBERS = 0.6;
/** In a window narrower than this, with the whole sky in it, numbers are smaller, or they would cover it. */
const PHONE = 620;
/** From here there is room between the stars for numbers of full size. */
const ROOMY = 1;

type Rect = readonly [x: number, y: number, w: number, h: number];
const overlap = (a: Rect, b: Rect) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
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
  /** Which side of its star it stands on. From SHORT_LINE on, a short line joins the two. */
  spot: number;
}

/** A number that has its place on the sky: its middle, and how far its star reaches. */
interface Placed {
  i: number;
  x: number;
  y: number;
  w: number;
  size: number;
  strong: boolean;
  r: number;
  spot: number;
}

interface Theme {
  i: number;
  dx: number;
  dy: number;
  w: number;
}

/** How many of a chapter's verses the lit theme has, beside the chapter's name. */
interface Tally {
  title: Title;
  text: string;
  x: number;
  y: number;
  w: number;
}

/** The size of a tally, below that of the names. */
const TALLY = 11;
/** A tally this close to another chapter's name could be taken for that chapter's. */
const APART = 20;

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
  private countWidth = 0;
  /** The tallies that show. */
  tallies: Tally[] = [];
  /** On which side of its name each chapter's tally found room, and for which theme. */
  private tallySides = new Map<number, number>();
  private talliedFor: unknown = null;
  /** How far the tallies have come in, from 0 to 1. */
  private tallyIn = 1;
  /** The tallies of what was lit before, on their way out, and how much of them is left. */
  private gone: Tally[] = [];
  private goneBy = 0;
  /** How bright each chapter's name was last drawn, and when other verses began to light up. */
  private readonly titleNow = new Map<number, number>();
  private titleFrom: ReadonlyMap<number, number> = new Map();
  /** The numbers as last worked out at rest, and at what zoom. While the sky moves they stay by their stars. */
  private settled: StarNumber[] = [];
  private settledThemes: Theme[] = [];
  private settledZoom = 1;
  /** What the words were last laid out for. */
  private laidFor: readonly unknown[] | null = null;
  /** Numbers that have just been worked out, and how far they have come in, from 0 to 1. */
  private fresh: ReadonlySet<number> = new Set();
  private comeIn = 1;
  /** Numbers that have just gone, and how much of them is left. Only where other verses light up or are pointed at. */
  private going: StarNumber[] = [];
  private goingBy = 0;
  private wasLit = false;
  /** The numbers of the lit verses with none pointed at, and what they were worked out for. */
  private litBase: { key: string; numbers: StarNumber[] } = { key: '', numbers: [] };
  private used: Rect[] = [];
  private readonly narrow = foldAll(NARROW);
  private readonly wide = foldAll(WIDE);
  private widths = new Map<string, number>();
  /** From right under a chapter's stars to where its number was last put, for one that is being held. */
  private readonly beside = new Map<number, [number, number]>();
  /** Where a name was last kept at the edge. */
  private pinned: { chapter: number; x: number; y: number } | null = null;
  /** From a named constellation's lowest star to its name. */
  private readonly ownPlaces = new Map<string, readonly [number, number]>();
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

  /** Everything a layout depends on once the sky is at rest. */
  private reasons(): readonly unknown[] {
    const { cam, W, H, arrangement, covers, panels, hotChapter, hoverGroup, pulling, focus, ui, centre, caught, taught, groups, lit, pointed, litNumbers } = this.sky;
    const { x, y, z, cx, cy } = cam.view;
    return [x, y, z, cx, cy, W, H, arrangement, covers, panels, hotChapter, hoverGroup, pulling, focus, ui.choice, centre, caught, taught, groups, lit, pointed, litNumbers];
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
    this.ownNames(g, used, taken, still);
    if (!sky.focus) this.chapterNames(g, used, taken);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    // They belong to the names, so numbers make way for them.
    this.tallyVerses(g, used, taken, still);
    const before = this.shown;
    if (!still) this.keepNumbers(g, taken);
    else if (sky.lit) this.litVerses(g, used, taken);
    else this.verseNumbers(g, used, taken);
    if (still && (sky.lit || this.wasLit)) this.letGo(before, taken);
    if (still) this.wasLit = sky.lit !== null;
    this.countVerses(g, taken);
    this.numbered = new Set(this.shown.map((n) => n.i));
    this.laidFor = this.late ? null : reasons;
    if (this.late) sky.wake();
  }

  /** Keep how bright the names are now, to go on from when other verses light up. */
  hold(): void {
    this.titleFrom = new Map(this.titleNow);
  }

  /** New numbers fade in, and old tallies out. Returns whether any still is. */
  step(frames: number, instant: boolean): boolean {
    if (this.comeIn >= 1 && this.tallyIn >= 1 && !this.goneBy && !this.goingBy) return false;
    const by = instant ? 1 : frames / 11;
    this.comeIn = Math.min(1, this.comeIn + by);
    this.tallyIn = Math.min(1, this.tallyIn + by);
    this.goneBy = instant ? 0 : Math.max(0, this.goneBy - frames / 15);
    this.goingBy = instant ? 0 : Math.max(0, this.goingBy - by);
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

  /** How far a name has been carried since it was laid out. */
  private carried(t: Title): [number, number] {
    const { heldByName, W, H } = this.sky;
    const [ax, ay] = this.anchor(t.target);
    const [dx, dy] = [ax - t.from[0], ay - t.from[1]];
    if (!t.edge) return [dx, dy];
    // One at the edge follows only a hand that holds the name itself.
    if (!heldByName) return [0, 0];
    return [clamp(t.x + dx, 8, Math.max(8, W - t.w - 8)) - t.x, clamp(t.y + dy, 8, Math.max(8, H - t.h - 8)) - t.y];
  }

  /** Numbers that no longer fit go as the sky shrinks away from where they were worked out. */
  private get room(): number {
    return clamp((this.sky.cam.view.z / this.settledZoom - 0.55) / 0.3, 0, 1);
  }

  /** How much of a number shows: a new one comes in, with its verse if that is lighting up, and an old one goes. */
  private partOf(n: StarNumber): number {
    if (this.goingBy && this.going.includes(n)) return this.goingBy;
    return this.fresh.has(n.i) ? this.comeIn * (this.sky.lighting?.shareOf(n.i) ?? 1) : 1;
  }

  /** The tallies to draw, and how much of them shows. */
  private get counts(): (readonly [Tally[], number])[] {
    return this.goneBy ? [[this.tallies, this.tallyIn], [this.gone, this.goneBy]] : [[this.tallies, this.tallyIn]];
  }

  /** The words, for lines to stop at. A gap opens and closes with its word. */
  gaps(held: Held | null = null, which: 'held' | 'rest' = 'rest'): Gaps {
    const { sky, room } = this;
    const { cam, x, y, W, H, hotChapter } = sky;
    const wanted = (inHand: boolean) => !held || inHand === (which === 'held');
    const boxes: Box[] = [];
    const beside = (n: StarNumber | Theme, h: number) => {
      if (!wanted(!!held && held.stars.has(n.i))) return;
      const s = (sky.labelRank(n.i) >= 3 ? 1 : room) * (this.fresh.has(n.i) ? this.comeIn : 1);
      if (s) boxes.push([cam.sx(x[n.i]) + n.dx, cam.sy(y[n.i]) + n.dy, (n.w / 2 + AIR) * s, (h / 2 + AIR) * s]);
    };
    for (const n of this.shown) beside(n, digits(n.size));
    for (const t of this.themes) beside(t, 13);
    for (const t of this.titles) {
      if (!wanted(!!held && this.isHeld(t.target, held))) continue;
      const [dx, dy] = this.carried(t);
      const middles = 'group' in t.target ? [t.h / 2] : rowsOf(t.rows, t.size).at;
      middles.forEach((y, n) => boxes.push([t.x + dx + t.w / 2, t.y + dy + y, t.each[n] / 2 + AIR, t.size / 2 + AIR]));
      if (this.count === null || !('chapter' in t.target) || t.target.chapter !== hotChapter) continue;
      boxes.push([this.countAt[0] + dx + this.countWidth / 2, this.countAt[1] + dy, this.countWidth / 2 + AIR, 7 + AIR]);
    }
    for (const [tallies, s] of this.counts) {
      for (const t of tallies) {
        if (!wanted(!!held && this.isHeld(t.title.target, held))) continue;
        const [dx, dy] = this.carried(t.title);
        boxes.push([t.x + dx + t.w / 2, t.y + dy, (t.w / 2 + AIR) * s, (digits(TALLY) / 2 + AIR) * s]);
      }
    }
    return new Gaps(boxes, W, H);
  }

  /** Draw the words where they were laid out, or have been carried since. `which` leaves out the held ones, or all others. */
  paint(g: CanvasRenderingContext2D, held: Held | null = null, which: 'held' | 'rest' = 'rest'): void {
    const sky = this.sky;
    const { cam, x, y, alpha, model, hotChapter, lit, lighting } = sky;
    const wanted = (inHand: boolean) => !held || inHand === (which === 'held');
    const tracks = 'letterSpacing' in g;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    const title = (text: string, px: number, py: number, size: number) => {
      const { plain: letters, dots } = splitDots(text);
      g.fillText(letters, px, py);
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
        g.fill();
      }
    };
    const quiet = sky.pulling || sky.focus !== null;
    for (const t of this.titles) {
      if (!wanted(!!held && this.isHeld(t.target, held))) continue;
      const own = 'group' in t.target;
      const hot = 'chapter' in t.target ? hotChapter === t.target.chapter : sky.hoverGroup === t.target.group;
      const [dx, dy] = this.carried(t);
      const mx = t.x + t.w / 2 + dx;
      const top = t.y + dy;
      this.setTitle(g, t.size, own ? 600 : hot ? 700 : 600);
      if (own) {
        g.globalAlpha = quiet ? 0.3 : 1;
        g.fillStyle = hot ? '#ffffff' : '#f0b79f';
        title(this.spaced(g, t.rows[0]), t.x + dx, top + t.h / 2, t.size);
        continue;
      }
      // With a theme on, the names of the chapters it runs through stand out.
      const inTheme = 'chapter' in t.target && lit?.chapters.has(t.target.chapter);
      let a = sky.pulling ? 0.28 : sky.selected !== null || sky.lens !== null ? 0.55 : hot ? 1 : 0.86;
      if (lit && !hot) a = inTheme ? 0.95 : 0.32;
      if ('chapter' in t.target) {
        const c = t.target.chapter;
        if (lighting) a = mix(this.titleFrom.get(c) ?? a, a, lighting.rest);
        this.titleNow.set(c, a);
      }
      g.globalAlpha = a;
      g.fillStyle = hot ? '#fff8ea' : '#f0cfae';
      const { at } = rowsOf(t.rows, t.size);
      t.rows.forEach((row, n) => title(this.spaced(g, row), mx - t.each[n] / 2, top + at[n], t.size));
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

    const { room } = this;
    for (const n of this.goingBy ? [...this.going, ...this.shown] : this.shown) {
      if (!wanted(!!held && held.stars.has(n.i))) continue;
      const strong = sky.labelRank(n.i) >= 3;
      // Dimmed with its star while something else is in hand, but still there to read.
      g.globalAlpha = (strong ? 1 : Math.max(0.42, clamp(alpha[n.i], 0, 1) * 0.86) * room) * this.partOf(n);
      if (g.globalAlpha === 0) continue;
      const [sx, sy] = [cam.sx(x[n.i]), cam.sy(y[n.i])];
      const [px, py] = [sx + n.dx, sy + n.dy];
      if (n.spot >= SHORT_LINE) {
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
      g.fillText(id, px - this.width(g, id) / 2, py);
    }
    g.font = `400 13px ${TEXT}`;
    for (const t of this.themes) {
      if (!wanted(!!held && held.stars.has(t.i))) continue;
      const strong = sky.labelRank(t.i) >= 3;
      g.globalAlpha = (strong ? 1 : clamp(alpha[t.i], 0, 1) * 0.8) * room * (this.fresh.has(t.i) ? this.comeIn : 1);
      g.fillStyle = '#cfc4b4';
      g.fillText(model.verses[t.i].theme!, cam.sx(x[t.i]) + t.dx - t.w / 2, cam.sy(y[t.i]) + t.dy);
    }
    g.globalAlpha = 1;

    const counted = this.titles.find((t) => 'chapter' in t.target && t.target.chapter === hotChapter);
    if (this.count && counted && wanted(!!held && this.isHeld(counted.target, held))) {
      const [dx, dy] = this.carried(counted);
      g.font = `500 13px ${TEXT}`;
      g.fillStyle = '#cfc4b4';
      g.fillText(this.count, this.countAt[0] + dx, this.countAt[1] + dy);
    }
    g.font = `500 ${TALLY}px ${TEXT}`;
    g.fillStyle = '#d9cdba';
    for (const [tallies, shown] of this.counts) {
      g.globalAlpha = shown;
      for (const t of tallies) {
        if (!wanted(!!held && this.isHeld(t.title.target, held))) continue;
        const [dx, dy] = this.carried(t.title);
        g.fillText(t.text, t.x + dx, t.y + dy);
      }
    }
    g.globalAlpha = 1;
    if (!held) this.edgeNumbers(g);
  }

  /** The reader's own constellations, under their lowest star. */
  private ownNames(g: CanvasRenderingContext2D, used: Rect[], taken: Taken, still: boolean): void {
    const { focus, ui, groups, W, H, cam, model } = this.sky;
    if (focus || ui.choice) return;
    this.setTitle(g, 16, 600);
    for (const { group } of groups) {
      if (!group.name) continue;
      const target = { group: group.key };
      const from = this.anchor(target);
      if (from[1] < -64 || from[1] > H + 16 || from[0] < -300 || from[0] > W + 300) continue;
      const text = group.name.normalize('NFC').toUpperCase();
      const w = this.titleWidth(g, text);
      // As near as there is a place without a star in it. While the sky moves it keeps the one it has.
      let place = this.ownPlaces.get(group.key) ?? [0, 24];
      if (still) {
        const clear = ([dx, dy]: readonly [number, number]) => !model.verses.some((_, i) =>
          Math.abs(cam.sx(this.sky.x[i]) - from[0] - dx) < w / 2 + 4 && Math.abs(cam.sy(this.sky.y[i]) - from[1] - dy) < 13);
        if (!clear(place)) place = OWN_PLACES.find(clear) ?? OWN_PLACES[0];
        this.ownPlaces.set(group.key, place);
      }
      const x = from[0] + place[0];
      const y = from[1] + place[1];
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
      this.shown.push({ i, dx, dy, w, size: 13, spot: 0 });
    }
  }

  /** Let numbers that no longer show fade, where nothing else has come in their place. */
  private letGo(before: StarNumber[], taken: Taken): void {
    const { cam, x, y, calm } = this.sky;
    const now = new Set(this.shown.map((n) => n.i));
    const gone = before.filter((n) => {
      const h = digits(n.size);
      return !now.has(n.i) && !taken(cam.sx(x[n.i]) + n.dx - n.w / 2, cam.sy(y[n.i]) + n.dy - h / 2, n.w, h);
    });
    if (!gone.length || calm) {
      this.going = this.going.filter((n) => !now.has(n.i));
      return;
    }
    this.going = gone;
    this.goingBy = 1;
  }

  /**
   * While a theme or word is on, the numbers of its verses, as many as fit without touching. The verse pointed at and
   * those it is linked to come on top. The others stay where they are, or make way until the pointer leaves.
   */
  private litVerses(g: CanvasRenderingContext2D, used: Rect[], taken: Taken): void {
    const sky = this.sky;
    const { cam, model, W, H, lit, pointed } = sky;
    const { z } = cam.view;
    const zk = clamp(z ** 0.42, 0.55, 1.7);
    const under = (x: number, y: number) => sky.covers.some((u) => x > u[0] && x < u[0] + u[2] && y > u[1] && y < u[1] + u[3]);
    const at = (i: number) => [cam.sx(sky.x[i]), cam.sy(sky.y[i])] as const;
    const here = (i: number) => {
      const [x, y] = at(i);
      return x >= 0 && x <= W && y >= 0 && y <= H && !under(x, y);
    };
    /** Stars no number may cover: the lit ones, and those that are linked to the one pointed at. */
    const ends = pointed === null ? [] : sky.linkedTo(pointed).filter(here);
    const mark = (i: number) => [...at(i), (1 + model.weight[i] * 2.7) * zk * 0.6] as const;
    const verses = model.byWeight.filter((i) => lit!.stars[i] && here(i)).map(mark);
    const marks = pointed === null ? verses : [...verses, ...[pointed, ...ends].map(mark)];
    /** Whether a number is nearer to its own star than to any other that could be meant. */
    const plain = (i: number, x: number, y: number, w: number, h: number) => {
      const far = (a: number, b: number) => Math.hypot(Math.max(0, Math.abs(a - x) - w / 2), Math.max(0, Math.abs(b - y) - h / 2));
      const own = far(...at(i));
      return !keep.some(([a, b]) => Math.abs(a - x) < w / 2 + own && Math.abs(b - y) < h / 2 + own && far(a, b) < own);
    };
    const [large, small] = W < PHONE && z < 0.42 ? [11, 10] : [13, 11];
    const reach = (i: number) => Math.max((1 + model.weight[i] * 2.7) * zk, pointsOf(model.weight[i], zk) - 2);
    /** The stars to keep clear of now: the ones linked to the verse pointed at only count for its own numbers. */
    let keep = verses;
    const open = (x: number, y: number, w: number, h: number) =>
      x - w / 2 > 3 && x + w / 2 < W - 3 && y - h / 2 > 1 && y + h / 2 < H - 1 &&
      !taken(x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2) &&
      !keep.some(([a, b, r]) => Math.abs(a - x) < w / 2 + r && Math.abs(b - y) < h / 2 + r);
    const boxOf = (n: StarNumber): Rect => {
      const [x, y] = at(n.i);
      const h = digits(n.size);
      return [x + n.dx - n.w / 2 - 1, y + n.dy - h / 2 - 1, n.w + 2, h + 2];
    };
    /** The first side of a star that is free, or null. */
    const find = (i: number, size: number, spots: number, also: (x: number, y: number, w: number, h: number) => boolean = () => true): StarNumber | null => {
      g.font = `600 ${size}px ${TEXT}`;
      const w = this.width(g, model.verses[i].id);
      const h = digits(size);
      const [x, y] = at(i);
      for (let spot = 0; spot < spots; spot++) {
        const [dx, dy] = spotAt(spot, reach(i), w, h);
        if (open(x + dx, y + dy, w, h) && plain(i, x + dx, y + dy, w, h) && also(x + dx, y + dy, w, h)) return { i, dx, dy, w, size, spot };
      }
      return null;
    };
    const lines = this.lines();

    // The verses themselves, the best known first, as if none was pointed at.
    const hand = sky.inHand.filter((i) => i !== pointed || i === sky.selected);
    const key = [cam.view.x, cam.view.y, z, cam.view.cx, cam.view.cy, W, H, sky.arrangement, lit!.label, sky.litNumbers, hand, used].join();
    if (this.litBase.key !== key) {
      const numbers: StarNumber[] = [];
      const names = used.length;
      const put = (n: StarNumber | null) => {
        if (!n) return false;
        numbers.push(n);
        used.push(boxOf(n));
        return true;
      };
      for (const i of hand) put(find(i, large, SPOTS) ?? this.anyway(g, i, reach(i)));
      const left = sky.litNumbers ? model.byWeight.filter((i) => lit!.stars[i] && !hand.includes(i) && here(i)) : [];
      // Best is a place clear of the lines, which would have to stop for it, and of the larger stars that aren't lit.
      const others = model.byWeight.filter((i) => !lit!.stars[i] && model.weight[i] > 0.38 && here(i)).map(mark);
      const clearFor = (i: number) => {
        const [sx, sy] = at(i);
        // Only the few that come near this star at all.
        const near = lines.filter((q) => crosses(q, [sx, sy, reach(i) + 56, reach(i) + 30]));
        const big = others.filter(([a, b]) => Math.abs(a - sx) < 90 && Math.abs(b - sy) < 60);
        return (x: number, y: number, w: number, h: number) =>
          !big.some(([a, b, r]) => Math.abs(a - x) < w / 2 + r && Math.abs(b - y) < h / 2 + r) &&
          !near.some((q) => crosses(q, [x, y, w / 2 + 2, h / 2 + 2]));
      };
      const rest = left.filter((i) => !put(find(i, large, SHORT_LINE, clearFor(i)) ?? find(i, large, SHORT_LINE)));
      for (const i of rest) put(find(i, small, SHORT_LINE));
      used.length = names;
      this.litBase = { key, numbers };
    }
    let numbers = this.litBase.numbers;
    if (pointed !== null) {
      keep = marks;
      const boxes = new Map(numbers.map((n) => [n.i, boxOf(n)]));
      const apart = (x: number, y: number, w: number, h: number) => ![...boxes.values()].some((u) => overlap([x - w / 2, y - h / 2, w, h], u));
      const top: StarNumber[] = [];
      for (const i of [pointed, ...ends]) {
        if (top.some((n) => n.i === i)) continue;
        const own = numbers.find((n) => n.i === i);
        const n = own && !top.some((t) => overlap(boxOf(t), boxOf(own))) && open(at(i)[0] + own.dx, at(i)[1] + own.dy, own.w, digits(own.size))
          ? own
          : (find(i, large, SHORT_LINE, apart) ?? find(i, large, SHORT_LINE) ?? (i === pointed ? this.anyway(g, i, reach(i)) : find(i, small, SPOTS)));
        if (!n) continue;
        top.push(n);
        used.push(boxOf(n));
      }
      const mine = new Set(top.map((n) => n.i));
      const stars = [pointed, ...ends].map(mark).map(([a, b, r]): Rect => [a - r, b - r, r * 2, r * 2]);
      numbers = [...top, ...numbers.filter((n) => !mine.has(n.i) && ![...top.map(boxOf), ...stars].some((u) => overlap(u, boxOf(n))))];
      for (const n of numbers.slice(top.length)) used.push(boxOf(n));
    } else for (const n of numbers) used.push(boxOf(n));

    this.settleNumbers(g, numbers.map((n) => ({
      ...n, x: at(n.i)[0] + n.dx, y: at(n.i)[1] + n.dy, strong: sky.labelRank(n.i) >= 3, r: reach(n.i),
    })), used, open, marks, lines);
  }

  /** A number where there is no room for it, for a verse that must have one. */
  private anyway(g: CanvasRenderingContext2D, i: number, r: number): StarNumber {
    g.font = `600 13px ${TEXT}`;
    const w = this.width(g, this.sky.model.verses[i].id);
    const [dx, dy] = spotAt(0, r, w, digits(13));
    return { i, dx, dy, w, size: 13, spot: 0 };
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

    const placed: Placed[] = [];
    /** What was taken before any number: controls and names. */
    const others = used.length;
    const left: typeof wanted = [];
    let drawn = 0;
    const free = (x: number, y: number, w: number, h: number) =>
      x - w / 2 > 3 && x + w / 2 < W - 3 && y - h / 2 > 1 && y + h / 2 < H - 1 && !taken(x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2);
    const near = wanted.map((n) => [n.x, n.y] as const);
    const place = (n: (typeof wanted)[number], size: number): boolean => {
      const { i, rank, numbering } = n;
      const strong = rank >= 3;
      const taught = sky.taught === i;
      g.font = `600 ${size}px ${TEXT}`;
      const w = this.width(g, model.verses[i].id);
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
      placed.push({ i, x, y, w, size, strong, r, spot });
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
      // Smaller until all of them fit. Close in, where there is room, a few at the window's edge must not shrink the rest.
      const few = z < ROOMY ? 0 : own.length / 20;
      let best: { size: number; spots: Int8Array; without: number } | null = null;
      for (const size of [...NUMBER_SIZES, 9].filter((s) => s <= numbering.size)) {
        g.font = `600 ${size}px ${TEXT}`;
        const all = own.map((n) => ({
          x: n.x,
          y: n.y,
          r: (1 + model.weight[n.i] * 2.7) * zk,
          w: this.width(g, model.verses[n.i].id),
        }));
        const spots = placeNumbers(all, size, slots.map((s) => numbering.spots[s]), open);
        const without = spots.filter((spot) => spot < 0).length;
        if (!best || z < ROOMY || without < best.without) best = { size, spots, without };
        if (without <= few) break;
      }
      if (!best) return;
      const { size, spots } = best;
      numbering.size = size;
      spots.forEach((spot, k) => (numbering.spots[slots[k]] = spot));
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

    // Which numbers show is settled. Now those on a line look for a side without one.
    const lines = this.lines();
    used.length = others;
    // Clear of the points of a bright star as well.
    for (const p of placed) p.r = Math.max(p.r, pointsOf(model.weight[p.i], zk) - 2);
    const standing = placed.map((p) => ({ x: cam.sx(sky.x[p.i]), y: cam.sy(sky.y[p.i]), r: p.r, w: p.w, h: digits(p.size), spot: p.spot }));
    const reach = standing.map(({ x, y, r, w, h }): Box => [x, y, r + w + 30, r + h + 30]);
    const around = reach.map((box) => lines.filter((q) => crosses(q, box)));
    const stars = reach.map(([x, y, w, h]) =>
      wanted.filter((n) => Math.abs(n.x - x) < w && Math.abs(n.y - y) < h).map((n) => [n.x, n.y, (1 + model.weight[n.i] * 2.7) * zk * 0.6]));
    const earlier = new Map(z === this.settledZoom ? this.settled.map((n) => [n.i, n.spot]) : []);
    leaveLines(
      standing,
      (k, x, y) => {
        const { w, h } = standing[k];
        return !free(x, y, w, h) || stars[k].some(([a, b, r]) => Math.abs(a - x) < w / 2 + r && Math.abs(b - y) < h / 2 + r);
      },
      (k, x, y) => around[k].some((q) => crosses(q, [x, y, standing[k].w / 2 + 2, standing[k].h / 2 + 2])),
      (k) => earlier.get(placed[k].i) ?? -1,
    );
    placed.forEach((p, k) => {
      const { x, y, r, w, h, spot } = standing[k];
      const [dx, dy] = spotAt(spot, r, w, h);
      Object.assign(p, { spot, x: x + dx, y: y + dy });
      used.push([p.x - w / 2 - 1, p.y - h / 2 - 1, w + 2, h + 2]);
    });
    this.settleNumbers(g, placed, used, free, wanted.map((n) => [n.x, n.y]), lines);
  }

  /** The numbers have their places. Add what their verses are about where there is room, and bring in the new ones. */
  private settleNumbers(
    g: CanvasRenderingContext2D, placed: readonly Placed[], used: Rect[],
    free: (x: number, y: number, w: number, h: number) => boolean, stars: readonly (readonly number[])[], lines: readonly Curve[],
  ): void {
    const sky = this.sky;
    const { cam, model } = sky;
    const { z } = cam.view;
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
      const places = xs.flatMap((x): [number, number][] => [[x, p.y + 17], [x, p.y - 17]]).filter(([x, y]) => free(x, y, w, 13));
      // Beside the number if that is clear, or on another side of the star. If none is, the line stops for it.
      const [sx, sy] = [cam.sx(sky.x[p.i]), cam.sy(sky.y[p.i])];
      for (let spot = 0; spot < SHORT_LINE; spot++) {
        const [dx, dy] = spotAt(spot, p.r, w, 13);
        if (free(sx + dx, sy + dy, w, 13)) places.push([sx + dx, sy + dy]);
      }
      const offStars = places.filter(([x, y]) => !stars.some(([a, b]) => Math.abs(a - x) < w / 2 + 3 && Math.abs(b - y) < 10));
      const at = offStars.find(([x, y]) => !lines.some((q) => crosses(q, [x, y, w / 2 + 2, 8.5]))) ?? offStars[0] ?? places[0];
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
      i: p.i, dx: p.x - cam.sx(sky.x[p.i]), dy: p.y - cam.sy(sky.y[p.i]), w: p.w, size: p.size, spot: p.spot,
    }));
  }

  /**
   * The lines that numbers keep off: the figures of the chapters, or those between lit verses, and the reader's own. Not those that only light up
   * under the pointer, or numbers would jump with it.
   */
  private lines(): Curve[] {
    const { cam, W, H, model, own, focus, lit } = this.sky;
    const { z } = cam.view;
    const here = (i: number) => !focus || focus.at.has(i);
    return [
      ...model.links.flatMap((k, n) =>
        (focus ? here(k.i) && here(k.j) : lit ? lit.lines[n] : k.figure) ? [curveOf(this.sky, k.i, k.j, k.lane, k.figure ? figureEdge(z) : lineEdge(z))] : []),
      ...own.flatMap((k) => (here(k.i) && here(k.j) ? [curveOf(this.sky, k.i, k.j, k.lane, lineEdge(z))] : [])),
    ].filter((q) => crosses(q, [W / 2, H / 2, W / 2, H / 2]));
  }

  /** How many verses the chapter under the hand has, beside its name. */
  private countVerses(g: CanvasRenderingContext2D, taken: Taken): void {
    const { hotChapter, model, W, H, lit } = this.sky;
    this.count = null;
    const tag = this.tags.find((t) => 'chapter' in t.target && t.target.chapter === hotChapter);
    if (hotChapter === null || !tag) return;
    const all = model.chapters[hotChapter].stars.length;
    const text = lit ? `${lit.chapters.get(hotChapter) ?? 0} of ${all}` : `${all} verses`;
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
    this.countWidth = w;
    this.count = text;
  }

  /**
   * How much of each chapter is in the lit theme, beside every name with room for it. Numbers make way for these,
   * names don't. At rest each picks a side, and keeps it while the sky moves.
   */
  private tallyVerses(g: CanvasRenderingContext2D, used: Rect[], taken: Taken, still: boolean): void {
    const { cam, lit, hotChapter, model, W, H, x: xs, y: ys } = this.sky;
    const before = this.tallies;
    this.tallies = [];
    if (lit !== this.talliedFor) {
      // They fade when nothing else is lit. Otherwise the new ones are coming in where they were.
      this.gone = lit ? [] : before;
      this.goneBy = this.gone.length && !this.sky.calm ? this.tallyIn : 0;
      this.talliedFor = lit;
      this.tallySides.clear();
    }
    if (!lit || (!still && !this.tallySides.size)) return;
    const first = !this.tallySides.size;
    g.font = `500 ${TALLY}px ${TEXT}`;
    const h = digits(TALLY) + 4;
    const free = (x: number, y: number, w: number) => {
      if (x < 6 || x + w > W - 6 || y - h / 2 < 4 || y + h / 2 > H - 4 || taken(x - 3, y - h / 2, w + 6, h)) return false;
      for (let i = 0; i < model.count; i++) {
        if (Math.abs(cam.sx(xs[i]) - x - w / 2) < w / 2 + 4 && Math.abs(cam.sy(ys[i]) - y) < h / 2 + 2) return false;
      }
      return true;
    };
    const mistaken = (own: Title, x: number, y: number, w: number) =>
      [...this.titles, ...this.tallies.map((q) => ({ x: q.x, y: q.y - h / 2, w: q.w, h }))].some((q) =>
        q !== own && x - APART < q.x + q.w && x + w + APART > q.x && y - h / 2 - APART < q.y + q.h && y + h / 2 + APART > q.y);
    for (const t of this.titles) {
      if (!('chapter' in t.target)) continue;
      const c = t.target.chapter;
      const n = lit.chapters.get(c);
      // A chapter shown by its number alone is too far off for this. The one under the pointer has its own.
      if (!n || c === hotChapter || t.rows[0] === String(c)) continue;
      const text = `${n} of ${model.chapters[c].stars.length}`;
      const w = this.width(g, text);
      const [mx, my] = [t.x + t.w / 2, t.y + t.h / 2];
      // Just outside the room the name keeps for itself: under it, right, left, above.
      const sides = [
        [mx - w / 2, t.y + t.h + h / 2 + 2], [t.x + t.w + 10, my], [t.x - w - 10, my], [mx - w / 2, t.y - h / 2 - 2],
      ] as const;
      const kept = this.tallySides.get(c);
      const side = still ? sides.findIndex(([x, y]) => free(x, y, w) && !mistaken(t, x, y, w)) : (kept ?? -1);
      if (still) this.tallySides.set(c, side);
      if (side < 0 || !free(...sides[side], w)) continue;
      const [x, y] = sides[side];
      used.push([x - 3, y - h / 2, w + 6, h]);
      this.tallies.push({ title: t, text, x, y, w });
    }
    if (first && this.tallies.length) this.tallyIn = this.sky.calm ? 1 : 0;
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
