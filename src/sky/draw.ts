import type { SkyEngine } from './engine.js';
import { clamp } from './hit.js';
import { along, curveOf, figureEdge, Gaps, lineEdge, partOf, type Curve } from './lines.js';
import { approach, ease, mix } from './physics.js';

/**
 * Everything on the canvas except words (see names.ts). Colors follow an old
 * star atlas: warm lines and gold stars on a dark blue night, in both themes.
 */

const PALE = '255,248,234';
const CIRCLE = '116,164,186';
/** Lines between two verses of the lit theme. One quiet color, because a line's color says its kind. */
const THEME_LINE = '244,214,156';
const THEME_LINE_ALPHA = 0.5;
/** How much a lit star glows, as bright as a line's color makes one glow. */
const LIT_GLOW = 0.6;

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

type Stops = readonly (readonly [at: number, color: string])[];

const STARLIGHT: Stops = [
  [0, 'rgba(255,246,228,.95)'], [0.08, 'rgba(255,240,214,.55)'], [0.28, 'rgba(214,214,236,.16)'], [1, 'rgba(160,180,230,0)'],
];
/** Warmer, for the stars of the lit theme. */
const WARM_LIGHT: Stops = [
  [0, 'rgba(255,240,208,.95)'], [0.08, 'rgba(255,220,160,.6)'], [0.32, 'rgba(255,182,104,.22)'], [1, 'rgba(255,150,80,0)'],
];

/** The soft light around a star. */
function starlight(stops: Stops): HTMLCanvasElement {
  const c = canvas(128, 128);
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([at, color]) => r.addColorStop(at, color));
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return c;
}

/** The pale band of the Milky Way, far behind the stars. */
function milkyWay(): HTMLCanvasElement {
  const n = 420;
  const c = canvas(n, n);
  const g = c.getContext('2d')!;
  const image = g.createImageData(n, n);
  const hash = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const noise = (a: number, b: number) => {
    const i = Math.floor(a);
    const j = Math.floor(b);
    const u = smooth(a - i);
    return mix(
      mix(hash(i, j), hash(i + 1, j), u),
      mix(hash(i, j + 1), hash(i + 1, j + 1), u),
      smooth(b - j),
    );
  };
  const cloud = (a: number, b: number) =>
    noise(a, b) * 0.5 + noise(a * 2.1, b * 2.1) * 0.27 + noise(a * 4.3, b * 4.3) * 0.15 + noise(a * 9, b * 9) * 0.08;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = (i / n - 0.5) * 2;
      const y = (j / n - 0.5) * 2;
      const d = x * 0.62 + y * 0.78 + (cloud(x * 2 + 7, y * 2 + 3) - 0.5) * 0.75 + x * x * 0.18;
      const band = Math.exp(-(d * d) / 0.075);
      const rift = Math.exp(-((d + 0.05) ** 2) / 0.006) * cloud(x * 5, y * 5 + 9);
      const warm = cloud(x * 3, y * 3 + 40);
      const o = (j * n + i) * 4;
      image.data[o] = mix(92, 168, warm);
      image.data[o + 1] = mix(112, 156, warm);
      image.data[o + 2] = 158;
      image.data[o + 3] = clamp(band * (cloud(x * 4 + 20, y * 4) * 1.25 - 0.18) - rift * 0.42, 0, 1) * 58;
    }
  }
  g.putImageData(image, 0, 0);
  return c;
}

/** A few small stars far behind the verses: one in each part of the window, by share of its size. */
const FAR_STARS = Array.from({ length: 12 }, (_, i) => {
  const h = (k: number) => {
    const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  return { x: ((i % 4) + 0.15 + h(1) * 0.7) / 4, y: (Math.floor(i / 4) + 0.15 + h(2) * 0.7) / 3, r: 0.7 + h(3) * 0.4 };
});

/** Lines fainter than this may pass behind a word. */
const FAINT = 0.2;

/** Which lines to draw: all of them, or only some, by the two stars they join. */
export type Pick = (i: number, j: number) => boolean;

/** How far a flickering star's light reaches, in pixels. */
export const FLICKER = 9;

const wrap = (v: number, size: number) => ((v % size) + size) % size;

export class Painter {
  /** What is being drawn on now: the canvas itself or a kept layer. */
  g: CanvasRenderingContext2D;
  /** Where the words are that lines stop for. */
  gaps = new Gaps([], 0, 0);
  private readonly light = starlight(STARLIGHT);
  private readonly warm = starlight(WARM_LIGHT);
  /** How bright each of the reader's lines was last drawn, and when other verses began to light up. */
  private readonly ownNow = new Map<string, number>();
  private ownFrom: ReadonlyMap<string, number> = new Map();
  private readonly haze = milkyWay();

  private readonly sky: SkyEngine;

  constructor(sky: SkyEngine, g: CanvasRenderingContext2D) {
    this.sky = sky;
    this.g = g;
  }

  /* ---------- behind everything ---------- */

  night(): void {
    const { g } = this;
    const { W, H, cam } = this.sky;
    const { view, box } = cam;
    const s = g.createLinearGradient(0, 0, W * 0.25, H);
    s.addColorStop(0, '#111b30');
    s.addColorStop(0.55, '#0f1829');
    s.addColorStop(1, '#0a111d');
    g.fillStyle = s;
    // Past the window's edges too, for a sky that is still growing.
    g.fillRect(-W, -H, W * 3, H * 3);
    // Far away, so it slides and grows only a little as the sky moves.
    const w = Math.max(W, H) * (1.3 + 0.12 * Math.log(1 + view.z * 2));
    const px = clamp((view.x - box.x) / box.w, -0.5, 0.5) * (w - W) * 0.9;
    const py = clamp((view.y - box.y) / box.h, -0.5, 0.5) * Math.min(w - H, W * 0.3) * 0.9;
    g.drawImage(this.haze, (W - w) / 2 - px, (H - w) / 2 - py, w, w);
    g.fillStyle = 'rgba(198,212,232,.5)';
    this.farStars().forEach(([x, y, r]) => {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    });
    const { opening } = this.sky;
    if (opening && opening.ground < 1) {
      g.globalAlpha = 1 - opening.ground;
      g.fillStyle = '#0f1829';
      g.fillRect(-W, -H, W * 3, H * 3);
      g.globalAlpha = 1;
    }
    this.circles();
  }

  /** Where the far stars are now. They slide a little as the sky moves, and one that leaves comes back opposite. */
  farStars(): [x: number, y: number, r: number][] {
    const { W, H, cam } = this.sky;
    const { x, y, z } = cam.view;
    return FAR_STARS.map((s) => [
      wrap(s.x * (W + 20) - x * z * 0.12, W + 20) - 10,
      wrap(s.y * (H + 20) - y * z * 0.12, H + 20) - 10,
      s.r,
    ]);
  }

  /** A far star, brighter for a moment. `t` runs from 0 to 1. */
  flicker(x: number, y: number, r: number, t: number): void {
    const { g } = this;
    const a = Math.sin(Math.PI * t) ** 2 * (0.75 + 0.25 * Math.cos(t * Math.PI * 6));
    this.glow(x, y, FLICKER, a * 0.7);
    g.fillStyle = `rgba(${PALE},${a * 0.8})`;
    g.beginPath();
    g.arc(x, y, r * (1 + a * 0.4), 0, 7);
    g.fill();
  }

  /** The circles of a star map. They move with the sky and stop nothing: chapters lie across them. */
  private circles(): void {
    const { g } = this;
    const { cam, focus, opening } = this.sky;
    const { z } = cam.view;
    const X = cam.sx(0);
    const Y = cam.sy(0);
    const dim = clamp(1.15 - z * 0.45, 0.45, 1) * (focus ? 0.4 : 1);
    const circle = (r: number, a: number, w: number, dash: number[] = []) => {
      const shown = opening?.circle(r) ?? 1;
      if (!shown) return;
      g.strokeStyle = `rgba(${CIRCLE},${a * dim * shown})`;
      g.lineWidth = w;
      g.setLineDash(dash);
      g.beginPath();
      g.arc(X, Y, r * z, 0, 7);
      g.stroke();
    };
    circle(400, 0.26, 1);
    circle(760, 0.26, 1);
    circle(1130, 0.5, 1.5);
    circle(1500, 0.26, 1);
    circle(1548, 0.26, 1);
    // Fine marks belong to the wide view. Close in they are gone; dashing such long lines would be slow.
    const fine = clamp((1.05 - z) / 0.35, 0, 1);
    if (fine) {
      circle(1315, 0.3 * fine, 1.1, [6, 6]);
      const spokes = (n: number, from: (h: number) => number, to: (h: number) => number) => {
        g.beginPath();
        for (let h = 0; h < n; h++) {
          const c = Math.cos((h * 2 * Math.PI) / n) * z;
          const d = Math.sin((h * 2 * Math.PI) / n) * z;
          g.moveTo(X + c * from(h), Y + d * from(h));
          g.lineTo(X + c * to(h), Y + d * to(h));
        }
        g.stroke();
      };
      g.strokeStyle = `rgba(${CIRCLE},${0.2 * dim * fine * (opening?.circle(1200) ?? 1)})`;
      g.lineWidth = 1;
      g.setLineDash([3, 5]);
      spokes(12, () => 400, () => 1500);
      g.setLineDash([]);
      spokes(144, () => 1500, (h) => (h % 12 ? (h % 6 ? 1518 : 1530) : 1548));
    }
    g.setLineDash([]);
  }

  /* ---------- lines ---------- */

  /**
   * The app's own lines. Those that look the same are drawn in one stroke, which keeps this fast.
   * They stop for words, all but the faintest, which are no trouble behind one.
   */
  appLines(pick?: Pick): void {
    const { g } = this;
    const { cam, model, W, H, linkAlpha, linkColor, linkWarm, linkPart, x, y, opening } = this.sky;
    const { z } = cam.view;
    const width = clamp(0.6 + z * 0.38, 0.7, 1.35);
    const hot = this.sky.hotLink;
    const alike = new Map<string, { style: string; width: number; curves: Curve[]; heads: Curve[] }>();
    for (let n = 0; n < model.links.length; n++) {
      const part = linkPart[n];
      const warm = linkWarm[n] * THEME_LINE_ALPHA;
      // The warm line takes the place of the one under it.
      const a = linkAlpha[n] * (1 - linkWarm[n] * part);
      const isWarm = warm * part >= 0.012;
      if (a < 0.012 && !isWarm) continue;
      const k = model.links[n];
      if (pick && !pick(k.i, k.j)) continue;
      const come = opening ? opening.line(k.i, k.j) : 1;
      if (!come) continue;
      const x1 = cam.sx(x[k.i]);
      const x2 = cam.sx(x[k.j]);
      const y1 = cam.sy(y[k.i]);
      const y2 = cam.sy(y[k.j]);
      if (Math.max(x1, x2) < -80 || Math.min(x1, x2) > W + 80 || Math.max(y1, y2) < -80 || Math.min(y1, y2) > H + 80) {
        continue;
      }
      const colored = linkColor[n] > 0.5;
      const type = this.sky.typeOf(k.type);
      const w = width * (colored ? 1.25 : k.figure ? 1.2 : 1) * (n === hot ? 1.7 : 1);
      const edge = k.figure ? figureEdge(z) : lineEdge(z);
      const like = (rgb: string, strength: number) => {
        const alpha = strength < 0.06 ? Math.round(strength * 200) / 200 : Math.round(strength * 50) / 50;
        const key = `${rgb}|${alpha}|${w}`;
        let same = alike.get(key);
        if (!same) {
          same = { style: `rgba(${rgb},${alpha})`, width: w, curves: [], heads: [] };
          alike.set(key, same);
        }
        return same;
      };
      if (a >= 0.012) {
        const same = like(colored ? type.rgb : k.figure ? '236,200,168' : '206,196,180', a);
        const whole = curveOf(this.sky, k.i, k.j, k.lane, edge);
        const q = come >= 1 ? whole : k.i < k.j ? partOf(whole, 0, come) : partOf(whole, 1 - come, 1);
        if (k.figure || a > FAINT) same.curves.push(...this.gaps.pieces(q));
        else same.curves.push(q);
        if (colored && type.directional && Math.hypot(q[0] - q[4], q[1] - q[5]) > 34) same.heads.push(q);
      }
      if (isWarm) {
        // It draws itself from the earlier verse to the later one, whichever way round the line is kept.
        const q = curveOf(this.sky, k.i, k.j, k.lane, edge);
        const drawn = part >= 1 ? q : k.i < k.j ? partOf(q, 0, part) : partOf(q, 1 - part, 1);
        like(THEME_LINE, warm).curves.push(...this.gaps.pieces(drawn));
      }
    }
    g.lineCap = 'round';
    alike.forEach(({ style, width: w, curves, heads }) => {
      g.strokeStyle = style;
      g.lineWidth = w;
      g.beginPath();
      for (const q of curves) {
        g.moveTo(q[0], q[1]);
        g.quadraticCurveTo(q[2], q[3], q[6], q[7]);
      }
      g.stroke();
      g.fillStyle = style;
      for (const q of heads) this.arrow(q, [0.55, 0.45, 0.65, 0.35, 0.75], 3 + width * 1.5);
    });
  }

  /** Keep how bright the reader's lines are now, to go on from when other verses light up. */
  hold(): void {
    this.ownFrom = new Map(this.ownNow);
  }

  /** The reader's own lines: a pale core inside the color, and a small star at the middle. */
  ownLines(frames: number, pick?: Pick): boolean {
    const { g } = this;
    const { cam, own, born, calm, focus, selected, kind, lit, pointed, pulling, lighting, opening } = this.sky;
    const { z } = cam.view;
    const hot = this.sky.hotOwn;
    let busy = false;
    g.lineCap = 'round';
    for (const k of own) {
      if (pick && !pick(k.i, k.j)) continue;
      const id = k.line.id;
      let a = 1;
      if (lit) a = (lit.stars[k.i] && lit.stars[k.j]) || k.i === pointed || k.j === pointed ? 1 : 0.35;
      else if (kind !== null && kind !== 'own' && k.type.id !== kind) a = 0.12;
      else if (selected !== null && k.i !== selected && k.j !== selected) a = 0.35;
      else if (pulling) a = 0.4;
      if (focus && !(focus.at.has(k.i) && focus.at.has(k.j))) a = 0;
      if (hot === id) a = 1;
      if (lighting) a = mix(this.ownFrom.get(id) ?? a, a, lighting.rest);
      else if (lit && !calm) {
        const was = this.ownNow.get(id) ?? a;
        if (Math.abs(a - was) > 0.01) {
          a = mix(was, a, approach(0.2, frames));
          busy = true;
        }
      }
      this.ownNow.set(id, a);
      let part = 1;
      const since = born.get(id);
      if (since !== undefined) {
        const next = since + (calm ? 1 : frames / 34);
        if (next >= 1) {
          born.delete(id);
          this.sky.flare[k.j] = 1;
        } else {
          born.set(id, next);
          part = ease(next);
        }
        busy = true;
      }
      if (opening) part *= opening.line(k.i, k.j);
      if (a < 0.02 || !part) continue;
      const w = clamp(1 + z * 0.6, 1.15, 1.9) * (hot === id ? 1.35 : 1);
      const q = curveOf(this.sky, k.i, k.j, k.lane, lineEdge(z), part);
      const { rgb } = k.type;
      g.beginPath();
      for (const p of this.gaps.pieces(q)) {
        g.moveTo(p[0], p[1]);
        g.quadraticCurveTo(p[2], p[3], p[6], p[7]);
      }
      g.globalCompositeOperation = 'lighter';
      for (const [width, alpha] of [[5, 0.05], [3.2, 0.09], [2.1, 0.13]]) {
        g.strokeStyle = `rgba(${rgb},${alpha * a})`;
        g.lineWidth = w * width;
        g.stroke();
      }
      g.globalCompositeOperation = 'source-over';
      g.strokeStyle = `rgba(${rgb},${a})`;
      g.lineWidth = w * 1.35;
      g.stroke();
      g.strokeStyle = `rgba(${PALE},${0.92 * a})`;
      g.lineWidth = w * 0.42;
      g.stroke();
      if (part < 1) {
        if (!opening) this.glow(q[6], q[7], 26, 1);
      } else if (Math.hypot(q[0] - q[4], q[1] - q[5]) > 26) {
        const middle = this.gaps.clearOf(q, [0.5], w * 2.6);
        g.fillStyle = `rgba(${PALE},${a})`;
        if (middle !== null) this.spark(...along(q, middle), w * 2.6, 0.24, 0);
        if (k.type.directional) {
          g.fillStyle = `rgba(${rgb},${a})`;
          this.arrow(q, [0.66, 0.74, 0.34, 0.26], 3.5 + w);
        }
      }
    }
    return busy;
  }

  /**
   * A line from a star to (X, Y). In the hand, with `now`, light runs along it and it
   * swings a little as it is pulled. Without, it is still.
   */
  pulledLine(from: number, X: number, Y: number, rgb: string, now: number | null, fade = 1, swing: readonly [number, number] = [0, 0]): void {
    const { g } = this;
    const { cam, x, y } = this.sky;
    const alive = now !== null && !this.sky.calm;
    const x1 = cam.sx(x[from]);
    const y1 = cam.sy(y[from]);
    const dx = X - x1;
    const dy = Y - y1;
    const d = Math.hypot(dx, dy) || 1;
    const sag = !alive
      ? 0
      : Math.sin(now / 420) * Math.min(7, d * 0.03) +
        clamp(((swing[0] * dy - swing[1] * dx) / d) * cam.view.z * -1.1, -46, 46);
    const mx = (x1 + X) / 2 - (dy / d) * sag;
    const my = (y1 + Y) / 2 + (dx / d) * sag;
    g.beginPath();
    g.moveTo(x1, y1);
    g.quadraticCurveTo(mx, my, X, Y);
    g.globalCompositeOperation = 'lighter';
    for (const [w, a] of [[10, 0.035], [7, 0.055], [4.5, 0.09], [2.6, 0.2]]) {
      g.strokeStyle = `rgba(${rgb},${a * fade})`;
      g.lineWidth = w;
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = `rgba(${PALE},${fade})`;
    g.lineWidth = 1.1;
    g.stroke();
    if (alive) {
      for (let q = 0; q < 4; q++) {
        const [lx, ly] = along([x1, y1, mx, my, X, Y, X, Y], (now / 1100 + q / 4) % 1);
        this.glow(lx, ly, 8, 0.6 * fade);
      }
    }
    this.glow(X, Y, 30, fade);
    this.glow(x1, y1, 38, fade);
  }

  /* ---------- stars ---------- */

  stars(pick?: (i: number) => boolean): void {
    const { g } = this;
    const { cam, model, x, y, W, H, glow, flare, warm } = this.sky;
    const zk = clamp(cam.view.z ** 0.42, 0.55, 1.7);
    for (let i = 0; i < model.count; i++) {
      if (pick && !pick(i)) continue;
      const X = cam.sx(x[i]);
      const Y = cam.sy(y[i]);
      if (X < -60 || Y < -60 || X > W + 60 || Y > H + 60) continue;
      // One look fades over the other, so a star that lights up doesn't grow.
      const w = warm[i] > 0.995 ? 1 : warm[i];
      let r = 0;
      if (w < 1) r = this.star(i, X, Y, zk, glow[i], this.light, 1 - w, 1);
      if (w > 0.005) r = this.star(i, X, Y, zk, Math.max(LIT_GLOW, glow[i]), this.warm, w, w);
      const ring = this.sky.ringOn(i);
      if (ring) {
        g.strokeStyle = `rgba(255,246,228,${ring})`;
        g.lineWidth = 1.3;
        g.beginPath();
        g.arc(X, Y, r + 7 + flare[i] * 14, 0, 7);
        g.stroke();
      }
    }
  }

  /** One star with its light, at these shares of their full strength. Returns its size. */
  private star(i: number, X: number, Y: number, zk: number, glow: number, light: HTMLCanvasElement, shine: number, share: number): number {
    const { g } = this;
    const { model, alpha, flare, focus, opening } = this.sky;
    const m = model.weight[i];
    const p = model.phase[i];
    // However far out, the faintest star stays big enough to see.
    const r = Math.max(1.1, (0.95 + m * 2.7) * zk) * (1 + glow * 0.22);
    const a = alpha[i] * (opening?.star(i) ?? 1);
    if (!a) return r;
    if (a > 0.12) {
      this.glow(X, Y, r * (3.4 + m * 5) + glow * 15 * zk + flare[i] * 46, (0.2 + m * 0.55 + glow * 0.5 + flare[i]) * a * shine, light);
    }
    // Sized like a star map: gold dots, then four points, then eight for the verses with the most links.
    const o = clamp(a, 0, 1) * share;
    const bright = glow > 0.8 && !focus;
    if (m > 0.62) {
      g.fillStyle = `rgba(${PALE},${o})`;
      this.spark(X, Y, r * (1.9 + m * 0.9 + flare[i] * 2), 0.34, 0);
      this.spark(X, Y, r * (1.5 + m * 0.5), 0.42, Math.PI / 4);
    } else if (m > 0.38 || bright) {
      g.fillStyle = `rgba(${PALE},${o})`;
      this.spark(X, Y, r * (2 + m + flare[i] * 2), 0.32, 0);
    } else {
      g.fillStyle = `rgba(${Math.round(mix(238, 250, p))},${Math.round(mix(206, 226, p))},${Math.round(mix(140, 184, p))},${o})`;
      g.beginPath();
      g.arc(X, Y, r, 0, 7);
      g.fill();
    }
    return r;
  }

  /* ---------- marks ---------- */

  /** A soft ring around the star to press. `swell` runs from 0 to 1 and back. */
  pressHere(X: number, Y: number, swell: number): void {
    const { g } = this;
    const r = 15 + swell * 4;
    g.lineWidth = 5;
    g.strokeStyle = `rgba(${PALE},${0.16 - swell * 0.08})`;
    g.beginPath();
    g.arc(X, Y, r, 0, 7);
    g.stroke();
    g.lineWidth = 1.6;
    g.strokeStyle = `rgba(${PALE},${0.95 - swell * 0.4})`;
    g.stroke();
  }

  private glow(x: number, y: number, r: number, a: number, light = this.light): void {
    const { g } = this;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = clamp(a, 0, 1);
    g.drawImage(light, x - r, y - r, r * 2, r * 2);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  private spark(x: number, y: number, r: number, pinch: number, turn: number): void {
    const { g } = this;
    g.beginPath();
    for (let q = 0; q < 8; q++) {
      const w = (q * Math.PI) / 4 + turn;
      const l = q % 2 ? r * pinch : r;
      if (q) g.lineTo(x + Math.cos(w) * l, y + Math.sin(w) * l);
      else g.moveTo(x + Math.cos(w) * l, y + Math.sin(w) * l);
    }
    g.closePath();
    g.fill();
  }

  /** An arrowhead at the first of these places where no word is in the way. */
  private arrow(q: Curve, places: readonly number[], s: number): void {
    const { g } = this;
    const t = this.gaps.clearOf(q, places, s);
    if (t === null) return;
    const [ax, ay] = along(q, t - 0.02);
    const [bx, by] = along(q, t);
    const w = Math.atan2(by - ay, bx - ax);
    g.beginPath();
    g.moveTo(bx + Math.cos(w) * s, by + Math.sin(w) * s);
    g.lineTo(bx + Math.cos(w + 2.5) * s, by + Math.sin(w + 2.5) * s);
    g.lineTo(bx + Math.cos(w - 2.5) * s, by + Math.sin(w - 2.5) * s);
    g.closePath();
    g.fill();
  }
}
