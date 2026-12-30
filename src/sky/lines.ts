import type { SkyEngine } from './engine.js';

/** A drawn curve: start, bend, end, and the tip when only part of it is drawn. */
export type Curve = [number, number, number, number, number, number, number, number];

/** A word on the sky that lines keep clear of: its middle, and half its width and height. */
export type Box = readonly [x: number, y: number, w: number, h: number];

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** From one star's edge to the other's, the first `part` of the way. */
export function curveOf(sky: SkyEngine, i: number, j: number, lane: number, edge: number, part = 1): Curve {
  const { cam, x, y } = sky;
  const [bx, by] = sky.bendOf(i, j, lane);
  let gap = edge;
  let x1 = cam.sx(x[i]);
  let y1 = cam.sy(y[i]);
  let x2 = cam.sx(x[j]);
  let y2 = cam.sy(y[j]);
  const cx = cam.sx(bx);
  const cy = cam.sy(by);
  const d = Math.hypot(x2 - x1, y2 - y1);
  if (d < gap * 2.4) gap = d * 0.2;
  const da = Math.hypot(cx - x1, cy - y1) || 1;
  const db = Math.hypot(cx - x2, cy - y2) || 1;
  x1 += ((cx - x1) / da) * gap;
  y1 += ((cy - y1) / da) * gap;
  x2 += ((cx - x2) / db) * gap;
  y2 += ((cy - y2) / db) * gap;
  if (part >= 1) return [x1, y1, cx, cy, x2, y2, x2, y2];
  const mx = mix(x1, cx, part);
  const my = mix(y1, cy, part);
  return [x1, y1, mx, my, x2, y2, mix(mx, mix(cx, x2, part), part), mix(my, mix(cy, y2, part), part)];
}

/** How far a line in a chapter's figure, and any other line, stays from the middle of its stars. */
export const figureEdge = (z: number) => 1 + 6.5 * z;
export const lineEdge = (z: number) => 3 + 5 * z;

/** The point `t` of the way along what is drawn of a curve. */
export function along(q: Curve, t: number): [number, number] {
  const u = 1 - t;
  return [
    u * u * q[0] + 2 * u * t * q[2] + t * t * q[6],
    u * u * q[1] + 2 * u * t * q[3] + t * t * q[7],
  ];
}

/** Where a curve is inside a box, as a start and an end from 0 to 1. Mostly nowhere. */
function inside(q: Curve, [x, y, w, h]: Box): [number, number][] {
  if (Math.min(q[0], q[2], q[6]) >= x + w || Math.max(q[0], q[2], q[6]) <= x - w) return [];
  if (Math.min(q[1], q[3], q[7]) >= y + h || Math.max(q[1], q[3], q[7]) <= y - h) return [];
  const ts = [0, 1];
  const meet = (p0: number, c: number, p1: number, at: number) => {
    const a = p0 - 2 * c + p1;
    const b = 2 * (c - p0);
    const d = p0 - at;
    if (Math.abs(a) < 1e-6) {
      if (b) ts.push(-d / b);
      return;
    }
    const root = Math.sqrt(b * b - 4 * a * d);
    ts.push((-b - root) / (2 * a), (-b + root) / (2 * a));
  };
  meet(q[0], q[2], q[6], x - w);
  meet(q[0], q[2], q[6], x + w);
  meet(q[1], q[3], q[7], y - h);
  meet(q[1], q[3], q[7], y + h);
  const cuts = ts.filter((t) => t >= 0 && t <= 1).sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let k = 1; k < cuts.length; k++) {
    if (cuts[k] - cuts[k - 1] < 1e-9) continue;
    const [px, py] = along(q, (cuts[k - 1] + cuts[k]) / 2);
    if (Math.abs(px - x) < w && Math.abs(py - y) < h) out.push([cuts[k - 1], cuts[k]]);
  }
  return out;
}

export const crosses = (q: Curve, box: Box): boolean => inside(q, box).length > 0;

/** The part of a curve from `a` to `b`. */
export function partOf(q: Curve, a: number, b: number): Curve {
  const [x1, y1] = along(q, a);
  const [x2, y2] = along(q, b);
  const bend = (p0: number, c: number, p1: number) => (1 - a) * (1 - b) * p0 + (a + b - 2 * a * b) * c + a * b * p1;
  return [x1, y1, bend(q[0], q[2], q[6]), bend(q[1], q[3], q[7]), x2, y2, x2, y2];
}

const CELL = 64;
/** How far apart a line is checked for words nearby. */
const STEP = 32;
/** A piece of line shorter than this would be only a speck beside a word. */
const LEAST = 8;
const cellOf = (x: number, y: number) => Math.floor(x / CELL) * 1024 + Math.floor(y / CELL);

/** The words on the sky, sorted by place, so that each line quickly finds the few it meets. */
export class Gaps {
  private readonly cells = new Map<number, Box[]>();
  private readonly W: number;
  private readonly H: number;

  constructor(boxes: readonly Box[], W: number, H: number) {
    this.W = W;
    this.H = H;
    const reach = STEP / 2;
    for (const box of boxes) {
      const [x, y, w, h] = box;
      for (let i = Math.floor((x - w - reach) / CELL); i <= Math.floor((x + w + reach) / CELL); i++) {
        for (let j = Math.floor((y - h - reach) / CELL); j <= Math.floor((y + h + reach) / CELL); j++) {
          const cell = this.cells.get(i * 1024 + j);
          if (cell) cell.push(box);
          else this.cells.set(i * 1024 + j, [box]);
        }
      }
    }
  }

  /** What is left of a line when it stops before each word and goes on after it. */
  pieces(q: Curve): Curve[] {
    if (!this.cells.size) return [q];
    const speed = 2 * Math.max(Math.hypot(q[2] - q[0], q[3] - q[1]), Math.hypot(q[6] - q[2], q[7] - q[3]));
    const n = Math.max(1, Math.ceil(speed / STEP));
    const near: Box[] = [];
    let last = NaN;
    for (let k = 0; k <= n; k++) {
      const [x, y] = along(q, k / n);
      if (x < -CELL || y < -CELL || x > this.W + CELL || y > this.H + CELL) continue;
      const cell = cellOf(x, y);
      if (cell === last) continue;
      last = cell;
      for (const box of this.cells.get(cell) ?? []) if (!near.includes(box)) near.push(box);
    }
    const holes = near.flatMap((box) => inside(q, box)).sort((a, b) => a[0] - b[0]);
    if (!holes.length) return [q];
    const out: Curve[] = [];
    let from = 0;
    for (const [a, b] of [...holes, [1, 1]]) {
      if (a > from) {
        const piece = partOf(q, from, a);
        if (Math.hypot(piece[4] - piece[0], piece[5] - piece[1]) >= LEAST) out.push(piece);
      }
      from = Math.max(from, b);
    }
    return out;
  }

  /** The first of these places along a line where a mark this big touches no word. */
  clearOf(q: Curve, places: readonly number[], r: number): number | null {
    return places.find((t) => {
      const [x, y] = along(q, t);
      return !this.cells.get(cellOf(x, y))?.some((b) => Math.abs(b[0] - x) < b[2] + r && Math.abs(b[1] - y) < b[3] + r);
    }) ?? null;
  }
}
