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
export const starReach = (z: number, touch: boolean) => clamp(18 * z, 6, touch ? 26 : 16);

/** How near the end of a pulled line must come for the line to catch a star. */
export const catchReach = (z: number, touch: boolean) => clamp(34 * z, 10, touch ? 40 : 30);

/** How near a star a press counts as inside its chapter's constellation. */
export const chapterReach = (z: number) => Math.max(70 * z, 14);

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
