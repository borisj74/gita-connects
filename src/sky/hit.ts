/** Finding what lies under a finger or a pointer. Distances are in screen pixels. */

export interface View {
  x: number;
  y: number;
  z: number;
  cx: number;
  cy: number;
}

export const screenX = (v: View, x: number) => (x - v.x) * v.z + v.cx;
export const screenY = (v: View, y: number) => (y - v.y) * v.z + v.cy;
export const worldX = (v: View, px: number) => (px - v.cx) / v.z + v.x;
export const worldY = (v: View, py: number) => (py - v.cy) / v.z + v.y;

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * The star nearest a point, no further than `reach` from its edge, or null.
 * Bigger stars are a little easier to hit.
 */
export function nearestStar(
  stars: { x: ArrayLike<number>; y: ArrayLike<number>; weight: ArrayLike<number> },
  view: View,
  px: number,
  py: number,
  reach: number,
  allowed?: (i: number) => boolean,
): number | null {
  const ax = worldX(view, px);
  const ay = worldY(view, py);
  const zz = view.z * view.z;
  let best: number | null = null;
  let least = reach * reach;
  for (let i = 0; i < stars.weight.length; i++) {
    if (allowed && !allowed(i)) continue;
    const size = stars.weight[i] * 6 * Math.min(1, view.z);
    const d = ((stars.x[i] - ax) ** 2 + (stars.y[i] - ay) ** 2) * zz - size * size;
    if (d < least) {
      least = d;
      best = i;
    }
  }
  return best;
}

/** How near a press must be to count as on a star: closer when stars are packed. */
export const starReach = (z: number, touch: boolean) => clamp(18 * z, touch ? 11 : 6, touch ? 26 : 16);

/** How near the end of a pulled line must come for the line to catch a star. */
export const catchReach = (z: number, touch: boolean) => clamp(34 * z, 10, touch ? 40 : 30);

/** How near a star a press counts as inside its chapter's constellation. */
export const chapterReach = (z: number) => Math.max(70 * z, 14);

type Point = readonly [x: number, y: number];

const turn = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** The outline around these points, as a rubber band would lie around them. */
export function outlineOf(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return sorted.length < 3 ? sorted : [...half(sorted), ...half(sorted.reverse())];
}

/** Whether a point lies within an outline from `outlineOf`. */
export const within = (outline: readonly Point[], x: number, y: number): boolean =>
  outline.length > 2 && outline.every((p, k) => turn(p, outline[(k + 1) % outline.length], [x, y]) >= 0);

/** Distance from a point to a curve (start, control, end), or Infinity when clearly away. */
export function distanceToCurve(
  px: number,
  py: number,
  q: readonly [number, number, number, number, number, number],
): number {
  const [x1, y1, cx, cy, x2, y2] = q;
  const m = 10;
  if (
    px < Math.min(x1, x2, cx) - m || px > Math.max(x1, x2, cx) + m ||
    py < Math.min(y1, y2, cy) - m || py > Math.max(y1, y2, cy) + m
  ) {
    return Infinity;
  }
  let least = Infinity;
  let ax = x1;
  let ay = y1;
  for (let k = 1; k <= 20; k++) {
    const t = k / 20;
    const u = 1 - t;
    const bx = u * u * x1 + 2 * u * t * cx + t * t * x2;
    const by = u * u * y1 + 2 * u * t * cy + t * t * y2;
    const vx = bx - ax;
    const vy = by - ay;
    const s = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1);
    least = Math.min(least, Math.hypot(px - ax - vx * s, py - ay - vy * s));
    ax = bx;
    ay = by;
  }
  return least;
}

type Rect = readonly [x: number, y: number, w: number, h: number];

/** The room a name gives to hold it, however small its letters. */
const HOLD = 44;

/** The name under a press: the nearest one, where the room around two of them overlaps. */
export function tagAt<T extends { x: number; y: number; w: number; h: number }>(
  tags: readonly T[],
  px: number,
  py: number,
): T | null {
  let best: T | null = null;
  let nearest = Infinity;
  for (const t of tags) {
    const dx = Math.max(t.x - px, px - t.x - t.w, 0);
    const dy = Math.max(t.y - py, py - t.y - t.h, 0);
    if (dx > Math.max(8, (HOLD - t.w) / 2) || dy > Math.max(8, (HOLD - t.h) / 2)) continue;
    const d = Math.hypot(dx, dy);
    if (d < nearest) {
      nearest = d;
      best = t;
    }
  }
  return best;
}

/** Where a label of this size goes for something at (x, y): above it, or wherever is clear of the card. */
export function tipPlace(x: number, y: number, w: number, h: number, W: number, card: Rect | null): [number, number] {
  const left = clamp(x - w / 2, 8, Math.max(8, W - w - 8));
  const above: [number, number] = [left, y - h < 8 ? y + 44 : y - h];
  if (!card) return above;
  const [cx, cy, cw, ch] = card;
  const hits = ([a, b]: [number, number]) => a < cx + cw + 8 && a + w > cx - 8 && b < cy + ch + 8 && b + h > cy - 8;
  const places: [number, number][] = [above, [cx - w - 8, above[1]], [cx + cw + 8, above[1]], [left, cy - h - 8]];
  return places.find((p) => p[0] >= 8 && p[0] + w <= W - 8 && p[1] >= 8 && !hits(p)) ?? [left, Math.max(8, cy - h - 8)];
}
