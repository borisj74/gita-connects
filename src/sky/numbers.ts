/**
 * Finds a place for the number of every star in a chapter. Taken one by one,
 * early numbers block later ones; here a number that can't fit may push others
 * to another side of their star, until all have a place.
 */

/** A star in screen pixels: how far its marks reach, and how wide its number is. */
export interface Numbered {
  x: number;
  y: number;
  r: number;
  w: number;
}

const SIDES = 16;
/** How far from the star a number may stand, nearest first. From SHORT_LINE on, a short line joins the two. */
const GAPS = [4, 9, 15, 22] as const;
export const SPOTS = SIDES * GAPS.length;
export const SHORT_LINE = SIDES * 2;
/** Right, left, below, above, then between: the order a reader finds easiest. */
const ORDER = [0, 8, 4, 12, 1, 15, 7, 9, 2, 14, 6, 10, 3, 5, 11, 13];
const TURNS = ORDER.map((q) => {
  const a = (q / SIDES) * Math.PI * 2;
  return [Math.cos(a), Math.sin(a)] as const;
});

/** Height of a number's digits. */
export const digits = (size: number) => size * 0.86;

const lean = (d: number) => (Math.abs(d) > 0.3 ? Math.sign(d) / 2 : (d / 0.3) * 0.5);

/** The middle of a number at this spot, measured from its star. */
export function spotAt(spot: number, r: number, w: number, h: number): [number, number] {
  const [dx, dy] = TURNS[spot % SIDES];
  const d = r + GAPS[Math.floor(spot / SIDES)];
  return [dx * d + lean(dx) * w, dy * d + lean(dy) * h];
}

/**
 * A spot for each star, or -1 where none was found. `was` is an earlier answer
 * for the same stars: what still fits is kept, so numbers don't jump about.
 * `open` says whether the sky is free at a place, given the middle and the size.
 */
export function placeNumbers(
  stars: readonly Numbered[],
  size: number,
  was?: ArrayLike<number>,
  open: (x: number, y: number, w: number, h: number) => boolean = () => true,
): Int8Array {
  const n = stars.length;
  const h = digits(size);
  const spots = new Int8Array(n).fill(-1);
  const X = new Float64Array(n);
  const Y = new Float64Array(n);
  const tries = new Uint16Array(n);

  const blocked = (k: number, x: number, y: number) =>
    !open(x, y, stars[k].w, h) ||
    stars.some((s) => Math.abs(s.x - x) < stars[k].w / 2 + s.r * 0.6 && Math.abs(s.y - y) < h / 2 + s.r * 0.6);
  const meets = (k: number, x: number, y: number, j: number) =>
    Math.abs(X[j] - x) < (stars[k].w + stars[j].w) / 2 + 2 && Math.abs(Y[j] - y) < h + 2;
  const put = (k: number, spot: number, x: number, y: number) => {
    spots[k] = spot;
    X[k] = x;
    Y[k] = y;
  };

  const queue: number[] = [];
  for (let k = 0; k < n; k++) {
    const spot = was?.[k] ?? -1;
    if (spot >= 0) {
      const at = spotAt(spot, stars[k].r, stars[k].w, h);
      const [x, y] = [stars[k].x + at[0], stars[k].y + at[1]];
      let ok = !blocked(k, x, y);
      for (let j = 0; ok && j < k; j++) if (spots[j] >= 0 && meets(k, x, y, j)) ok = false;
      if (ok) {
        put(k, spot, x, y);
        continue;
      }
    }
    queue.push(k);
  }

  const sides = new Map<number, [spot: number, x: number, y: number][]>();
  for (let steps = 0; queue.length && steps < n * 12; steps++) {
    const k = queue.shift()!;
    let places = sides.get(k);
    if (!places) {
      places = [];
      for (let spot = 0; spot < SPOTS; spot++) {
        const at = spotAt(spot, stars[k].r, stars[k].w, h);
        const [x, y] = [stars[k].x + at[0], stars[k].y + at[1]];
        if (!blocked(k, x, y)) places.push([spot, x, y]);
      }
      sides.set(k, places);
    }
    let best: [number, number, number] | null = null;
    let least = Infinity;
    for (const p of places) {
      let cost = p[0] * 0.05;
      for (let j = 0; j < n && cost < least; j++) {
        if (j !== k && spots[j] >= 0 && meets(k, p[1], p[2], j)) cost += 10 + tries[j] * 3;
      }
      if (cost < least) {
        least = cost;
        best = p;
      }
    }
    if (!best) continue;
    for (let j = 0; j < n; j++) {
      if (j !== k && spots[j] >= 0 && meets(k, best[1], best[2], j)) {
        spots[j] = -1;
        queue.push(j);
      }
    }
    put(k, ...best);
    tries[k]++;
  }
  return spots;
}
