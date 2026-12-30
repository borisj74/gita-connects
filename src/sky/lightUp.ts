import { mix } from './physics.js';
import type { SkyLit } from './themes.js';

/**
 * How a theme or a word lights up. The rest of the sky dims, the verses come
 * in one after another in reading order, and each line draws itself once both
 * its verses are lit. All times are in milliseconds.
 */
const DIM = 200;
/** The first verse starts when the sky has begun to dim, and the last one this much later. */
const FIRST = 50;
const SPREAD = 200;
/** A few verses follow each other sooner than the spread allows. */
const STEP = 40;
const FADE = 250;
const DRAW = 200;
/** How much of its warm light a verse gets while a row is only pointed at. The lines wait for the choice. */
export const PREVIEW = 0.6;

/** `order`: a choice, verse by verse. `together`: a preview, or back to what was lit. `away`: all as it was. */
export type LightKind = 'order' | 'together' | 'away';

/** Slow at both ends. It never goes past the end, so nothing flashes. */
const gentle = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};

/** How bright everything on the sky is now. */
export interface Brightness {
  alpha: Float32Array;
  glow: Float32Array;
  /** How much of the warm light of a lit verse a star has. */
  warm: Float32Array;
  linkAlpha: Float32Array;
  linkColor: Float32Array;
  /** How strong the warm line between two lit verses is, and how much of it is drawn. */
  linkWarm: Float32Array;
  linkPart: Float32Array;
}

const ALL = ['alpha', 'glow', 'warm', 'linkAlpha', 'linkColor', 'linkWarm', 'linkPart'] as const;

/** One change of what is lit. It starts from how bright each star and line is at that moment. */
export class LightUp {
  /** When each star starts, and each warm line. */
  readonly starts: Float32Array;
  readonly lineStarts: Float32Array;
  readonly ends: number;
  private readonly began: number;
  private readonly kind: LightKind;
  private readonly lit: SkyLit | null;
  /** How much warm light its verses end with. */
  private readonly full: number;
  private readonly from: Brightness;
  /** Where each star and line was first headed. One that is sent elsewhere meanwhile leaves the animation. */
  private readonly starTo: Float32Array;
  private readonly lineTo: Float32Array;
  private t = 0;

  constructor(now: number, kind: LightKind, lit: SkyLit | null, full: number, links: readonly { i: number; j: number }[], sky: Brightness) {
    this.began = now;
    this.kind = kind;
    this.lit = lit;
    this.full = full;
    const n = sky.alpha.length;
    this.starts = new Float32Array(n);
    this.lineStarts = new Float32Array(links.length);
    this.starTo = new Float32Array(n * 2).fill(NaN);
    this.lineTo = new Float32Array(links.length * 2).fill(NaN);
    let ends = kind === 'order' ? DIM : FADE;
    if (lit && kind === 'order') {
      // The stars are in reading order. One that is lit already has nothing to wait for.
      const coming: number[] = [];
      lit.stars.forEach((has, i) => {
        if (has && sky.warm[i] < 0.99) coming.push(i);
      });
      const step = Math.min(STEP, SPREAD / Math.max(1, coming.length - 1));
      coming.forEach((i, k) => (this.starts[i] = FIRST + k * step));
      const litAt = new Float32Array(n);
      for (const i of coming) {
        litAt[i] = this.starts[i] + FADE;
        ends = Math.max(ends, litAt[i]);
      }
      links.forEach(({ i, j }, k) => {
        if (!lit.lines[k]) return;
        this.lineStarts[k] = Math.max(litAt[i], litAt[j]);
        ends = Math.max(ends, this.lineStarts[k] + DRAW);
      });
    }
    this.ends = ends;
    // A line that can't be seen yet draws itself, or fades in with the rest. One that can goes on from there.
    if (lit) {
      links.forEach((_, k) => {
        if (!lit.lines[k] || sky.linkWarm[k] * sky.linkPart[k] > 0.01) return;
        sky.linkWarm[k] = kind === 'order' ? 1 : 0;
        sky.linkPart[k] = kind === 'order' ? 0 : 1;
      });
    }
    this.from = Object.fromEntries(ALL.map((key) => [key, sky[key].slice()])) as unknown as Brightness;
  }

  /** Go to this moment. Returns whether there is more to come. */
  at(now: number): boolean {
    this.t = now - this.began;
    return this.t < this.ends;
  }

  /** How far everything that isn't a lit verse has come. */
  get rest(): number {
    return gentle(this.t / (this.kind === 'order' ? DIM : FADE));
  }

  /** How far a lit verse has come, for its number to come in with it. */
  shareOf(i: number): number {
    return this.kind === 'order' && this.lit?.stars[i] ? gentle((this.t - this.starts[i]) / FADE) : this.rest;
  }

  /** Move a star toward this brightness. Returns false if it is no longer part of the animation. */
  star(i: number, a: number, b: number, sky: Brightness): boolean {
    const { from, lit, full, kind, t } = this;
    const p = kind === 'order' && lit?.stars[i] ? gentle((t - this.starts[i]) / FADE) : this.rest;
    sky.warm[i] = mix(from.warm[i], lit?.stars[i] ? full : 0, p);
    if (!this.stays(this.starTo, i, a, b)) return false;
    sky.alpha[i] = mix(from.alpha[i], a, p);
    sky.glow[i] = mix(from.glow[i], b, p);
    return true;
  }

  /** Move a line toward this brightness, color and warmth. Returns false as `star` does. */
  line(n: number, a: number, c: number, w: number, sky: Brightness): boolean {
    const { from, lit, kind, t, rest } = this;
    if (!this.stays(this.lineTo, n, a, c + w * 2)) return false;
    sky.linkAlpha[n] = mix(from.linkAlpha[n], a, rest);
    sky.linkColor[n] = mix(from.linkColor[n], c, rest);
    const drawn = kind === 'order' && lit?.lines[n] ? gentle((t - this.lineStarts[n]) / DRAW) : rest;
    sky.linkWarm[n] = mix(from.linkWarm[n], w, drawn);
    // On its way out a line that was half drawn fades as it is.
    if (w) sky.linkPart[n] = mix(from.linkPart[n], 1, drawn);
    return true;
  }

  private stays(to: Float32Array, k: number, a: number, b: number): boolean {
    if (Number.isNaN(to[k * 2])) {
      to[k * 2] = a;
      to[k * 2 + 1] = b;
    }
    if (Math.abs(to[k * 2] - a) + Math.abs(to[k * 2 + 1] - b) < 1e-4) return true;
    to[k * 2] = Infinity;
    return false;
  }
}
