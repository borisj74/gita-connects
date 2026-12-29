import { describe, it, expect } from 'vitest';
import { gather, springAll } from './physics.js';

const at = (v: number) => Float64Array.of(v);

describe('springAll', () => {
  const run = (frames: number, held: number | null = null) => {
    const m = { x: at(0), y: at(0), vx: at(0), vy: at(0), tx: at(100), ty: at(-50) };
    const seen: number[] = [];
    while (springAll(m, frames, held, false) && seen.length < 1000) seen.push(m.x[0]);
    return { end: [m.x[0], m.y[0]], seen, steps: seen.length };
  };

  it('arrives without passing its target', () => {
    const { end, seen } = run(1);
    expect(end).toEqual([100, -50]);
    expect(Math.max(...seen)).toBeLessThanOrEqual(100.05);
  });

  it('takes about as long on a slow screen', () => {
    expect(run(2).steps * 2).toBeGreaterThan(run(1).steps * 0.6);
    expect(run(2).steps * 2).toBeLessThan(run(1).steps * 1.6);
  });

  it('follows the hand more closely while held', () => {
    expect(run(1, 0).steps).toBeLessThan(run(1).steps);
  });

  it('jumps when motion is reduced', () => {
    const m = { x: at(0), y: at(0), vx: at(3), vy: at(3), tx: at(9), ty: at(9) };
    expect(springAll(m, 1, null, true)).toBe(false);
    expect([m.x[0], m.y[0], m.vx[0]]).toEqual([9, 9, 0]);
  });
});

describe('gather', () => {
  const ids = ['1.1', '9.4', '18.66', '2.47'];
  const homes = [[0, 0], [900, 0], [0, 1400], [-700, 200]] as const;
  const lines = [[0, 1], [1, 2], [2, 3]] as const;

  it('brings far verses close without piling them up', () => {
    const p = gather(ids, homes, lines);
    for (let a = 0; a < p.length; a++) {
      for (let b = a + 1; b < p.length; b++) {
        const d = Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]);
        expect(d).toBeGreaterThan(90);
        expect(d).toBeLessThan(800);
      }
    }
  });

  it('gives the same shape every time, and leaves verses placed by hand', () => {
    expect(gather(ids, homes, lines)).toEqual(gather(ids, homes, lines));
    expect(gather(ids, homes, lines, { '9.4': [12, -300] })[1]).toEqual([12, -300]);
  });
});
