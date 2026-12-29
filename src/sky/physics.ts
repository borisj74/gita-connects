/**
 * Movement. Springs are critically damped: a star or a constellation follows
 * the hand with some weight and stops without a wobble.
 */

/** [pull, damping] per 1/60 second. A star in the hand follows more closely. */
export const LOOSE = [0.121, 0.55] as const;
export const HELD = [0.22, 0.47] as const;

/** Below this much distance and speed a spring is at rest. */
const REST = 0.04;

export interface Moving {
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  /** Where each point wants to be. */
  tx: Float64Array;
  ty: Float64Array;
}

/**
 * Move every point toward its target. Returns whether any is still moving.
 * `frames` is the time since the last call in sixtieths of a second.
 */
export function springAll(m: Moving, frames: number, held: number | null, instant: boolean): boolean {
  const { x, y, vx, vy, tx, ty } = m;
  let moving = false;
  for (let i = 0; i < x.length; i++) {
    const dx = tx[i] - x[i];
    const dy = ty[i] - y[i];
    if (instant || Math.abs(dx) + Math.abs(dy) + Math.abs(vx[i]) + Math.abs(vy[i]) < REST) {
      x[i] = tx[i];
      y[i] = ty[i];
      vx[i] = vy[i] = 0;
      continue;
    }
    moving = true;
    const [k, c] = i === held ? HELD : LOOSE;
    for (let left = frames; left > 0; left -= 1) {
      const h = Math.min(1, left);
      const damp = c ** h;
      vx[i] = (vx[i] + (tx[i] - x[i]) * k * h) * damp;
      vy[i] = (vy[i] + (ty[i] - y[i]) * k * h) * damp;
      x[i] += vx[i] * h;
      y[i] += vy[i] * h;
    }
  }
  return moving;
}

export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** How much of the way to go this frame, for something that covers `rate` of it each 1/60 second. */
export const approach = (rate: number, frames: number) => 1 - (1 - rate) ** frames;

/** How long a line in an opened constellation wants to be. */
const LINE = 190;

/**
 * Bring a constellation's verses together for the open view: linked verses a
 * line's length apart, the rest clear of each other. Verses the reader placed
 * by hand (`fixed`) stay. Returns places around (0, 0). Same input, same result.
 */
export function gather(
  ids: readonly string[],
  homes: readonly (readonly [number, number])[],
  lines: readonly (readonly [number, number])[],
  fixed: Readonly<Record<string, readonly [number, number]>> = {},
): [number, number][] {
  const n = ids.length;
  const mx = homes.reduce((s, h) => s + h[0], 0) / n;
  const my = homes.reduce((s, h) => s + h[1], 0) / n;
  const span = Math.max(1, ...homes.map((h) => Math.hypot(h[0] - mx, h[1] - my)));
  const scale = (Math.sqrt(n) * 110) / span;
  const p = ids.map((id, k): [number, number] => {
    const f = fixed[id];
    if (f) return [f[0], f[1]];
    return [(homes[k][0] - mx) * scale + Math.cos(k * 2.4) * 8, (homes[k][1] - my) * scale + Math.sin(k * 2.4) * 8];
  });
  const steps = n > 120 ? 120 : 320;
  for (let t = 0; t < steps; t++) {
    const f = ids.map((): [number, number] => [0, 0]);
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        const dx = p[a][0] - p[b][0];
        const dy = (p[a][1] - p[b][1]) * 1.25;
        const d = Math.hypot(dx, dy) || 1;
        const m = 26000 / (d * d);
        f[a][0] += (dx / d) * m;
        f[a][1] += (dy / d) * m;
        f[b][0] -= (dx / d) * m;
        f[b][1] -= (dy / d) * m;
      }
    }
    for (const [a, b] of lines) {
      const dx = p[b][0] - p[a][0];
      const dy = p[b][1] - p[a][1];
      const d = Math.hypot(dx, dy) || 1;
      const m = (d - LINE) * 0.06;
      f[a][0] += (dx / d) * m;
      f[a][1] += (dy / d) * m;
      f[b][0] -= (dx / d) * m;
      f[b][1] -= (dy / d) * m;
    }
    ids.forEach((id, k) => {
      if (fixed[id]) return;
      const l = Math.hypot(f[k][0], f[k][1]);
      const s = l > 12 ? 12 / l : 1;
      p[k][0] += f[k][0] * s;
      p[k][1] += f[k][1] * s;
    });
  }
  return p;
}
