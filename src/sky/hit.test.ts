import { describe, it, expect } from 'vitest';
import { catchReach, distanceToCurve, nearestStar, screenX, screenY, starReach, worldX, worldY, type View } from './hit.js';

const view: View = { x: 100, y: 50, z: 0.5, cx: 400, cy: 300 };
const stars = { x: [100, 140, 1000], y: [50, 50, 1000], weight: [0, 0, 1] };

describe('nearestStar', () => {
  it('finds the closest star, not the first one near enough', () => {
    // Stars 0 and 1 are drawn 20 px apart, at x 400 and 420.
    expect(nearestStar(stars, view, 408, 300, 30)).toBe(0);
    expect(nearestStar(stars, view, 412, 300, 30)).toBe(1);
  });

  it('finds nothing beyond its reach', () => {
    expect(nearestStar(stars, view, 400, 340, 30)).toBeNull();
  });

  it('skips stars that are not allowed', () => {
    expect(nearestStar(stars, view, 401, 300, 30, (i) => i !== 0)).toBe(1);
  });

  it('gives a bigger star a little more room', () => {
    const big = { x: [100], y: [50], weight: [1] };
    const small = { x: [100], y: [50], weight: [0] };
    const near = { ...view, z: 1 };
    expect(nearestStar(big, near, 411, 300, 10)).toBe(0);
    expect(nearestStar(small, near, 411, 300, 10)).toBeNull();
  });
});

describe('view', () => {
  it('goes to the screen and back', () => {
    expect(worldX(view, screenX(view, 321))).toBeCloseTo(321);
    expect(worldY(view, screenY(view, -87))).toBeCloseTo(-87);
  });

  it('reaches further for a finger than a mouse, and further for a pulled line than a press', () => {
    expect(starReach(2, true)).toBeGreaterThan(starReach(2, false));
    expect(catchReach(1, true)).toBeGreaterThan(starReach(1, true));
  });
});

describe('distanceToCurve', () => {
  it('measures to a bent line', () => {
    const bent = [0, 0, 50, 40, 100, 0] as const;
    expect(distanceToCurve(50, 20, bent)).toBeLessThan(1);
    expect(distanceToCurve(50, 26, bent)).toBeCloseTo(6, 0);
    expect(distanceToCurve(50, 200, bent)).toBe(Infinity);
  });
});
