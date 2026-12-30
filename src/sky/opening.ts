import { clamp } from './hit.js';
import { SKY_OPENED_KEY } from './keys.js';
import type { SkyModel } from './model.js';
import { ease, mix } from './physics.js';

/** The sky opens in full once per visit, and after that in a short version without clouds. */
export type OpeningKind = 'full' | 'short';

type Span = readonly [from: number, ms: number];

interface Times {
  ends: number;
  /** From the plain color of the page that was there while the sky loaded. */
  ground: Span;
  /** The outermost circle begins this long after the center, and each takes this long. */
  circles: Span;
  /** When the first chapter comes, and how long until the last one does. */
  chapters: Span;
  star: number;
  /** The stars of a chapter don't all come at once. */
  apart: number;
  /** A line begins this long after its chapters, and takes this long to draw itself. */
  line: Span;
  grow: Span;
  /** The size it grows from. */
  from: number;
  /** Names and numbers. sky.css has the same times for the buttons. */
  words: Span;
}

/** In milliseconds. The clouds have their own, in clouds.ts. */
const TIMES: Record<OpeningKind, Times> = {
  full: {
    ends: 3000, ground: [0, 420], circles: [220, 280], chapters: [340, 1050], star: 560, apart: 200,
    line: [300, 640], grow: [300, 2100], from: 0.95, words: [2300, 700],
  },
  short: {
    ends: 600, ground: [0, 160], circles: [60, 160], chapters: [0, 140], star: 260, apart: 40,
    line: [80, 260], grow: [0, 560], from: 0.98, words: [280, 320],
  },
};

/** The radius of the outermost circle. */
const OUTERMOST = 1548;

const soft = (t: number) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

/**
 * How much of the sky shows while it opens. Everything stands in its final
 * place from the start, so nothing here says where anything is.
 */
export class Opening {
  /** Milliseconds since it began. */
  t = 0;
  private began = -1;
  private readonly times: Times;
  private readonly model: SkyModel;
  /** When each chapter comes: those nearest the center first. */
  private readonly comes: number[];

  constructor(kind: OpeningKind, model: SkyModel, x: ArrayLike<number>, y: ArrayLike<number>) {
    this.times = TIMES[kind];
    this.model = model;
    const middle = (stars: number[], of: ArrayLike<number>) => stars.reduce((sum, i) => sum + of[i], 0) / stars.length;
    const far = model.chapters.map(({ stars }) => (stars.length ? Math.hypot(middle(stars, x), middle(stars, y)) : 0));
    const least = Math.min(...far.slice(1));
    const most = Math.max(...far.slice(1));
    const [first, spread] = this.times.chapters;
    this.comes = far.map((d) => first + (Math.max(0, d - least) / (most - least || 1)) * spread);
  }

  get running(): boolean {
    return this.began >= 0;
  }

  get ended(): boolean {
    return this.t >= this.times.ends;
  }

  /** Move on to this time. The first call starts the clock. */
  step(now: number): void {
    if (this.began < 0) this.began = now;
    this.t = now - this.began;
  }

  private part([from, ms]: Span): number {
    return soft((this.t - from) / ms);
  }

  get ground(): number {
    return this.part(this.times.ground);
  }

  /** The circles come from the center out. */
  circle(r: number): number {
    const [spread, ms] = this.times.circles;
    return this.part([(r / OUTERMOST) * spread, ms]);
  }

  star(i: number): number {
    const { times, model, comes } = this;
    return this.part([comes[model.chapterOf[i]] + model.phase[i] * times.apart, times.star]);
  }

  /** How much of a line between two stars is drawn, once the chapters of both have come. */
  line(i: number, j: number): number {
    const { model, comes } = this;
    const [after, ms] = this.times.line;
    const from = Math.max(comes[model.chapterOf[i]], comes[model.chapterOf[j]]) + after;
    return ease(clamp((this.t - from) / ms, 0, 1));
  }

  get scale(): number {
    const [from, ms] = this.times.grow;
    return mix(this.times.from, 1, 1 - (1 - clamp((this.t - from) / ms, 0, 1)) ** 2.4);
  }

  get words(): number {
    return this.part(this.times.words);
  }
}

/** For a browser that keeps nothing: at least until the page is loaded again. */
let openedHere = false;

/** In full the first time in this tab, then short. */
export function nextOpening(): OpeningKind {
  try {
    if (sessionStorage.getItem(SKY_OPENED_KEY) !== null) return 'short';
  } catch {
    // Storage is blocked.
  }
  return openedHere ? 'short' : 'full';
}

export function rememberOpening(): void {
  openedHere = true;
  try {
    sessionStorage.setItem(SKY_OPENED_KEY, '1');
  } catch {
    // It opens in full again after a reload. Not worth saying.
  }
}

/** For tests: a new visit. */
export function _forgetOpeningForTests(): void {
  openedHere = false;
  sessionStorage.removeItem(SKY_OPENED_KEY);
}
