import type { ClusterId } from '../clusters.js';
import type { ConnectionTypeDef } from '../connectionTypes.js';
import { Camera } from './camera.js';
import { FLICKER, Painter } from './draw.js';
import { dragFrom, FAR, onStar, slop, tapOn, wheelDoes, type Drag, type Landing, type Tool } from './gestures.js';
import { catchReach, chapterReach, clamp, distanceToCurve, nearestStar, outlineOf, starReach, tagAt, tipPlace, within } from './hit.js';
import { SKY_LESSON_KEY, SKY_TAB_KEY } from './keys.js';
import { likelyPartners } from './likely.js';
import { footHome, nameHome, skyModel, starHome, type SkyModel } from './model.js';
import { Names, type Held } from './names.js';
import { Opening, type OpeningKind } from './opening.js';
import { newLineId } from './network.js';
import { skyTypes, unknownType, type SkyType } from './palette.js';
import { LightUp, PREVIEW } from './lightUp.js';
import { approach, ease, gather, mix, springAll } from './physics.js';
import type { SkyStore } from './store.js';
import { themeOf, type SkyLit, type SkyTheme } from './themes.js';
import { lineWith, runs, wordOf, type Piece, type SkyWord } from './words.js';
import {
  addLine, arrangeGroup, hasLine, joining, moveChapter, moveStars, putBack, removeGroup, removeLine, setNote,
  type Group, type Offset, type SkyLine,
} from './work.js';

/**
 * The sky itself: what is under the hand, what moves, and what is shown. It
 * draws on one canvas. React only draws the page around it, from `getUi()`.
 */

export type SkyPanel =
  | { kind: 'verse'; star: number }
  /** `link` is one of the app's lines, `own` the id of one of the reader's. */
  | { kind: 'line'; link: number | null; own: string | null }
  | { kind: 'mine' };

export interface SkyChoice {
  from: number;
  to: number;
  /** The reader turned the line round after pulling it. */
  swapped: boolean;
  /** The kind being looked at, not yet drawn. */
  type: string | null;
}

/** The one thing that is lit alone: a kind of line (`own` for the reader's own lines), a theme, or a word. */
export type Lens = { of: 'kind'; id: string } | { of: 'theme'; id: ClusterId } | { of: 'word'; id: string };

export const sameLens = (a: Lens | null, b: Lens | null): boolean => a?.of === b?.of && a?.id === b?.id;

/** The verses a theme or a word lights. A kind lights lines instead. */
export const litOf = (lens: Lens | null): SkyTheme | SkyWord | null =>
  lens?.of === 'theme' ? themeOf(lens.id) : lens?.of === 'word' ? wordOf(lens.id) : null;

/** The three parts of the Explore panel. */
export type ExploreTab = 'kinds' | 'themes' | 'words';
const TAB_OF: Record<Lens['of'], ExploreTab> = { kind: 'kinds', theme: 'themes', word: 'words' };

/** Everything the page around the sky needs to know. */
export interface SkyUi {
  tool: Tool;
  panel: SkyPanel | null;
  /** Choosing the second verse by tapping: the first one. */
  linkFrom: number | null;
  choice: SkyChoice | null;
  /** The reader's constellation that is open, by group key. */
  open: string | null;
  /** What is kept lit. */
  lens: Lens | null;
  /** The Explore panel is open. */
  explore: boolean;
  /** The tab it shows, or will show when it opens. */
  tab: ExploreTab;
  /** The line just drawn, while its note can be added. */
  made: string | null;
  /** The step of the walkthrough. Its card steps aside while something else is open. */
  lesson: LessonStep | null;
  /** The verse to press is off screen, too small, or can't be pulled from. */
  lessonLost: boolean;
}

/** The parts of the page that ride on the sky, placed each frame. */
export interface SkyElements {
  tip: HTMLElement | null;
  ring: HTMLElement | null;
  say: HTMLElement | null;
}

/** What the page does when the sky's opening begins, and when it has ended by itself or was cut short. */
export interface OpeningEvents {
  begin(): void;
  end(cutShort: boolean): void;
}

type Rect = readonly [x: number, y: number, w: number, h: number];

/** The three steps of the walkthrough: pull a line, drag a name, done. */
export type LessonStep = 1 | 2 | 3;

/** What the page covers, measured by the view. */
export interface SkyLayout {
  panelWidth: number;
  sheetHeight: number;
  cardHeight: number;
  /** Width taken by the choice card where it stands beside the ring, else 0. */
  cardSide: number;
  madeHeight: number;
  /** What names must stay clear of: every control, and the panels and cards below. */
  covers: readonly Rect[];
  /** The panels and cards, which hide the sky behind them. */
  panels: readonly Rect[];
  /** The walkthrough's card, while it shows. */
  lesson: Rect | null;
}

/** Under this width the top bar and the controls are smaller, and the Explore panel opens as a sheet. */
export const COMPACT = 1100;
/** Under this width the controls have no room for a name, and the one of a lit theme or word stands above them. */
const NARROW = 620;
export const LESSON_VERSE = '2.47';

export interface OwnLine {
  line: SkyLine;
  i: number;
  j: number;
  lane: number;
  type: SkyType;
}

interface Hold {
  pointer: number;
  drag: Drag | { kind: 'none' };
  landing: Landing;
  /** Where the press began and where it is now. */
  sx: number;
  sy: number;
  px: number;
  py: number;
  moved: boolean;
  /** A pulled line: its loose end, the verse it has caught, and the likely partners. */
  ex: number;
  ey: number;
  evx: number;
  evy: number;
  caught: number | null;
  /** How long the hand has rested on a number at the edge. */
  dwell: number;
  /** The sky has just travelled here: stay put until the hand has left the edge. */
  rest: boolean;
  /** The point on the sky the hand took hold of. */
  wx: number;
  wy: number;
  /** Recent places, for the coast after a pan. */
  trail: [number, number, number][];
}

/** Changes in the hand, not yet kept. */
interface Live {
  chapter: { number: number; offset: Offset } | null;
  stars: Map<number, Offset>;
  gathered: Map<number, Offset>;
}

const NONE: Offset = [0, 0];
/** How high the name of a lit theme or word is above the controls of a narrow window, with the gap under it. */
const THEME_ROW = 62;
const PINK = '240,183,159';
/** Further out than this the walkthrough's star is too small to press. */
const LEAST_LESSON = 0.42;
/** The walkthrough's example line draws itself once and a half: then the whole of it stays. */
const GHOST_ENDS = 1.6;

const EMPTY_LAYOUT: SkyLayout = { panelWidth: 0, sheetHeight: 0, cardHeight: 0, cardSide: 0, madeHeight: 0, covers: [], panels: [], lesson: null };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function remember(key: string, value = '1') {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The lesson shows again next time, or the panel opens on its first tab. Not worth saying.
  }
}

function lastTab(): ExploreTab {
  try {
    const tab = localStorage.getItem(SKY_TAB_KEY);
    return tab === 'themes' || tab === 'words' ? tab : 'kinds';
  } catch {
    return 'kinds';
  }
}

function buzz(ms: number) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // No vibration here.
  }
}

export class SkyEngine {
  readonly model: SkyModel = skyModel;
  readonly cam = new Camera();
  readonly store: SkyStore;
  W = 0;
  H = 0;
  calm = false;
  covers: SkyLayout['covers'] = [];
  panels: SkyLayout['panels'] = [];

  /** Stars, then the 18 chapter names. */
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  readonly tx: Float64Array;
  readonly ty: Float64Array;
  /** Where each starts in this window's arrangement. */
  private readonly homeX: Float64Array;
  private readonly homeY: Float64Array;

  readonly alpha: Float32Array;
  readonly glow: Float32Array;
  readonly flare: Float32Array;
  /** How much of the warm light of a lit verse each star has. */
  readonly warm: Float32Array;
  readonly linkAlpha: Float32Array;
  readonly linkColor: Float32Array;
  /** How strong the warm line between two lit verses is, and how much of it is drawn, from its earlier verse. */
  readonly linkWarm: Float32Array;
  readonly linkPart: Float32Array;
  /** While what is lit changes. */
  lighting: LightUp | null = null;
  /** While the sky opens. */
  opening: Opening | null = null;
  /** How far along each new line is, while it draws itself. */
  readonly born = new Map<string, number>();

  own: OwnLine[] = [];
  groups: { group: Group; stars: number[] }[] = [];
  focus: { key: string; at: Map<number, [number, number]>; x: number; y: number } | null = null;
  edgeVerses: { star: number; x: number; y: number; angle: number }[] = [];
  hotEdge: number | null = null;
  hoverGroup: string | null = null;

  ui: SkyUi = {
    tool: 'connect', panel: null, linkFrom: null, choice: null, open: null, lens: null, explore: false, tab: lastTab(),
    made: null, lesson: null, lessonLost: false,
  };
  types: SkyType[] = [];
  /** Average time to work out and draw a frame, in milliseconds. */
  frameMs = 0;

  private typeMap = new Map<string, SkyType>();
  private ownOf = new Map<number, OwnLine[]>();
  private likelyMemo = new Map<number, Map<number, number>>();
  private listeners = new Set<() => void>();

  private canvas: HTMLCanvasElement | null = null;
  private g: CanvasRenderingContext2D | null = null;
  private painter: Painter | null = null;
  readonly names = new Names(this);
  private els: SkyElements = { tip: null, ring: null, say: null };
  private layout: SkyLayout = EMPTY_LAYOUT;
  private density = 1;
  private slowFrames = 0;
  private tall = false;
  private arrangedFor = 0;
  /** The night alone, and the sky without what is in the hand, kept while a constellation is dragged. */
  private night: HTMLCanvasElement | null = null;
  private rest: HTMLCanvasElement | null = null;
  private restGood = false;
  /** What is kept changed during a drag, and stars outside the hand are still on their way. */
  private restMoves = false;

  private onOpening: OpeningEvents | null = null;
  /** The names and numbers, drawn once to fade in when the sky opens. */
  private words: HTMLCanvasElement | null = null;
  private firstDrawn = false;

  private raf = 0;
  private timer = 0;
  /** When the last frame was, or 0 after a pause. */
  private last = 0;
  private woken = true;
  /** The view as last drawn, to tell whether the sky has moved. */
  private readonly drawn = { x: 0, y: 0, z: 0, cx: 0, cy: 0 };
  private wasStill = false;
  /** While the hand or a wheel is moving the sky, the time at which it counts as at rest. */
  private restAt = 0;
  private flickerRaf = 0;

  private pointers = new Map<number, { x: number; y: number; touch: boolean }>();
  private hold: Hold | null = null;
  private space = false;
  private ctrl = false;
  /** Where the pointer is, when it is over the sky. */
  private at: [number, number] | null = null;
  /** Where the pointer was when the sky last moved under it. */
  private under: [number, number] | null = null;
  /** Safari reports a trackpad pinch by how much it has grown since it began. */
  private grown = 1;
  private pinch: { d: number; x: number; y: number } | null = null;
  private live: Live | null = null;
  /** Presses on the sky since one closed the Explore panel. */
  private sinceShut = Infinity;
  private lifted: { chapter: number | null; stars: Set<number>; up: number } | null = null;
  /** A line let go in empty sky, on its way back to its star. */
  private back: { star: number; x: number; y: number; t: number } | null = null;

  private hover: number | null = null;
  private hoverChapter: number | null = null;
  private hoverLink: number | null = null;
  private hoverOwn: string | null = null;
  private peek: Lens | null = null;
  /** What the stars and lines were last eased toward. */
  private easedFor: SkyLit | null = null;
  private easedTo = 1;
  /** The choice that has lit up in order. Coming back to it, all its verses light up together. */
  private greeted: Lens | null = null;
  /** The star the keyboard is on. */
  private keyAt: number | null = null;
  private tipFor: { star: number; lift: boolean } | { x: number; y: number } | null = null;

  /** The verse to press, and the one its example line reaches. */
  private lesson: { a: number; b: number } | null = null;
  /** Fly to this step's example once the card has a place. */
  private lessonFlight = false;
  private ghost = 0;
  private lessonTimer = 0;

  constructor(store: SkyStore) {
    this.store = store;
    const n = this.model.count;
    const points = () => new Float64Array(n + 18);
    this.x = points();
    this.y = points();
    this.vx = points();
    this.vy = points();
    this.tx = points();
    this.ty = points();
    this.homeX = points();
    this.homeY = points();
    this.alpha = new Float32Array(n).fill(0.92);
    this.glow = new Float32Array(n);
    this.flare = new Float32Array(n);
    this.warm = new Float32Array(n);
    this.linkAlpha = new Float32Array(this.model.links.length);
    this.linkColor = new Float32Array(this.model.links.length);
    this.linkWarm = new Float32Array(this.model.links.length);
    this.linkPart = new Float32Array(this.model.links.length).fill(1);
    this.takeHomes();
    this.refresh();
    this.x.set(this.tx);
    this.y.set(this.ty);
  }

  /* ================================================== the page's side ================================================== */

  getUi = (): SkyUi => this.ui;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private set(change: Partial<SkyUi>): void {
    this.ui = { ...this.ui, ...change };
    this.listeners.forEach((l) => l());
    this.wake();
  }

  /** Read out by screen readers. */
  say(text: string): void {
    if (this.els.say) this.els.say.textContent = text;
  }

  setTypes(types: ConnectionTypeDef[]): void {
    this.types = skyTypes(types);
    this.typeMap = new Map(this.types.map((t) => [t.id, t]));
    this.store.setTypes(types);
    this.refresh();
    this.set({});
  }

  typeOf(id: string, line?: SkyLine): SkyType {
    let t = this.typeMap.get(id);
    if (!t) {
      t = unknownType(id, line?.label, line?.color);
      this.typeMap.set(id, t);
    }
    return t;
  }

  /** Start drawing on this canvas. Returns a function that stops. */
  mount(canvas: HTMLCanvasElement, els: SkyElements): () => void {
    this.canvas = canvas;
    this.els = els;
    this.g = canvas.getContext('2d');
    if (this.g) this.painter = new Painter(this, this.g);

    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onCalm = () => {
      this.calm = calm.matches;
      if (this.calm) this.endOpening();
      this.wake();
    };
    onCalm();
    calm.addEventListener('change', onCalm);
    const onShow = () => {
      this.last = 0;
      this.wake();
    };
    document.addEventListener('visibilitychange', onShow);
    // A release that happens elsewhere never gets here.
    const onLeave = () => {
      this.ctrl = false;
      this.holdSpace(false);
      this.lose(() => true);
    };
    window.addEventListener('blur', onLeave);
    window.addEventListener('pagehide', onLeave);

    const on = <K extends keyof HTMLElementEventMap>(name: K, f: (e: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions) => {
      canvas.addEventListener(name, f, options);
      return () => canvas.removeEventListener(name, f, options);
    };
    const off = [
      on('contextmenu', (e) => e.preventDefault()),
      on('pointerdown', this.down),
      on('pointermove', this.moveTo),
      on('pointerup', this.up),
      on('pointercancel', this.up),
      // The browser took the pointer away without a release.
      on('lostpointercapture', (e) => this.lose((_, id) => id === e.pointerId)),
      on('gesturestart' as 'wheel', this.gesture),
      on('gesturechange' as 'wheel', this.gesture),
      on('gestureend' as 'wheel', this.gesture),
      on('pointerleave', () => {
        this.at = null;
        if (!this.pointers.size) this.clearHover();
      }),
      on('wheel', this.wheel, { passive: false }),
      on('dblclick', (e) => {
        const [px, py] = this.local(e);
        // The first of these two presses only closed the Explore panel.
        if (this.sinceShut === 1) return;
        if (!this.space && this.starAt(px, py, false) === null && !this.focus && !this.nameAt(px, py)) {
          this.cam.fly(this.cam.wx(px), this.cam.wy(py), this.cam.view.z * 1.8, this.calm);
          this.wake();
        }
      }),
      this.store.subscribe(() => this.refresh()),
    ];
    const fonts = document.fonts;
    if (fonts) {
      // Text drawn before its font arrives would stay in the wrong one.
      void Promise.all(['600', '700'].map((w) => fonts.load(`${w} 16px 'Josefin Sans'`, 'AĀĪ')))
        .catch(() => undefined)
        .then(() => {
          this.names.remeasure();
          this.words = null;
          this.restGood = false;
          this.wake();
        });
    }
    this.refresh();
    this.wake();
    this.nextFlicker();

    return () => {
      off.forEach((f) => f());
      calm.removeEventListener('change', onCalm);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('blur', onLeave);
      window.removeEventListener('pagehide', onLeave);
      cancelAnimationFrame(this.raf);
      cancelAnimationFrame(this.flickerRaf);
      window.clearTimeout(this.timer);
      window.clearTimeout(this.lessonTimer);
      this.raf = this.timer = 0;
      this.drop(true);
      this.pointers.clear();
      this.pinch = null;
      this.space = this.ctrl = false;
      this.opening = this.onOpening = this.words = null;
      this.canvas = this.g = this.painter = this.night = this.rest = null;
      this.els = { tip: null, ring: null, say: null };
    };
  }

  /** Whether to show the sky without an opening: with reduced motion, or for a certain verse or constellation. */
  get opensAtOnce(): boolean {
    return !this.g || this.calm || this.ui.panel !== null || this.ui.open !== null;
  }

  /** Open the sky slowly. Call it before the first `resize`, so that nothing is seen before. */
  startOpening(kind: OpeningKind, on: OpeningEvents): void {
    this.opening = new Opening(kind, this.model, this.homeX, this.homeY);
    this.onOpening = on;
    this.firstDrawn = false;
  }

  /** Show the whole sky at once. Does nothing when it is already there. */
  endOpening = (): void => this.closeOpening(true);

  private closeOpening(cutShort: boolean): void {
    if (!this.opening) return;
    const on = this.onOpening;
    this.opening = this.onOpening = this.words = null;
    // What the pointer rests on can light up now.
    this.under = this.at;
    this.wake();
    on?.end(cutShort);
  }

  /** The window's size, in CSS pixels. The first call also places the view. */
  resize(w: number, h: number): void {
    const first = this.W === 0;
    // Its clouds were made for the size it was.
    if (!first && (w !== this.W || h !== this.H)) this.endOpening();
    this.W = w;
    this.H = h;
    this.density = Math.min(2, window.devicePixelRatio || 1);
    const emptied = this.sizeCanvas();
    const was = this.tall;
    this.arrange();
    this.measure();
    if (this.compact && this.ui.explore && this.ui.panel) this.showExplore(false);
    if (first) {
      const a = this.aim();
      Object.assign(this.cam.view, { cx: a.x, cy: a.y });
      this.whole(0);
    } else if (was !== this.tall && !this.focus) this.whole(0);
    else this.cam.view.z = Math.max(this.cam.view.z, this.cam.min);
    this.wake();
    if (!emptied) return;
    // Drawn now, not on the next frame, so an empty sky is never seen.
    cancelAnimationFrame(this.raf);
    this.frame(performance.now());
  }

  setLayout(layout: SkyLayout): void {
    this.layout = layout;
    this.covers = layout.covers;
    this.panels = layout.panels;
    this.wake();
    this.flyWhenFree();
  }

  /** Show this walkthrough step's example once its card has a place and nothing is held. */
  private flyWhenFree(): void {
    if (!this.lessonFlight || !this.layout.lesson || this.hold) return;
    this.lessonFlight = false;
    this.flyToLesson();
  }

  /** Match the canvas to the window. Returns whether that emptied it: draw it again in the same frame. */
  private sizeCanvas(): boolean {
    const { canvas } = this;
    const w = Math.round(this.W * this.density);
    const h = Math.round(this.H * this.density);
    if (!canvas || (canvas.width === w && canvas.height === h)) return false;
    for (const c of [canvas, this.night, this.rest]) if (c) [c.width, c.height] = [w, h];
    this.restGood = false;
    return true;
  }

  /* ================================================== what is where ================================================== */

  get compact(): boolean {
    return this.W < COMPACT;
  }

  /** The verse whose panel is open. */
  get selected(): number | null {
    return this.ui.panel?.kind === 'verse' ? this.ui.panel.star : null;
  }

  get lens(): Lens | null {
    return this.ui.lens;
  }

  get lensShown(): Lens | null {
    return this.peek ?? this.ui.lens;
  }

  /** The kind of line that is lit now. */
  get kind(): string | null {
    const lens = this.lensShown;
    return lens?.of === 'kind' ? lens.id : null;
  }

  /** The theme or word lit now. It steps aside while a line is drawn, and has no place in an open constellation. */
  private get litLens(): Lens | null {
    return this.focus ? null : (this.peek ?? (this.pulling ? null : this.ui.lens));
  }

  /** The verses of the theme or word that is lit now. */
  get lit(): SkyLit | null {
    return litOf(this.litLens);
  }

  /** How much warm light those verses get: only some while a row is pointed at and nothing is chosen yet. */
  private get litTo(): number {
    return this.peek && !sameLens(this.peek, this.ui.lens) ? PREVIEW : 1;
  }

  get theme(): SkyTheme | null {
    const lens = this.litLens;
    return lens?.of === 'theme' ? themeOf(lens.id) : null;
  }

  get word(): SkyWord | null {
    const lens = this.litLens;
    return lens?.of === 'word' ? wordOf(lens.id) : null;
  }

  private get pulled(): number | null {
    const h = this.hold;
    return h?.moved && h.drag.kind === 'pull' ? h.drag.star : null;
  }

  get pulling(): boolean {
    return this.pulled !== null || this.ui.linkFrom !== null || this.ui.choice !== null;
  }

  get hotLink(): number | null {
    return this.hoverLink ?? (this.ui.panel?.kind === 'line' ? this.ui.panel.link : null);
  }

  get hotOwn(): string | null {
    return this.hoverOwn ?? (this.ui.panel?.kind === 'line' ? this.ui.panel.own : null);
  }

  get hotChapter(): number | null {
    return this.hoverChapter;
  }

  nameIndex = (chapter: number) => this.model.count + chapter - 1;

  /** Right under a chapter's own stars, wherever they are now. */
  footOf(chapter: number): [number, number] {
    const [fx, fy] = footHome(this.model, chapter, this.tall);
    const [nx, ny] = nameHome(chapter, this.tall);
    const n = this.nameIndex(chapter);
    return [fx + this.x[n] - nx, fy + this.y[n] - ny];
  }

  /** Where a line bends: a gentle arc across the sky, straight inside a figure. */
  bendOf(i: number, j: number, lane: number): [number, number] {
    const x1 = this.x[i];
    const y1 = this.y[i];
    const dx = this.x[j] - x1;
    const dy = this.y[j] - y1;
    const d = Math.hypot(dx, dy) || 1;
    const mx = x1 + dx / 2;
    const my = y1 + dy / 2;
    const arc = this.model.chapterOf[i] === this.model.chapterOf[j] || this.focus ? 0 : clamp(d * 0.14, 0, 150);
    const side = -dy * mx + dx * my > 0 ? -1 : 1;
    const by = arc * side + lane * 14;
    return [mx - (dy / d) * by, my + (dx / d) * by];
  }

  /** How strongly a star is ringed: selected, on the keyboard, caught by the line, or under the pointer. */
  ringOn(i: number): number {
    if (i === this.selected || i === this.keyAt || i === this.ui.linkFrom || i === this.hold?.caught) return 0.95;
    return i === this.hover && !this.hold ? 0.55 : 0;
  }

  /** The verse under the pointer or the keyboard while a theme or word is on. It shows its own lines and number then. */
  get pointed(): number | null {
    return this.litNumbers && !this.hold?.moved ? (this.hover ?? this.keyAt) : null;
  }

  /** Whether the lit verses show their numbers. Not yet while a row is only pointed at. */
  get litNumbers(): boolean {
    return this.lit !== null && this.litTo === 1;
  }

  /** The verse that has its number whatever else shows. A row that is pointed at leaves only that of an open verse. */
  private get numberedFirst(): number | null {
    return this.lit && !this.litNumbers ? this.selected : this.centre;
  }

  /** The verses a verse is linked to, by the app or by the reader. */
  linkedTo(star: number): number[] {
    this.areJoined(star, star);
    return [...this.neighbours!.set];
  }

  /** How much a verse's number deserves room. 3 and up are part of what the reader is doing; below 0 is hidden. */
  labelRank(i: number): number {
    const { choice } = this.ui;
    const star = this.numberedFirst;
    if (i === star || i === this.pointed || (choice && (i === choice.from || i === choice.to))) return 9;
    if (this.hold?.caught === i) return 8;
    if (this.taught === i) return 7;
    if (this.focus) return this.focus.at.has(i) ? 5 : -1;
    const source = this.pulled ?? this.ui.linkFrom;
    if (source !== null) {
      const s = this.likely(source).get(i);
      return s !== undefined ? 3 + s : this.model.weight[i];
    }
    if (choice) return -1;
    if (this.lit) {
      if (this.pointed !== null && this.areJoined(this.pointed, i)) return 2;
      return this.litNumbers && this.lit.stars[i] ? this.model.weight[i] : -1;
    }
    if (star !== null && this.areJoined(star, i)) return 4;
    return this.model.weight[i];
  }

  /** The star everything else is lit around. */
  get centre(): number | null {
    return this.selected ?? this.pulled ?? this.ui.linkFrom ?? this.hover ?? this.keyAt;
  }

  /** The star a pulled line has caught. */
  get caught(): number | null {
    return this.hold?.caught ?? null;
  }

  /** Whether the hand took hold of a constellation by its name. */
  get heldByName(): boolean {
    const { hold } = this;
    return !!hold?.moved && hold.landing.name !== null && (hold.drag.kind === 'chapter' || hold.drag.kind === 'group');
  }

  /** The stars that must keep their number, even while the sky moves. */
  get inHand(): number[] {
    const { choice } = this.ui;
    const all = [this.numberedFirst, this.pointed, this.caught, this.taught, choice?.from ?? null, choice?.to ?? null];
    return [...new Set(all.filter((i) => i !== null))];
  }

  private neighbours: { of: number; set: Set<number> } | null = null;

  private areJoined(a: number, b: number): boolean {
    if (this.neighbours?.of !== a) {
      const set = new Set<number>();
      for (const n of this.model.linksOf[a]) set.add(this.model.links[n].i).add(this.model.links[n].j);
      for (const k of this.ownOf.get(a) ?? []) set.add(k.i).add(k.j);
      set.delete(a);
      this.neighbours = { of: a, set };
    }
    return this.neighbours.set.has(b);
  }

  private likely(star: number): Map<number, number> {
    let m = this.likelyMemo.get(star);
    if (!m) {
      m = likelyPartners(this.model, star, this.tx, this.ty);
      this.likelyMemo.set(star, m);
    }
    return m;
  }

  /** The reader's own lines at a verse. */
  ownAt = (star: number): readonly OwnLine[] => this.ownOf.get(star) ?? [];

  /* ---------- arrangement ---------- */

  private takeHomes(): void {
    for (let i = 0; i < this.model.count; i++) [this.homeX[i], this.homeY[i]] = starHome(this.model, i, this.tall);
    for (let c = 1; c <= 18; c++) {
      const n = this.nameIndex(c);
      [this.homeX[n], this.homeY[n]] = nameHome(c, this.tall);
    }
  }

  /** A tall window has its own arrangement of the same figures. */
  private arrange(): void {
    const { W, H, compact } = this;
    // A phone's keyboard shortens the window. Only a change of width turns the sky there.
    if (compact && W === this.arrangedFor) return;
    this.arrangedFor = W;
    const zoom = (w: number, h: number) =>
      Math.min(W / w, (H - (compact ? 142 : 148)) / h);
    const tall = zoom(2230, 3310) > zoom(3300, 2100);
    if (tall === this.tall) return;
    this.tall = tall;
    this.takeHomes();
    this.aimStars();
    this.x.set(this.tx);
    this.y.set(this.ty);
    this.vx.fill(0);
    this.vy.fill(0);
  }

  private chapterOffset(c: number): Offset {
    if (this.live?.chapter?.number === c) return this.live.chapter.offset;
    return this.store.getState().work.chapters[c] ?? NONE;
  }

  private starOffset(i: number): Offset {
    return this.live?.stars.get(i) ?? this.store.getState().work.stars[this.model.verses[i].id] ?? NONE;
  }

  /** Where a star belongs when no constellation is open. */
  private placeOf(i: number): [number, number] {
    const c = this.chapterOffset(this.model.chapterOf[i]);
    const s = this.starOffset(i);
    return [this.homeX[i] + c[0] + s[0], this.homeY[i] + c[1] + s[1]];
  }

  private targetOf(i: number): [number, number] {
    const p = this.live?.gathered.get(i) ?? this.focus?.at.get(i);
    return p && this.focus ? [this.focus.x + p[0], this.focus.y + p[1]] : this.placeOf(i);
  }

  /** Goes up whenever a star is given another place. */
  arrangement = 0;

  /** Set where every star and name wants to be. */
  private aimStars(): void {
    this.arrangement++;
    for (let i = 0; i < this.model.count; i++) [this.tx[i], this.ty[i]] = this.targetOf(i);
    for (let c = 1; c <= 18; c++) {
      const n = this.nameIndex(c);
      const o = this.chapterOffset(c);
      this.tx[n] = this.homeX[n] + o[0];
      this.ty[n] = this.homeY[n] + o[1];
    }
    const { lifted } = this;
    if (!lifted?.up) return;
    // Picked up, a constellation comes a little closer. It grows about its own middle, name and all.
    let mx = 0;
    let my = 0;
    for (const i of lifted.stars) {
      mx += this.tx[i] / lifted.stars.size;
      my += this.ty[i] / lifted.stars.size;
    }
    const grow = (n: number) => {
      this.tx[n] += (this.tx[n] - mx) * lifted.up * 0.05;
      this.ty[n] += (this.ty[n] - my) * lifted.up * 0.05;
    };
    lifted.stars.forEach(grow);
    if (lifted.chapter !== null) grow(this.nameIndex(lifted.chapter));
  }

  /** Everything there is to see, wherever it has been moved. */
  private measure(): void {
    let l = Infinity;
    let r = -Infinity;
    let t = Infinity;
    let b = -Infinity;
    const take = (x: number, y: number, w: number, h: number) => {
      l = Math.min(l, x - w);
      r = Math.max(r, x + w);
      t = Math.min(t, y - h);
      b = Math.max(b, y + h);
    };
    for (let i = 0; i < this.model.count; i++) take(...this.placeOf(i), 40, 40);
    for (let c = 1; c <= 18; c++) {
      const n = this.nameIndex(c);
      const o = this.chapterOffset(c);
      take(this.homeX[n] + o[0], this.homeY[n] + o[1], 170, 60);
    }
    this.cam.box = { x: (l + r) / 2, y: (t + b) / 2, w: r - l, h: b - t };
    if (this.W) this.cam.min = this.fitZoom() * 0.8;
  }

  /* ---------- the free part of the window ---------- */

  private free(): { x: number; y: number; w: number; h: number } {
    const { compact, W, H, layout, ui } = this;
    // On a small screen the top bar steps aside while a kind of line is chosen.
    const top = !compact ? 64 : ui.choice ? 8 : 60;
    // The controls, and room for the name of a chapter that ends right above them.
    let bottom = compact ? 82 : 84;
    if (W < NARROW && litOf(ui.lens)) bottom += THEME_ROW;
    let right = 0;
    if (ui.panel) {
      if (layout.sheetHeight) bottom = layout.sheetHeight;
      else right = layout.panelWidth;
    }
    if (ui.choice && layout.cardSide) {
      right = layout.cardSide;
      bottom = 8;
    } else if (ui.choice) bottom = layout.cardHeight + 28;
    else if (ui.made) bottom += layout.madeHeight;
    return { x: 0, y: top, w: Math.max(120, W - right), h: Math.max(120, H - top - bottom) };
  }

  /** Where the middle of the view goes. */
  private aim(): { x: number; y: number } {
    const f = this.free();
    return { x: f.x + f.w / 2, y: f.y + f.h / 2 };
  }

  private fitZoom(): number {
    const f = this.free();
    const { box } = this.cam;
    return Math.min((f.w - 12) / box.w, (f.h - 12) / box.h, 1);
  }

  /** Show the whole sky. */
  whole = (ms?: number): void => {
    this.measure();
    const { box } = this.cam;
    this.cam.fly(box.x, box.y, this.fitZoom(), this.calm, ms);
    this.wake();
  };

  /** Bring these stars into view. */
  private show(stars: readonly number[], pad = 90, closest = 1.35, also: readonly [number, number][] = []): void {
    const f = this.free();
    const xs = [...stars.map((i) => this.tx[i]), ...also.map((p) => p[0])];
    const ys = [...stars.map((i) => this.ty[i]), ...also.map((p) => p[1])];
    const [a, b] = [Math.min(...xs), Math.max(...xs)];
    const [c, d] = [Math.min(...ys), Math.max(...ys)];
    const z = Math.min(closest, (f.w - pad * 1.6) / (b - a + 1), (f.h - pad) / (d - c + 1));
    this.cam.fly((a + b) / 2, (c + d) / 2, z, this.calm);
    this.wake();
  }

  private flyTo(i: number, z: number, ms?: number): void {
    this.cam.fly(this.tx[i], this.ty[i], z, this.calm, ms);
    this.wake();
  }

  zoomBy = (by: number): void => {
    const { view } = this.cam;
    this.cam.fly(view.x, view.y, view.z * by, this.calm, 320);
    this.wake();
  };

  /* ================================================== actions ================================================== */

  /** Take in what the store holds now. Also runs when sync brings a change. */
  private refresh(): void {
    const { work, groups } = this.store.getState();
    const { at, links, linksOf } = this.model;
    const indexed = (v: string) => at.get(v);
    this.groups = groups.map((group) => ({
      group,
      stars: group.verses.flatMap((v) => indexed(v) ?? []),
    }));
    this.ownOf = new Map();
    const seen = new Map<string, number>();
    this.own = work.lines.flatMap((line): OwnLine[] => {
      const i = indexed(line.from);
      const j = indexed(line.to);
      if (i === undefined || j === undefined) return [];
      const pair = i < j ? `${i}-${j}` : `${j}-${i}`;
      const before = seen.get(pair) ?? linksOf[i].filter((n) => links[n].i === j || links[n].j === j).length;
      seen.set(pair, before + 1);
      return [{ line, i, j, lane: before, type: this.typeOf(line.type, line) }];
    });
    for (const k of this.own) {
      for (const s of [k.i, k.j]) this.ownOf.set(s, [...(this.ownOf.get(s) ?? []), k]);
    }
    this.neighbours = null;
    this.likelyMemo.clear();

    const has = (id: string | null) => id !== null && work.lines.some((l) => l.id === id);
    if (!has(this.hoverOwn)) this.hoverOwn = null;
    const change: Partial<SkyUi> = {};
    if (this.ui.made && !has(this.ui.made)) change.made = null;
    if (this.ui.panel?.kind === 'line' && this.ui.panel.own && !has(this.ui.panel.own)) change.panel = null;
    if (this.focus) {
      const { key, at: was } = this.focus;
      const same = this.groups.find((g) => g.group.key === key) ?? this.groups.find((g) => g.stars.some((s) => was.has(s)));
      if (same) {
        this.gatherGroup(same);
        change.open = same.group.key;
      } else {
        this.focus = null;
        change.open = null;
      }
    }
    this.aimStars();
    this.measure();
    this.restGood = false;
    this.restMoves = this.lifted !== null;
    if (Object.keys(change).length) this.set(change);
    this.wake();
  }

  private gatherGroup({ group, stars }: { group: Group; stars: number[] }): void {
    const homes = stars.map((i) => this.placeOf(i));
    const ids = stars.map((i) => this.model.verses[i].id);
    const index = new Map(stars.map((s, k) => [s, k]));
    const lines = this.own.flatMap((k): [number, number][] => {
      const a = index.get(k.i);
      const b = index.get(k.j);
      return a !== undefined && b !== undefined && group.lines.some((l) => l.id === k.line.id) ? [[a, b]] : [];
    });
    const places = gather(ids, homes, lines, this.store.getState().work.gathered[group.key]);
    const old = this.focus;
    this.focus = {
      key: group.key,
      at: new Map(stars.map((s, k) => [s, places[k]])),
      x: old ? old.x : homes.reduce((s, h) => s + h[0], 0) / homes.length,
      y: old ? old.y : homes.reduce((s, h) => s + h[1], 0) / homes.length,
    };
  }

  openGroup = (key: string): void => {
    const found = this.groups.find((g) => g.group.key === key);
    if (!found?.stars.length) return;
    this.focus = null;
    this.gatherGroup(found);
    this.keyAt = null;
    this.set({ open: key, panel: null, lens: null, explore: false, made: null });
    this.aimStars();
    this.show(found.stars, 200, 1.25);
    this.say(`Opened ${found.group.name ?? 'constellation'}, ${plural(found.stars.length, 'verse')}`);
  };

  leaveGroup = (): void => {
    this.focus = null;
    this.set({ open: null });
    this.aimStars();
    this.whole(1100);
  };

  setTool = (tool: Tool): void => {
    if (this.ui.lesson === 3) this.closeLesson();
    this.set({ tool, linkFrom: tool === 'move' ? null : this.ui.linkFrom });
    this.say(tool === 'move' ? 'Move. Drag a star or a constellation.' : 'Connect. Pull a line from a star.');
  };

  /** Open or close the Explore panel. The sky stays where it is. */
  showExplore = (explore: boolean): void => {
    if (this.ui.explore === explore) return;
    if (explore) this.clearHover();
    else this.peek = null;
    if (this.canvas) this.canvas.style.cursor = explore ? 'default' : 'grab';
    this.set({ explore });
  };

  /** Turn to a tab of the Explore panel. It opens there the next time too. */
  showTab = (tab: ExploreTab): void => {
    if (this.ui.tab === tab) return;
    this.peek = null;
    remember(SKY_TAB_KEY, tab);
    this.set({ tab });
  };

  /** Keep one kind of line, one theme or one word lit, or nothing. */
  setLens = (lens: Lens | null): void => {
    this.showExplore(false);
    this.hideTip();
    if (lens) this.showTab(TAB_OF[lens.of]);
    const lit = litOf(lens);
    if (lit) return this.keepLit(lens!, lit);
    const was = this.ui.lens;
    this.set({ lens, panel: lens !== null && this.ui.panel?.kind === 'verse' ? null : this.ui.panel });
    if (lens !== null && !this.compact && this.cam.view.z > 0.6 && !this.focus) this.whole();
    if (lens) this.say(`${lens.id === 'own' ? 'Your own' : this.typeOf(lens.id).label} lines only`);
    else this.say(litOf(was) ? 'All verses' : 'All lines');
  };

  /** Keep a theme or a word lit, and clear away whatever would hide it. */
  private keepLit(lens: Lens, lit: SkyTheme | SkyWord): void {
    const { panel, made } = this.ui;
    // Text that no verse has would leave an empty sky.
    if (!lit.count) return;
    const gathered = this.focus !== null;
    if (gathered) {
      this.focus = null;
      this.aimStars();
    }
    // The verse the reader was on stays ringed, to be found again.
    if (panel?.kind === 'verse') this.keyAt = panel.star;
    this.set({
      lens,
      open: null,
      linkFrom: null,
      panel: this.compact || panel?.kind === 'verse' ? null : panel,
      made: this.compact ? null : made,
    });
    if (gathered || this.compact || this.cam.view.z > 0.6 || !this.inView(lit)) this.whole();
    this.say('title' in lit ? runs(lit) : `${lit.label}, ${plural(lit.count, 'verse')} in ${plural(lit.chapters.size, 'chapter')}`);
  }

  /** Whether any of these verses is in the free part of the window. */
  private inView({ stars }: SkyLit): boolean {
    const { cam } = this;
    const f = this.free();
    return stars.some((has, i) => {
      if (!has) return false;
      const x = cam.sx(this.x[i]);
      const y = cam.sy(this.y[i]);
      return x > f.x && x < f.x + f.w && y > f.y && y < f.y + f.h;
    });
  }

  peekLens = (lens: Lens | null): void => {
    this.peek = lens;
    this.wake();
  };

  /** Light a line while its row in a panel is under the pointer. */
  highlight = (link: number | null, own: string | null): void => {
    this.hoverLink = link;
    this.hoverOwn = own;
    this.wake();
  };

  openVerse = (star: number, go = false): void => {
    if (this.focus && !this.focus.at.has(star)) {
      this.focus = null;
      this.aimStars();
    }
    this.clearHover();
    this.set({ panel: { kind: 'verse', star }, made: null, open: this.focus ? this.ui.open : null, ...this.oneSheet() });
    const { view } = this.cam;
    if (go) this.flyTo(star, Math.max(view.z, 0.85));
    else {
      const f = this.free();
      const x = this.cam.sx(this.x[star]);
      const y = this.cam.sy(this.y[star]);
      if (x > f.x + f.w - 60 || x < f.x + 20 || y > f.y + f.h - 30) this.flyTo(star, view.z, 500);
    }
    this.say(this.nameOf(star));
  };

  openLine = (panel: { link: number | null; own: string | null }): void => {
    this.clearHover();
    this.set({ panel: { kind: 'line', ...panel }, made: null, ...this.oneSheet() });
  };

  /** Open a line's panel and bring both its verses into view. */
  goToLine = (own: string): void => {
    const k = this.own.find((o) => o.line.id === own);
    if (!k) return;
    this.openLine({ link: null, own });
    this.show([k.i, k.j]);
  };

  openMine = (): void => this.set({ panel: { kind: 'mine' }, made: null, ...this.oneSheet() });

  /** On a small screen a panel takes the place of the Explore panel. A wide window has room for both. */
  private oneSheet(): Partial<SkyUi> {
    return this.compact ? { explore: false } : {};
  }

  closePanel = (): void => {
    this.hoverLink = this.hoverOwn = null;
    this.set({ panel: null });
  };

  hideMade = (): void => {
    if (this.ui.made) this.set({ made: null });
  };

  private nameOf(star: number): string {
    const v = this.model.verses[star];
    return v.theme ? `${v.id}, ${v.theme}` : v.id;
  }

  /* ---------- drawing a line ---------- */

  /** Pick the other verse by tapping it or searching for it. */
  startLink = (from: number): void => {
    this.hideTip();
    this.set({ linkFrom: from, panel: null, explore: false, made: null, tool: 'connect' });
    this.say(`Choose the verse to join with ${this.model.verses[from].id}`);
  };

  stopLink = (): void => this.set({ linkFrom: null });

  openChoice(from: number, to: number): void {
    this.clearHover();
    this.keyAt = null;
    this.set({
      choice: { from, to, swapped: false, type: null },
      panel: null,
      explore: false,
      made: null,
      linkFrom: null,
    });
    this.flyTo(to, clamp(this.cam.view.z, 0.7, 1.6), 620);
    const id = (i: number) => this.model.verses[i].id;
    this.say(`Joined ${id(from)} to ${id(to)}. Choose a kind of line with the arrow keys.`);
  }

  preview = (type: string): void => {
    const { choice } = this.ui;
    if (!choice || choice.type === type || !this.canDraw(type)) return;
    this.set({ choice: { ...choice, type } });
  };

  /** Whether the reader has not drawn this kind between these two verses yet. */
  canDraw = (type: string): boolean => {
    const { choice } = this.ui;
    if (!choice) return false;
    const id = (i: number) => this.model.verses[i].id;
    return !hasLine(this.store.getState().work, id(choice.from), id(choice.to), type);
  };

  swap = (): void => {
    const { choice } = this.ui;
    if (choice) this.set({ choice: { ...choice, from: choice.to, to: choice.from, swapped: !choice.swapped } });
  };

  draw = (): void => {
    const { choice } = this.ui;
    if (!choice?.type || !this.canDraw(choice.type)) return;
    const from = this.model.verses[choice.from].id;
    const to = this.model.verses[choice.to].id;
    const { type } = choice;
    const { label } = this.typeOf(type);
    const merge = joining(this.store.getState().work, from, to);
    const id = newLineId(from, to, type);
    this.born.set(id, 0);
    this.flare[choice.to] = 1;
    this.set({ choice: null });
    this.store.change((w) => addLine(w, { id, from, to, type, note: '', strength: 5, label }));
    this.set({ made: id });
    buzz(12);
    this.say(
      `${label} line drawn from ${from} to ${to}.` +
        (merge ? ` ${merge.loses} is now part of ${merge.keeps}. Undo keeps them apart.` : ''),
    );
    if (this.ui.lesson === 1) this.teach(2);
    this.canvas?.focus({ preventScroll: true });
  };

  closeChoice = (): void => {
    const { choice } = this.ui;
    if (!choice) return;
    const [from, to] = choice.swapped ? [choice.to, choice.from] : [choice.from, choice.to];
    this.back = { star: from, x: this.x[to], y: this.y[to], t: 0 };
    this.set({ choice: null });
    this.canvas?.focus({ preventScroll: true });
  };

  /* ---------- changing what is kept ---------- */

  deleteLine = (id: string): void => {
    this.hoverOwn = null;
    if (this.store.change((w) => removeLine(w, id))) this.say('Line deleted. Undo brings it back.');
  };

  deleteGroup = (key: string): void => {
    if (this.store.change((w) => removeGroup(w, key))) this.say('Deleted. Undo brings it back.');
  };

  noteLine = (id: string, text: string): void => {
    if (this.store.change((w) => setNote(w, id, text))) this.say('Note kept');
  };

  nameGroup = (key: string, text: string): void => {
    const next = this.store.name(key, text);
    if (this.focus?.key === key) this.focus.key = next;
    if (this.ui.open === key) this.set({ open: next });
    const named = this.groups.find((g) => g.group.key === next)?.group.name;
    if (named) this.say(`Named ${named}`);
  };

  putBack = (): void => {
    if (this.store.change(putBack)) this.say('Every star is back in its place');
  };

  undo = (): void => {
    if (this.store.undo()) this.say('Undone');
  };

  redo = (): void => {
    if (this.store.redo()) this.say('Done again');
  };

  /** A verse picked in the search field. */
  take = (id: string): void => {
    const star = this.model.at.get(id);
    if (star === undefined) return;
    const from = this.ui.linkFrom;
    if (from !== null) {
      if (from !== star) this.openChoice(from, star);
      return;
    }
    this.openVerse(star, true);
  };

  /* ================================================== the hand ================================================== */

  private local(e: MouseEvent): [number, number] {
    const r = this.canvas!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private inFocus = (i: number) => !this.focus || this.focus.at.has(i);

  private near(px: number, py: number, reach: number): number | null {
    const { x, y } = this;
    return nearestStar({ x, y, weight: this.model.weight }, this.cam.view, px, py, reach, this.inFocus);
  }

  private starAt(px: number, py: number, touch: boolean): number | null {
    return this.near(px, py, starReach(this.cam.view.z, touch));
  }

  private chapterAt(px: number, py: number): number | null {
    if (this.focus) return null;
    const i = this.near(px, py, chapterReach(this.cam.view.z));
    return i === null ? this.areaAt(px, py) : this.model.chapterOf[i];
  }

  /** The chapter whose stars lie all around this point. Where two cross, the one with the nearer star. */
  private areaAt(px: number, py: number): number | null {
    const { x, y, model } = this;
    const wx = this.cam.wx(px);
    const wy = this.cam.wy(py);
    let best: number | null = null;
    let least = Infinity;
    for (const { number, stars } of model.chapters) {
      if (!within(outlineOf(stars.map((i) => [x[i], y[i]] as const)), wx, wy)) continue;
      const d = Math.min(...stars.map((i) => (x[i] - wx) ** 2 + (y[i] - wy) ** 2));
      if (d < least) [best, least] = [number, d];
    }
    return best;
  }

  /** The part of the window clear of the page's bars, where a name can be kept. */
  get open(): Rect {
    const f = this.free();
    return [f.x, f.y, f.w, f.h];
  }

  /** The chapter that fills the window, if one does. */
  get filling(): number | null {
    if (this.focus || this.ui.choice) return null;
    const [fx, fy, fw, fh] = this.open;
    const { cam, model } = this;
    // The one with the most stars in the window.
    const count = new Map<number, number>();
    const edges = new Map<number, [number, number, number, number]>();
    for (let i = 0; i < model.count; i++) {
      const x = cam.sx(this.x[i]);
      const y = cam.sy(this.y[i]);
      const c = model.chapterOf[i];
      if (x > fx && x < fx + fw && y > fy && y < fy + fh) count.set(c, (count.get(c) ?? 0) + 1);
      const e = edges.get(c) ?? [Infinity, -Infinity, Infinity, -Infinity];
      edges.set(c, [Math.min(e[0], x), Math.max(e[1], x), Math.min(e[2], y), Math.max(e[3], y)]);
    }
    const [c] = [...count].reduce<[number, number]>((a, q) => (q[1] > a[1] ? q : a), [0, 0]);
    if (!c) return null;
    const [l, r, t, b] = edges.get(c)!;
    const wide = Math.min(r, fx + fw) - Math.max(l, fx);
    const high = Math.min(b, fy + fh) - Math.max(t, fy);
    return wide > fw * 0.55 || high > fh * 0.55 ? c : null;
  }

  private nameAt(px: number, py: number) {
    return tagAt(this.names.tags, px, py);
  }

  private land(px: number, py: number, touch: boolean): Landing {
    const tag = this.nameAt(px, py);
    return {
      tool: this.ui.tool,
      space: this.space,
      touch,
      zoom: this.cam.view.z,
      focused: this.focus !== null,
      linking: this.ui.linkFrom !== null,
      star: this.starAt(px, py, touch),
      name: tag?.target ?? null,
      onLetters: !!tag && px > tag.x && px < tag.x + tag.w && py > tag.y && py < tag.y + tag.h,
      insideChapter: this.chapterAt(px, py),
    };
  }

  private lineAt(px: number, py: number): { link: number | null; own: string | null } | null {
    const { cam, x, y } = this;
    let best: { link: number | null; own: string | null } | null = null;
    let least = 9;
    const far = (i: number, j: number, lane: number) => {
      const [bx, by] = this.bendOf(i, j, lane);
      return distanceToCurve(px, py, [cam.sx(x[i]), cam.sy(y[i]), cam.sx(bx), cam.sy(by), cam.sx(x[j]), cam.sy(y[j])]);
    };
    if (!this.focus) {
      this.model.links.forEach((k, n) => {
        if (this.linkAlpha[n] <= 0.4 && this.linkWarm[n] * this.linkPart[n] < 0.8) return;
        const d = far(k.i, k.j, k.lane);
        if (d < least) {
          least = d;
          best = { link: n, own: null };
        }
      });
    }
    for (const k of this.own) {
      if (!this.inFocus(k.i) || !this.inFocus(k.j)) continue;
      const d = far(k.i, k.j, k.lane) - 3;
      if (d < least) {
        least = d;
        best = { link: null, own: k.line.id };
      }
    }
    return best;
  }

  private down = (e: PointerEvent): void => {
    if (e.button > 0 || !this.canvas) return;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer has already gone.
    }
    this.canvas.focus({ preventScroll: true });
    const touch = e.pointerType === 'touch';
    const [px, py] = this.local(e);
    // Only fingers come in twos. Any other pointer still here was let go without a word.
    this.lose((p, id) => id === e.pointerId || !touch || !p.touch || e.isPrimary);
    this.pointers.set(e.pointerId, { x: px, y: py, touch });
    this.sinceShut++;
    if (this.ui.explore) {
      // This press only closes the Explore panel: it takes hold of nothing, and stops nothing.
      this.sinceShut = 0;
      this.showExplore(false);
      this.canvas.style.cursor = 'default';
      return;
    }
    this.cam.stop();
    this.endNudge();
    this.keyAt = null;
    this.hideTip();
    this.wake();
    if (this.pointers.size === 2) {
      // A second finger means pinch: whatever the first one had begun is let go, unsaved.
      this.drop(true);
      const [a, b] = [...this.pointers.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      return;
    }
    if (this.pointers.size > 2) return;
    const landing = this.land(px, py, touch);
    const closing = this.ui.choice !== null && !this.space;
    this.hold = {
      pointer: e.pointerId,
      drag: closing ? { kind: 'none' } : dragFrom(landing),
      landing,
      sx: px, sy: py, px, py,
      moved: false,
      ex: 0, ey: 0, evx: 0, evy: 0,
      caught: null,
      dwell: 0,
      rest: false,
      wx: this.cam.wx(px),
      wy: this.cam.wy(py),
      trail: [],
    };
    if (closing) this.closeChoice();
    this.hoverChapter = this.hold.drag.kind === 'chapter' ? this.hold.drag.chapter : null;
  };

  /** Forget pointers that will never be let go. What was moved stays moved, and a pulled line goes back. */
  private lose(gone: (p: { touch: boolean }, id: number) => boolean): void {
    for (const [id, p] of [...this.pointers]) if (gone(p, id)) this.pointers.delete(id);
    if (!this.pointers.size) this.pinch = null;
    const h = this.hold;
    if (h && !this.pointers.has(h.pointer)) this.drop(h.drag.kind === 'pull', true);
  }

  private moveTo = (e: PointerEvent): void => {
    const [px, py] = this.local(e);
    // A mouse with no button down is holding nothing, whatever we missed.
    if (e.pointerType === 'mouse' && !e.buttons) this.lose((q) => !q.touch);
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      if (!this.pointers.size && e.pointerType !== 'touch' && !e.buttons) this.look(px, py);
      return;
    }
    const dx = px - p.x;
    const dy = py - p.y;
    p.x = px;
    p.y = py;
    this.wake();
    if (this.pinch) {
      if (this.pointers.size < 2) return;
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      this.cam.pan(mx - this.pinch.x, my - this.pinch.y);
      this.cam.zoomAt(mx, my, d / this.pinch.d);
      this.pinch = { d, x: mx, y: my };
      this.travel();
      return;
    }
    const h = this.hold;
    if (!h) return;
    if (!h.moved) {
      if (Math.hypot(px - h.sx, py - h.sy) < slop(p.touch)) return;
      h.moved = true;
      this.begin(h);
    }
    h.px = px;
    h.py = py;
    if (h.drag.kind === 'pan') {
      this.cam.pan(dx, dy);
      this.travel();
      const now = performance.now();
      h.trail.push([now, px, py]);
      while (h.trail.length > 2 && now - h.trail[0][0] > 90) h.trail.shift();
    }
  };

  private up = (e: PointerEvent): void => {
    if (!this.pointers.delete(e.pointerId)) return;
    if (this.pinch) {
      // Lifting one finger of two leaves the other doing nothing, so the sky doesn't jump.
      if (!this.pointers.size) this.pinch = null;
      return;
    }
    const h = this.hold;
    if (!h) return;
    const cancelled = e.type === 'pointercancel';
    this.drop(cancelled);
    if (!h.moved && !cancelled && h.drag.kind !== 'none') this.tap(h);
    if (h.moved && e.pointerType !== 'touch') this.look(...this.local(e));
    this.flyWhenFree();
  };

  private wheel = (e: WheelEvent): void => {
    e.preventDefault();
    const [px, py] = this.local(e);
    const does = wheelDoes(e, this.ctrl, this.H);
    this.cam.stop();
    if (does.kind === 'zoom') this.cam.zoomAt(px, py, does.by);
    else this.cam.pan(does.dx, does.dy);
    this.slideUnder(px, py);
  };

  /** Safari's own events for a pinch on a trackpad. Fingers on a screen are followed as pointers. */
  private gesture = (e: Event): void => {
    e.preventDefault();
    const { scale } = e as Event & { scale: number };
    const by = e.type === 'gesturestart' ? 1 : scale / this.grown;
    this.grown = scale;
    if (this.pointers.size || e.type === 'gestureend') return;
    const [px, py] = this.local(e as MouseEvent);
    this.cam.stop();
    this.cam.zoomAt(px, py, by);
    this.slideUnder(px, py);
  };

  /** The sky moves and the pointer doesn't: what it points at is looked up again at rest. */
  private slideUnder(px: number, py: number): void {
    this.travel();
    if (!this.pointers.size) {
      this.clearHover();
      this.under = [px, py];
    }
    this.wake();
  }

  /** The hand or a wheel has moved the sky, and may again in a moment. */
  private travel(): void {
    this.restAt = performance.now() + 130;
  }

  /** The Ctrl key itself, to tell it from a pinch. */
  holdCtrl(down: boolean): void {
    this.ctrl = down;
  }

  /** Space pressed, or let go. While it is down every drag moves the sky. */
  holdSpace(down: boolean): void {
    if (this.space === down) return;
    this.space = down;
    if (this.hold) return;
    if (this.at) this.look(...this.at);
  }

  /** A press has turned into a drag. */
  private begin(h: Hold): void {
    const { drag } = h;
    if (this.canvas) this.canvas.style.cursor = drag.kind === 'pull' ? 'crosshair' : drag.kind === 'none' ? 'default' : 'grabbing';
    if (this.lifted) {
      // The last one is put down at once.
      this.lifted = null;
      this.aimStars();
    }
    this.restGood = false;
    // A hand on the sky is done with the note, and the walkthrough goes on.
    if (this.ui.lesson === 2) this.hideMade();
    if (drag.kind === 'pull') {
      h.ex = this.x[drag.star];
      h.ey = this.y[drag.star];
      this.set({ made: null, panel: this.ui.panel?.kind === 'verse' ? null : this.ui.panel });
      this.say(`Pulling a line from ${this.model.verses[drag.star].id}`);
      return;
    }
    if (drag.kind === 'none' || drag.kind === 'pan') return;
    this.live = { chapter: null, stars: new Map(), gathered: new Map() };
    if (drag.kind === 'chapter') {
      this.lifted = { chapter: drag.chapter, stars: new Set(this.model.chapters[drag.chapter].stars), up: 0 };
    } else if (drag.kind === 'group') {
      const stars = this.groups.find((g) => g.group.key === drag.group)?.stars ?? [];
      this.lifted = { chapter: null, stars: new Set(stars), up: 0 };
    }
  }

  /** Each frame while something is held. */
  private carry(frames: number): void {
    const h = this.hold;
    if (!h?.moved || h.drag.kind === 'pan' || h.drag.kind === 'none') return;
    const { cam } = this;
    const pull = h.drag.kind === 'pull' ? h.drag.star : null;
    const edge = pull !== null ? this.edgeVerses.find((q) => Math.hypot(q.x - h.px, q.y - h.py) < 30) : undefined;
    this.hotEdge = edge?.star ?? null;

    // Held at the edge, the sky slides past.
    let ax = 0;
    let ay = 0;
    if (!edge && h.caught === null) {
      const f = this.free();
      const rim = 54;
      ax = h.px < f.x + rim ? -1 : h.px > f.x + f.w - rim ? 1 : 0;
      ay = h.py < rim ? -1 : h.py > this.H - rim ? 1 : 0;
      if (h.rest) {
        if (ax || ay) ax = ay = 0;
        else h.rest = false;
      }
    }
    if ((ax || ay) && !cam.flying) cam.pan(-ax * 9 * frames, -ay * 9 * frames);
    if (edge) {
      h.dwell += frames;
      if (h.dwell > 22) {
        h.dwell = -60;
        h.rest = true;
        this.flyTo(edge.star, Math.max(cam.view.z, 0.8));
      }
    } else h.dwell = 0;

    const wx = cam.wx(h.px);
    const wy = cam.wy(h.py);
    if (pull !== null) return this.stretch(h, pull, wx, wy, frames);
    if (!this.live) return;
    const dx = wx - h.wx;
    const dy = wy - h.wy;
    const { work } = this.store.getState();
    if (h.drag.kind === 'chapter') {
      const o = work.chapters[h.drag.chapter] ?? NONE;
      this.live.chapter = { number: h.drag.chapter, offset: [o[0] + dx, o[1] + dy] };
    } else if (h.drag.kind === 'group') {
      for (const i of this.lifted?.stars ?? []) this.shift(i, dx, dy);
    } else if (h.drag.kind === 'star') this.shift(h.drag.star, dx, dy);
    this.aimStars();
  }

  /** Move a star this far from where it is kept, without keeping it yet. */
  private shift(i: number, dx: number, dy: number): void {
    const live = (this.live ??= { chapter: null, stars: new Map(), gathered: new Map() });
    const p = this.focus?.at.get(i);
    if (p) {
      live.gathered.set(i, [p[0] + dx, p[1] + dy]);
      return;
    }
    const o = this.store.getState().work.stars[this.model.verses[i].id] ?? NONE;
    live.stars.set(i, [o[0] + dx, o[1] + dy]);
  }

  /** The pulled line follows the hand, and catches a star when it comes near one. */
  private stretch(h: Hold, from: number, wx: number, wy: number, frames: number): void {
    const { cam } = this;
    let j = this.near(h.px, h.py, catchReach(cam.view.z, h.landing.touch));
    const home = Math.hypot(cam.sx(this.x[from]) - h.px, cam.sy(this.y[from]) - h.py);
    if (j === from || home < 16) j = null;
    if (j !== h.caught) {
      h.caught = j;
      if (j !== null) {
        this.flare[j] = 1;
        this.say(this.nameOf(j));
        if (h.landing.touch) buzz(8);
      }
    }
    const tx = j !== null ? this.x[j] : wx;
    const ty = j !== null ? this.y[j] : wy;
    if (this.calm) {
      h.ex = tx;
      h.ey = ty;
    } else {
      const k = j !== null ? 0.34 : 0.5;
      h.evx = (h.evx + (tx - h.ex) * k * frames) * 0.5 ** frames;
      h.evy = (h.evy + (ty - h.ey) * k * frames) * 0.5 ** frames;
      h.ex += h.evx * frames;
      h.ey += h.evy * frames;
    }
    if (j !== null && (h.landing.touch || cam.view.z <= 0.75)) this.tipOn(j, h.landing.touch);
    else this.hideTip();
  }

  /** The hand lets go. `cancelled` keeps nothing: a second finger came down, or the system took the touch. */
  private drop(cancelled: boolean, lost = false): void {
    const h = this.hold;
    this.hold = null;
    this.hoverChapter = null;
    this.hotEdge = null;
    this.edgeVerses = [];
    if (!h?.moved) return;
    this.wake();
    const { drag } = h;
    if (drag.kind === 'pull') {
      this.hideTip();
      if (!cancelled && h.caught !== null) this.openChoice(drag.star, h.caught);
      else this.back = { star: drag.star, x: h.ex, y: h.ey, t: 0 };
      return;
    }
    if (drag.kind === 'pan') {
      this.restAt = 0;
      if (cancelled || lost || this.calm || h.trail.length < 2) return;
      const a = h.trail[0];
      const b = h.trail[h.trail.length - 1];
      const now = performance.now();
      const t = Math.max(16, now - a[0]);
      if (now - b[0] < 60) this.cam.coast(((b[1] - a[1]) / t) * 16, ((b[2] - a[2]) / t) * 16);
      return;
    }
    if (cancelled) {
      this.live = null;
      this.aimStars();
      return;
    }
    if (this.keepLive()) {
      this.say(drag.kind === 'star' ? `${this.model.verses[drag.star].id} moved` : 'Constellation moved');
      if (this.ui.lesson === 2 && drag.kind === 'chapter') this.teach(3);
    }
  }

  /** Keep what was moved: one step for undo. */
  private keepLive(): boolean {
    const { live, focus } = this;
    this.live = null;
    if (!live) return false;
    const { verses } = this.model;
    const changed = this.store.change((w) => {
      let next = w;
      if (live.chapter) next = moveChapter(next, live.chapter.number, live.chapter.offset);
      if (live.stars.size) next = moveStars(next, new Map([...live.stars].map(([i, o]) => [verses[i].id, o])));
      if (live.gathered.size && focus) {
        const all = new Map([...focus.at, ...live.gathered]);
        next = arrangeGroup(next, focus.key, new Map([...all].map(([i, p]) => [verses[i].id, p])));
      }
      return next;
    });
    this.aimStars();
    return changed;
  }

  private tap(h: Hold): void {
    const l = h.landing;
    const t = tapOn(l);
    if (t.kind === 'link-to') {
      const from = this.ui.linkFrom;
      if (from !== null && t.star !== from) this.openChoice(from, t.star);
      return;
    }
    if (t.kind === 'open-verse') return this.openVerse(t.star);
    if (t.kind === 'open-group') return this.openGroup(t.group);
    if (t.kind === 'zoom-chapter') return this.showChapter(t.chapter);
    if (l.linking) return;
    const far = l.touch && l.zoom < FAR && !l.focused;
    const line = far ? null : this.lineAt(h.px, h.py);
    if (line) return this.openLine(line);
    if (l.zoom < 0.55 && l.insideChapter !== null) return this.showChapter(l.insideChapter);
    const { panel } = this.ui;
    if (panel?.kind === 'verse' || panel?.kind === 'line') this.closePanel();
    this.hideMade();
  }

  showChapter(c: number): void {
    const { stars, title } = this.model.chapters[c];
    this.flyInto([...stars, this.nameIndex(c)], this.fillZoom(c));
    this.say(`Chapter ${c}, ${title}, ${plural(stars.length, 'verse')}`);
  }

  /** How close a chapter comes when it fills the window. Its numbers all show from a little before that. */
  fillZoom(c: number): number {
    return this.zoomInto([...this.model.chapters[c].stars, this.nameIndex(c)], this.compact ? 24 : 60, 1.35);
  }

  /** The part of the window clear of the page's controls and the walkthrough's card. */
  private clearing(): Rect {
    const f = this.free();
    const { lesson } = this.layout;
    return [f.x, f.y, f.w, Math.max(80, (lesson ? lesson[1] - 12 : f.y + f.h) - f.y)];
  }

  /** The zoom at which these stars and names fill the clearing, with this much to spare on each side. */
  private zoomInto(of: readonly number[], pad: number, closest: number): number {
    const [, , w, h] = this.clearing();
    let [l, r, t, b] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const i of of) {
      l = Math.min(l, this.tx[i]);
      r = Math.max(r, this.tx[i]);
      t = Math.min(t, this.ty[i]);
      b = Math.max(b, this.ty[i]);
    }
    return Math.min(closest, Math.max(40, w - pad * 2) / (r - l + 1), Math.max(40, h - pad * 2) / (b - t + 1));
  }

  /** Bring these stars and names to the middle of the clearing, though the view's own middle is elsewhere. */
  private flyInto(of: readonly number[], z: number): void {
    const [x, y, w, h] = this.clearing();
    const xs = of.map((i) => this.tx[i]);
    const ys = of.map((i) => this.ty[i]);
    const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
    const aim = this.aim();
    this.cam.fly(mid(xs) - (x + w / 2 - aim.x) / z, mid(ys) - (y + h / 2 - aim.y) / z, z, this.calm);
    this.wake();
  }

  /* ---------- the pointer passing over ---------- */

  private look(px: number, py: number): void {
    this.at = [px, py];
    if (!this.canvas || this.opening) return;
    if (this.ui.choice || this.ui.explore) {
      this.canvas.style.cursor = this.space && !this.ui.explore ? 'grab' : 'default';
      return;
    }
    const l = this.land(px, py, false);
    const drag = dragFrom(l);
    const star = !l.space && onStar(l) ? l.star : null;
    const name = star === null && !l.space && !l.linking ? l.name : null;
    const line = star === null && !name && !l.space && !l.linking ? this.lineAt(px, py) : null;
    this.hover = star;
    this.hoverGroup = name && 'group' in name ? name.group : null;
    this.hoverChapter = drag.kind === 'chapter' ? drag.chapter : null;
    this.hoverLink = line?.link ?? null;
    this.hoverOwn = line?.own ?? null;
    // An open hand wherever a drag would move something.
    this.canvas.style.cursor =
      star !== null && l.linking ? 'pointer' : drag.kind === 'pull' ? 'crosshair' : line && l.tool === 'connect' ? 'pointer' : 'grab';
    if (this.hover !== null) this.tipOn(this.hover, false);
    else if (line) {
      const own = this.own.find((k) => k.line.id === line.own);
      const k = own ?? this.model.links[line.link!];
      const type = own ? own.type : this.typeOf(this.model.links[line.link!].type);
      const { verses } = this.model;
      this.tipText(type.label, `${verses[k.i].id}${type.directional ? ' → ' : ' and '}${verses[k.j].id}`);
      this.tipFor = { x: px, y: py - 14 };
    } else this.hideTip();
    this.wake();
  }

  private clearHover(): void {
    this.hover = this.hoverChapter = this.hoverLink = null;
    this.hoverGroup = this.hoverOwn = null;
    this.hideTip();
    this.wake();
  }

  private tipText(strong: string, rest: string | Piece[]): void {
    const { tip } = this.els;
    if (!tip) return;
    tip.children[0].textContent = strong;
    tip.children[1].replaceChildren(
      ...(typeof rest === 'string' ? [rest] : rest.map(([text, on]) => {
        if (!on) return text;
        const word = document.createElement('mark');
        word.textContent = text;
        return word;
      })),
    );
    tip.hidden = false;
  }

  private tipOn(star: number, lift: boolean): void {
    const verse = this.model.verses[star];
    this.tipText(verse.id, this.wordLine(star) ?? verse.theme ?? '');
    this.tipFor = { star, lift };
  }

  /** With a word on, the line of a lit verse that has it. */
  private wordLine(star: number): Piece[] | null {
    const { word } = this;
    return word?.stars[star] ? lineWith(word, this.model.verses[star]) : null;
  }

  private hideTip(): void {
    this.tipFor = null;
    if (this.els.tip) this.els.tip.hidden = true;
  }

  /* ---------- the keyboard ---------- */

  /** Handle a key pressed on the sky. Returns whether it meant something here. */
  key(e: KeyboardEvent): boolean {
    const { ui } = this;
    const k = e.key;
    const step: readonly [number, number] | undefined = (
      { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as const
    )[k as 'ArrowUp'];
    if (ui.choice) {
      if (k === 'Escape') this.closeChoice();
      else if (step) this.stepType(step[0] + step[1]);
      else if (k === 'Enter' && ui.choice.type) this.draw();
      else return false;
      return true;
    }
    if (k === 'Escape') {
      if (ui.linkFrom !== null) this.stopLink();
      else if (this.lessonShown) this.closeLesson();
      else if (ui.made) this.hideMade();
      else if (ui.panel) this.closePanel();
      else if (this.focus) this.leaveGroup();
      else return false;
      return true;
    }
    const at = this.keyAt ?? this.selected;
    if (step) {
      if (at === null) {
        const { cx, cy } = this.cam.view;
        const start = this.near(cx, cy, Infinity);
        if (start !== null) this.landOn(start);
      } else if (ui.tool === 'move' && e.shiftKey) this.nudge(at, step, e.altKey);
      else {
        const next = this.starToward(at, step);
        if (next !== null) this.landOn(next);
      }
      return true;
    }
    if (k === 'Enter' && at !== null) {
      if (ui.linkFrom === null) this.openVerse(at);
      else if (at !== ui.linkFrom) this.openChoice(ui.linkFrom, at);
      return true;
    }
    if (k === 'c' || k === 'C') {
      this.setTool('connect');
      if (at !== null) {
        this.keyAt = at;
        this.startLink(at);
      }
    } else if (k === 'm' || k === 'M') this.setTool('move');
    else if (k === '0') {
      if (this.focus) this.leaveGroup();
      else this.whole();
    } else if (k === '+' || k === '=') this.zoomBy(1.5);
    else if (k === '-') this.zoomBy(1 / 1.5);
    else if ((k === 'Delete' || k === 'Backspace') && ui.panel?.kind === 'line' && ui.panel.own) this.deleteLine(ui.panel.own);
    else return false;
    return true;
  }

  keyUp(e: KeyboardEvent): void {
    if (e.key === ' ') this.holdSpace(false);
    if (e.key === 'Control') this.holdCtrl(false);
    if (e.key === 'Shift' || e.key.startsWith('Arrow')) this.endNudge();
  }

  private stepType(by: number): void {
    const { choice } = this.ui;
    const free = this.types.filter((t) => this.canDraw(t.id));
    if (!choice || !free.length) return;
    const now = free.findIndex((t) => t.id === choice.type);
    const next = free[now < 0 ? (by > 0 ? 0 : free.length - 1) : (now + by + free.length) % free.length];
    this.preview(next.id);
    this.say(`${next.label}. ${next.meaning}`);
  }

  private starToward(from: number, [dx, dy]: readonly [number, number]): number | null {
    let best: number | null = null;
    let least = Infinity;
    for (let i = 0; i < this.model.count; i++) {
      if (i === from || !this.inFocus(i)) continue;
      const x = this.x[i] - this.x[from];
      const y = this.y[i] - this.y[from];
      const ahead = x * dx + y * dy;
      const aside = Math.abs(x * dy) + Math.abs(y * dx);
      if (ahead > 4 && aside < ahead * 1.6 && ahead + aside * 2 < least) {
        least = ahead + aside * 2;
        best = i;
      }
    }
    return best;
  }

  private landOn(i: number): void {
    this.keyAt = i;
    if (this.ui.panel?.kind === 'verse') this.closePanel();
    const from = this.ui.linkFrom;
    const shares = from !== null && this.likely(from).has(i) ? `, shares ideas with ${this.model.verses[from].id}` : '';
    const line = this.wordLine(i);
    // The keyboard rests on a star as the pointer does.
    if (line) this.tipOn(i, false);
    else this.hideTip();
    this.say(this.nameOf(i) + shares + (line ? `, ${line.map(([text]) => text).join('')}` : ''));
    const f = this.free();
    const x = this.cam.sx(this.x[i]);
    const y = this.cam.sy(this.y[i]);
    const { z } = this.cam.view;
    if (z < 0.6 || x < f.x + 80 || y < 90 || x > f.x + f.w - 80 || y > f.y + f.h - 60) this.flyTo(i, Math.max(z, 0.8), 380);
    this.wake();
  }

  /** Shift and an arrow move the star, with Alt its constellation. Held down, it is one step for undo. */
  private nudge(i: number, step: readonly [number, number], constellation: boolean): void {
    const by = 12;
    if (constellation && !this.focus) {
      const c = this.model.chapterOf[i];
      const o = this.chapterOffset(c);
      this.live ??= { chapter: null, stars: new Map(), gathered: new Map() };
      this.live.chapter = { number: c, offset: [o[0] + step[0] * by, o[1] + step[1] * by] };
    } else {
      const [x, y] = this.targetOf(i);
      const kept = this.focus?.at.get(i);
      const stored = this.store.getState().work.stars[this.model.verses[i].id] ?? NONE;
      const c = this.chapterOffset(this.model.chapterOf[i]);
      const [bx, by0] = kept && this.focus
        ? [this.focus.x + kept[0], this.focus.y + kept[1]]
        : [this.homeX[i] + c[0] + stored[0], this.homeY[i] + c[1] + stored[1]];
      this.shift(i, x - bx + step[0] * by, y - by0 + step[1] * by);
    }
    this.aimStars();
    this.wake();
  }

  private endNudge(): void {
    if (this.live && !this.hold && this.keepLive()) this.say('Moved');
  }

  /* ================================================== the lesson ================================================== */

  /** Show how to pull a line, once, to someone who has not drawn one. */
  greet(after = 1400): void {
    let seen = true;
    try {
      seen = localStorage.getItem(SKY_LESSON_KEY) !== null;
    } catch {
      // Storage is blocked, so the lesson would come back every time. Leave it to the button.
    }
    if (seen || this.own.length || this.ui.lesson !== null) return;
    this.lessonTimer = window.setTimeout(() => {
      if (!this.ui.panel && !this.ui.choice && !this.hold && !this.focus) this.startLesson();
    }, after);
  }

  startLesson = (): void => {
    if (this.focus) {
      this.focus = null;
      this.aimStars();
    }
    const a = this.model.at.get(LESSON_VERSE)!;
    let b = a;
    let least = Infinity;
    for (const [j, s] of this.likely(a)) {
      const d = Math.hypot(this.tx[j] - this.tx[a], this.ty[j] - this.ty[a]) / Math.sqrt(s);
      if (d > 90 && d < least) {
        least = d;
        b = j;
      }
    }
    this.lesson = { a, b };
    this.ghost = 0;
    remember(SKY_LESSON_KEY);
    this.teach(1, { tool: 'connect', lens: null, explore: false, made: null, panel: null, open: null, linkFrom: null });
  };

  /** Close the walkthrough. The view stays where it is. */
  closeLesson = (): void => {
    if (this.ui.lesson === null) return;
    this.lessonFlight = false;
    this.cam.stop();
    this.set({ lesson: null, lessonLost: false });
  };

  private teach(step: LessonStep, change: Partial<SkyUi> = {}): void {
    this.lessonFlight = step !== 3;
    this.ghost = 0;
    this.set({ ...change, lesson: step, lessonLost: false });
  }

  /** The walkthrough's card is on the page: one card at a time, and it waits for the others. */
  get lessonShown(): boolean {
    const { lesson, panel, choice, made, linkFrom, open, explore } = this.ui;
    return lesson !== null && !(explore && this.compact) && !panel && !choice && !made && linkFrom === null && open === null;
  }

  /** The verse to press, while the walkthrough points at it. */
  get taught(): number | null {
    return this.lesson && this.ui.lesson === 1 && this.lessonShown ? this.lesson.a : null;
  }

  /** Back to the verse to press. */
  showLesson = (): void => {
    if (this.ui.tool !== 'connect') this.setTool('connect');
    this.ghost = 0;
    this.set({ lens: null, lessonLost: false });
    this.flyToLesson();
    this.canvas?.focus({ preventScroll: true });
  };

  private flyToLesson(): void {
    const { lesson } = this;
    if (this.ui.lesson === 1 && lesson) {
      const pair = [lesson.a, lesson.b];
      this.flyInto(pair, Math.max(0.6, this.zoomInto(pair, 60, this.compact ? 1.05 : 1.3)));
    }
    if (this.ui.lesson !== 2) return;
    // Nothing to do where a whole name is already in reach.
    const [x, y, w, h] = this.clearing();
    const inReach = this.names.tags.some(
      (t) => 'chapter' in t.target && t.w > 60 && t.x > x && t.x + t.w < x + w && t.y > y && t.y + t.h < y + h,
    );
    if (!inReach) this.flyInto([...this.model.chapters[2].stars, this.nameIndex(2)], this.fillZoom(2));
  }

  /** Whether the verse to press can't be pressed where the view is now. */
  private isLost(): boolean {
    const { taught, cam } = this;
    if (taught === null) return false;
    const px = cam.sx(this.x[taught]);
    const py = cam.sy(this.y[taught]);
    const edge = 12;
    return (
      this.ui.tool !== 'connect' ||
      cam.view.z < LEAST_LESSON ||
      px < edge || px > this.W - edge || py < edge || py > this.H - edge ||
      this.covers.some(([x, y, w, h]) => px > x - edge && px < x + w + edge && py > y - edge && py < y + h + edge)
    );
  }

  /* ================================================== time ================================================== */

  /** Something changed: draw again. */
  wake = (): void => {
    this.woken = true;
    // The next frame draws everything, the flickering star too.
    cancelAnimationFrame(this.flickerRaf);
    this.flickerRaf = 0;
    if (!this.g || this.raf) return;
    this.raf = requestAnimationFrame(this.frame);
  };

  private frame = (now: number): void => {
    this.raf = 0;
    const { g, painter, calm, cam, drawn } = this;
    if (!g || !painter || !this.W || document.hidden) return;
    const began = performance.now();
    this.openFurther(now);
    const dt = this.last ? clamp(now - this.last, 1, 48) : 16.67;
    this.last = now;
    const frames = dt / 16.67;

    let changed = this.woken;
    this.woken = false;
    cam.step(dt, this.aim(), calm);
    this.carry(frames);
    if (this.lift(frames)) changed = true;
    const star = this.hold?.moved && this.hold.drag.kind === 'star' ? this.hold.drag.star : null;
    const shifting = springAll(this, frames, star, calm);
    const { x, y, z, cx, cy } = cam.view;
    const travelled = x !== drawn.x || y !== drawn.y || z !== drawn.z || cx !== drawn.cx || cy !== drawn.cy;
    Object.assign(drawn, cam.view);
    if (travelled || this.restMoves) this.restGood = false;
    this.restMoves &&= this.lifted !== null && this.othersMove(this.lifted);
    const still = !travelled && !shifting && !cam.flying && began >= this.restAt;
    if (still && this.under && !this.hold) this.look(...this.under);
    if (still) this.under = null;
    if (travelled || shifting || still !== this.wasStill) changed = true;
    this.wasStill = still;
    const { lit, litTo } = this;
    const other = lit !== this.easedFor || (lit !== null && litTo !== this.easedTo);
    // With reduced motion a theme or word is there at once, and gone at once.
    const pace = calm && other ? Infinity : frames;
    if (other) this.light(lit, litTo, now);
    this.easedFor = lit;
    this.easedTo = litTo;
    if (!this.peek && !this.pulling) this.greeted = this.ui.lens;
    if (calm) this.lighting = null;
    const more = this.lighting?.at(now);
    if (this.lighting) {
      changed = true;
      this.restGood = false;
    }
    if (this.easeStars(pace, frames)) changed = true;
    if (this.easeLinks(pace)) changed = true;
    if (this.names.step(frames, calm)) changed = true;
    // A line in the hand has light running along it, one let go is on its way back, and the walkthrough shows how.
    if (this.born.size || this.pulled !== null || this.back || this.showing) changed = true;

    if (changed) {
      // First, because it can empty the canvas.
      if (!this.opening) this.adapt(dt);
      this.paint(g, painter, now, frames, still);
      this.placeElements();
      if (this.ui.lesson !== null && !cam.flying && !this.hold) {
        const lessonLost = this.isLost();
        if (lessonLost !== this.ui.lessonLost) this.set({ lessonLost });
      }
      const spent = performance.now() - began;
      this.frameMs = this.frameMs ? this.frameMs * 0.95 + spent * 0.05 : spent;
    }
    if (!more) this.lighting = null;
    if (this.raf) return;
    // At rest there is nothing to draw, so nothing runs.
    if (changed || this.woken || this.opening || !still || (this.hold?.moved && this.live)) this.raf = requestAnimationFrame(this.frame);
    else this.last = 0;
  };

  private openFurther(now: number): void {
    const { opening } = this;
    if (!opening) return;
    this.woken = true;
    // The first picture takes the longest to draw, so the clock starts with the second.
    if (!this.firstDrawn) return void (this.firstDrawn = true);
    if (!opening.running) this.onOpening?.begin();
    opening.step(now);
    if (opening.ended) this.closeOpening(false);
  }

  /** Begin to light other verses, from how bright each one is now. */
  private light(lit: SkyLit | null, full: number, now: number): void {
    if (this.calm) return;
    const kind = !lit ? 'away' : this.peek || sameLens(this.ui.lens, this.greeted) ? 'together' : 'order';
    this.lighting = new LightUp(now, kind, lit, full, this.model.links, this);
    this.names.hold();
    this.painter?.hold();
  }

  /** Whether a star or name that is not in the hand is still on its way to its place. */
  private othersMove({ chapter, stars }: Held): boolean {
    const name = chapter === null ? -1 : this.nameIndex(chapter);
    return this.x.some((x, i) => i !== name && !stars.has(i) && (x !== this.tx[i] || this.y[i] !== this.ty[i]));
  }

  /** Every few seconds, one of the stars far behind flickers softly, if the sky is at rest. */
  private nextFlicker(): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.flicker();
      this.nextFlicker();
    }, 4000 + Math.random() * 6000);
  }

  /** Only the few pixels around the star are drawn: what was there is kept and put back. */
  private flicker(): void {
    const { g, painter, canvas, W, H, density: d } = this;
    if (!g || !painter || !canvas || this.calm || this.raf || this.flickerRaf || document.hidden) return;
    const clear = painter.farStars().filter(([x, y]) =>
      x > FLICKER && x < W - FLICKER && y > FLICKER && y < H - FLICKER &&
      this.names.isClear(x, y, FLICKER) && this.near(x, y, FLICKER + 12) === null);
    if (!clear.length) return;
    const [x, y, r] = clear[Math.floor(Math.random() * clear.length)];
    const size = Math.ceil((FLICKER * 2 + 2) * d);
    const left = Math.round(x * d - size / 2);
    const top = Math.round(y * d - size / 2);
    const was = document.createElement('canvas');
    was.width = was.height = size;
    was.getContext('2d')!.drawImage(canvas, -left, -top);
    let began = 0;
    const draw = (now: number) => {
      began ||= now;
      const t = Math.min(1, (now - began) / 1300);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(was, left, top);
      g.setTransform(d, 0, 0, d, 0, 0);
      painter.g = g;
      if (t < 1) painter.flicker(x, y, r, t);
      this.flickerRaf = t < 1 ? requestAnimationFrame(draw) : 0;
    };
    this.flickerRaf = requestAnimationFrame(draw);
  }

  /** On a device that can't keep up, draw fewer pixels. */
  private adapt(dt: number): void {
    this.slowFrames = dt > 26 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
    if (this.slowFrames < 24 || this.density <= 1) return;
    this.slowFrames = 0;
    this.density = Math.max(1, this.density - 0.5);
    this.sizeCanvas();
  }

  private paint(g: CanvasRenderingContext2D, painter: Painter, now: number, frames: number, still: boolean): void {
    const d = this.density;
    const { lifted } = this;
    if (lifted && !this.restGood) this.keepRest(painter, lifted);
    // The words first find their places, because lines stop for them.
    if (!lifted) this.names.lay(g, still);
    painter.gaps = this.names.gaps(lifted, 'held');
    // While the sky opens, the whole picture grows about the middle of the star map.
    const { opening } = this;
    const k = opening?.scale ?? 1;
    g.setTransform(d * k, 0, 0, d * k, d * (1 - k) * this.cam.sx(0), d * (1 - k) * this.cam.sy(0));
    painter.g = g;
    if (lifted) {
      // The rest of the sky is one picture, dimmed by laying the night over it.
      g.drawImage(this.rest!, 0, 0, this.W, this.H);
      g.globalAlpha = lifted.up * 0.55;
      g.drawImage(this.night!, 0, 0, this.W, this.H);
      g.globalAlpha = 1;
      const held = (i: number, j: number) => lifted.stars.has(i) || lifted.stars.has(j);
      painter.appLines(held);
      if (painter.ownLines(frames, held)) this.woken = true;
      painter.stars((i) => lifted.stars.has(i));
    } else {
      painter.night();
      painter.appLines();
      if (painter.ownLines(frames)) this.woken = true;
      painter.stars();
    }

    const h = this.hold;
    if (h?.moved && h.drag.kind === 'pull') {
      painter.pulledLine(h.drag.star, this.cam.sx(h.ex), this.cam.sy(h.ey), PINK, now, 1, [h.evx, h.evy]);
    }
    const { choice } = this.ui;
    if (choice) {
      const [a, b] = choice.swapped ? [choice.to, choice.from] : [choice.from, choice.to];
      const rgb = choice.type ? this.typeOf(choice.type).rgb : '216,207,195';
      painter.pulledLine(a, this.cam.sx(this.x[b]), this.cam.sy(this.y[b]), rgb, null);
    }
    if (this.back) {
      const { back } = this;
      back.t += this.calm ? 1 : (frames * 16.67) / 300;
      if (back.t >= 1) this.back = null;
      else {
        const u = 1 - ease(back.t);
        const px = this.cam.sx(mix(this.x[back.star], back.x, u));
        painter.pulledLine(back.star, px, this.cam.sy(mix(this.y[back.star], back.y, u)), PINK, null, u);
      }
    }
    const { lesson, taught } = this;
    if (lesson && taught !== null && !h) {
      // A line draws itself from the first verse to the second, to show the pull. With reduced motion it is just there.
      const { a, b } = lesson;
      let u = 1;
      let fade = 1;
      let swell = 0;
      if (this.showing) {
        this.ghost = Math.min(GHOST_ENDS, this.ghost + frames / 180);
        const part = this.ghost % 1;
        // The second time it stays.
        fade = clamp(part / 0.1, 0, 1) * (this.ghost < 1 ? clamp((0.92 - part) / 0.2, 0, 1) : 1);
        u = ease(clamp((part - 0.12) / 0.45, 0, 1));
        swell = (1 - Math.cos((this.ghost / GHOST_ENDS) * Math.PI * 6)) / 2;
      }
      const at = [this.cam.sx(this.x[a]), this.cam.sy(this.y[a])] as const;
      const to = [this.cam.sx(this.x[b]), this.cam.sy(this.y[b])] as const;
      painter.pulledLine(a, mix(at[0], to[0], u), mix(at[1], to[1], u), PINK, null, fade * 0.75);
      painter.pressHere(at[0], at[1], swell);
    }
    if (opening) {
      if (!opening.words) return;
      this.words ??= this.drawWords();
      g.globalAlpha = opening.words;
      g.drawImage(this.words, 0, 0, this.W, this.H);
      g.globalAlpha = 1;
    } else if (lifted) this.names.paint(g, lifted, 'held');
    else this.names.paint(g);
  }

  private drawWords(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = this.canvas!.width;
    c.height = this.canvas!.height;
    const g = c.getContext('2d')!;
    g.setTransform(this.density, 0, 0, this.density, 0, 0);
    this.names.paint(g);
    return c;
  }

  /** The walkthrough's example line is drawing itself: twice, and then it stays. */
  private get showing(): boolean {
    return this.taught !== null && !this.calm && !this.hold && this.ghost < GHOST_ENDS;
  }

  /** Draw the sky without what is in the hand, once, to use for as long as the view stays. */
  private keepRest(painter: Painter, lifted: Held): void {
    const make = () => {
      const c = document.createElement('canvas');
      c.width = this.canvas!.width;
      c.height = this.canvas!.height;
      return c;
    };
    this.night ??= make();
    this.rest ??= make();
    const d = this.density;
    const night = this.night.getContext('2d')!;
    night.setTransform(d, 0, 0, d, 0, 0);
    painter.g = night;
    painter.night();
    const rest = this.rest.getContext('2d')!;
    rest.setTransform(d, 0, 0, d, 0, 0);
    painter.g = rest;
    rest.drawImage(this.night, 0, 0, this.W, this.H);
    const others = (i: number, j = i) => !lifted.stars.has(i) && !lifted.stars.has(j);
    this.names.lay(rest, false);
    painter.gaps = this.names.gaps(lifted, 'rest');
    painter.appLines(others);
    painter.ownLines(0, others);
    painter.stars((i) => others(i));
    this.names.paint(rest, lifted, 'rest');
    this.restGood = true;
  }

  /** A constellation in the hand rises, and settles when it is put down. */
  private lift(frames: number): boolean {
    const { lifted, hold } = this;
    if (!lifted) return false;
    const held = !!hold?.moved && (hold.drag.kind === 'chapter' || hold.drag.kind === 'group');
    const goal = held ? 1 : 0;
    if (held && lifted.up === 1) return false;
    lifted.up += (goal - lifted.up) * (this.calm ? 1 : approach(0.18, frames));
    if (Math.abs(goal - lifted.up) < 0.004) lifted.up = goal;
    if (!held && !lifted.up) this.lifted = null;
    this.aimStars();
    return true;
  }

  /** Bring every star toward how bright it should be now. */
  private easeStars(pace: number, frames: number): boolean {
    const { model, focus, ui, alpha, glow, warm, flare, cam, W, H, lighting } = this;
    const { choice } = ui;
    const chapter = this.hotChapter;
    const { centre, pointed } = this;
    const source = choice ? null : (this.pulled ?? ui.linkFrom);
    const partners = source !== null ? this.likely(source) : null;
    const { kind, lit, litTo } = this;
    let tied: Set<number> | null = null;
    if (kind !== null) {
      tied = new Set();
      for (const k of this.own) if (kind === 'own' || k.type.id === kind) tied.add(k.i).add(k.j);
      if (kind !== 'own') for (const k of model.links) if (k.type === kind) tied.add(k.i).add(k.j);
    }
    const lifted = this.lifted?.stars ?? null;
    const caught = this.hold?.caught ?? null;
    const rate = approach(0.18, pace);
    const outside: [number, number, number, number][] = [];
    let busy = false;
    for (let i = 0; i < model.count; i++) {
      // The rest of the sky is a kept picture meanwhile.
      if (lifted && !lifted.has(i) && !lighting) continue;
      let a = 0.92;
      let b = 0;
      if (focus) {
        a = focus.at.has(i) ? 1 : 0.07;
        b = focus.at.has(i) ? 0.35 : 0;
      }
      if (choice) {
        const one = i === choice.from || i === choice.to;
        a = one ? 1 : focus ? a * 0.4 : 0.2;
        b = one ? 1 : 0;
      } else if (lit) {
        // Its glow is the warm light, which has a strength of its own.
        a = lit.stars[i] ? 1 : 0.2;
        if (i === centre || i === pointed) a = b = 1;
        else if (!lit.stars[i] && pointed !== null && this.areJoined(pointed, i)) {
          a = 0.85;
          b = 0.3;
        }
      } else if (partners && !focus) {
        const s = partners.get(i);
        a = i === source ? 1 : s ? 0.75 + s * 0.25 : 0.26;
        b = i === source ? 1 : s ? s * 0.95 : 0;
      } else if (tied && !focus) {
        a = tied.has(i) ? 1 : 0.2;
        b = tied.has(i) ? 0.3 : 0;
      } else if (centre !== null) {
        const joined = this.areJoined(centre, i);
        if (!focus) a = i === centre || joined ? 1 : this.selected !== null ? 0.3 : 0.6;
        if (i === centre) b = 1;
        else if (joined && !focus) b = 0.55;
      }
      // Under the pointer a chapter's name says how much of it is lit. Its stars stay as they are.
      if (chapter !== null && model.chapterOf[i] === chapter && !focus && !lit) {
        a = 1;
        b = Math.max(b, 0.45);
      }
      if (lifted?.has(i)) {
        a = 1;
        b = Math.max(b, 0.6);
      }
      if (i === caught) b = 1.3;
      if (!lighting) {
        const w = lit?.stars[i] ? litTo : 0;
        if (Math.abs(w - warm[i]) > 0.02) busy = true;
        warm[i] += (w - warm[i]) * rate;
      }
      if (!lighting?.star(i, a, b, this)) {
        if (Math.abs(a - alpha[i]) + Math.abs(b - glow[i]) > 0.02) busy = true;
        alpha[i] += (a - alpha[i]) * rate;
        glow[i] += (b - glow[i]) * rate;
      }
      if (flare[i] > 0.01) {
        flare[i] *= 0.94 ** frames;
        busy = true;
      } else flare[i] = 0;

      const s = this.pulled !== null ? partners?.get(i) : undefined;
      if (s !== undefined && s > 0.72 && this.inFocus(i)) {
        const x = cam.sx(this.x[i]);
        const y = cam.sy(this.y[i]);
        if (x < -20 || y < -20 || x > W + 20 || y > H + 20) outside.push([s, i, x, y]);
      }
    }
    this.edgeVerses = this.pulled === null ? [] : this.placeAtEdge(outside);
    return busy;
  }

  /** Up to four likely verses that are out of sight, as numbers at the edge nearest them. */
  private placeAtEdge(outside: [number, number, number, number][]): SkyEngine['edgeVerses'] {
    const f = this.free();
    const cx = f.x + f.w / 2;
    const cy = f.y + f.h / 2;
    const out: SkyEngine['edgeVerses'] = [];
    outside.sort((p, q) => q[0] - p[0]);
    for (const [, star, x, y] of outside) {
      const angle = Math.atan2(y - cy, x - cx);
      const k = Math.min(
        (f.w / 2 - 44) / Math.abs(Math.cos(angle) || 1e-6),
        (f.h / 2 - 26) / Math.abs(Math.sin(angle) || 1e-6),
      );
      const px = cx + Math.cos(angle) * k;
      const py = cy + Math.sin(angle) * k;
      if (out.some((q) => Math.hypot(q.x - px, q.y - py) < 74)) continue;
      out.push({ star, x: px, y: py, angle });
      if (out.length === 4) break;
    }
    return out;
  }

  /** Bring every app line toward how bright, and whether in color, it should be now. */
  private easeLinks(pace: number): boolean {
    const { model, focus, linkAlpha, linkColor, linkWarm, linkPart, pulling, selected, lighting } = this;
    const { z } = this.cam.view;
    const { kind, lit, litTo } = this;
    const { centre, pointed } = this;
    const chapter = this.hotChapter;
    const hot = this.hotLink;
    const lifted = this.lifted?.stars ?? null;
    const rate = approach(0.2, pace);
    let busy = false;
    for (let n = 0; n < model.links.length; n++) {
      const k = model.links[n];
      const held = !!lifted && (lifted.has(k.i) || lifted.has(k.j));
      if (lifted && !held && !lighting) continue;
      const inside = model.chapterOf[k.i] === model.chapterOf[k.j];
      let a = k.figure ? 0.78 : inside ? clamp(z * 0.2, 0.05, 0.16) : clamp(z * 0.06, 0.018, 0.045);
      let c = 0;
      let w = lit?.lines[n] && litTo === 1 ? 1 : 0;
      const touches = centre !== null && (k.i === centre || k.j === centre);
      if (focus) a = focus.at.has(k.i) && focus.at.has(k.j) ? 0.35 : 0;
      else if (lit) {
        // Under a line between two lit verses too: the warm one draws itself over it.
        a = k.figure ? 0.14 : inside ? 0.03 : 0;
        if (pointed !== null && (k.i === pointed || k.j === pointed)) {
          c = 1;
          a = 0.6;
          w = 0;
        }
      } else if (kind !== null) {
        c = k.type === kind ? 1 : 0;
        a = c ? 0.82 : inside ? 0.05 : 0;
      } else if (pulling) {
        c = touches ? 1 : 0;
        a = touches ? 0.5 : inside ? 0.14 : 0.015;
      } else if (selected !== null) {
        c = touches ? 1 : 0;
        a = touches ? 0.95 : inside ? 0.13 : 0.015;
      } else if (touches) {
        c = 1;
        a = 0.75;
      }
      if (chapter !== null && kind === null && !lit && centre === null && inside && model.chapterOf[k.i] === chapter && !focus) {
        a = k.figure ? 1 : 0.3;
      }
      if (n === hot) {
        a = c = 1;
        w = 0;
      }
      if (held) {
        if (!lifted.has(k.i) || !lifted.has(k.j)) {
          a = 0.12;
          w = 0;
        } else if (k.figure) {
          a = 1;
          w = 0;
        }
      }
      if (lighting?.line(n, a, c, w, this)) continue;
      if (Math.abs(a - linkAlpha[n]) + Math.abs(c - linkColor[n]) + Math.abs(w - linkWarm[n]) > 0.01) busy = true;
      linkAlpha[n] += (a - linkAlpha[n]) * rate;
      linkColor[n] += (c - linkColor[n]) * rate;
      linkWarm[n] += (w - linkWarm[n]) * rate;
      if (1 - linkPart[n] > 0.01) busy = true;
      linkPart[n] += (1 - linkPart[n]) * rate;
    }
    return busy;
  }

  /** The parts of the page that ride on the sky. */
  private placeElements(): void {
    const { tip, ring } = this.els;
    const { cam, ui } = this;
    if (tip && this.tipFor) {
      const w = tip.offsetWidth;
      const h = tip.offsetHeight;
      let { x, y } = { x: 0, y: 0 };
      if ('star' in this.tipFor) {
        x = cam.sx(this.x[this.tipFor.star]);
        y = cam.sy(this.y[this.tipFor.star]) - 20 - (this.tipFor.lift ? 46 : 0);
      } else ({ x, y } = this.tipFor);
      const [left, top] = tipPlace(x, y, w, h, this.W, this.layout.lesson);
      tip.style.transform = `translate(${left}px,${top}px)`;
    }
    if (ring && ui.choice) {
      const at = ui.choice.swapped ? ui.choice.from : ui.choice.to;
      ring.style.transform = `translate(${cam.sx(this.x[at])}px,${cam.sy(this.y[at])}px)`;
    }
  }
}
