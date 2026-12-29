import { describe, it, expect } from 'vitest';
import { catchReach, distanceToCurve, nearestStar, outlineOf, screenX, screenY, starReach, tagAt, tipPlace, within, worldX, worldY, type View } from './hit.js';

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

describe('tagAt', () => {
  const tag = { x: 100, y: 100, w: 8, h: 14 };
  const reach = (step: [number, number]) => {
    let n = 0;
    while (tagAt([tag], 104 + step[0] * n, 107 + step[1] * n)) n++;
    return n - 1;
  };

  it('gives small letters 44 px each way to hold', () => {
    for (const step of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
      expect(reach(step)).toBeGreaterThanOrEqual(22);
    }
  });

  it('takes the nearer of two names', () => {
    const other = { ...tag, y: 130 };
    expect(tagAt([tag, other], 104, 125)).toBe(other);
  });
});

describe('tipPlace', () => {
  it('never lets a label onto the walkthrough card', () => {
    for (const [W, card] of [[1440, [550, 709, 340, 107]], [375, [17, 573, 340, 107]]] as const) {
      for (let x = 0; x <= W; x += 15) {
        for (let y = 0; y <= 900; y += 15) {
          const [left, top] = tipPlace(x, y, 180, 90, W, card);
          expect(left).toBeGreaterThanOrEqual(8);
          expect(left + 180).toBeLessThanOrEqual(W - 8);
          expect(left < card[0] + card[2] && left + 180 > card[0] && top < card[1] + card[3] && top + 90 > card[1]).toBe(false);
        }
      }
    }
  });
});

describe('the area some stars cover', () => {
  const outline = outlineOf([[0, 0], [100, 0], [50, 40], [100, 100], [0, 100], [50, 50]]);

  it('reaches from star to star, with none in the middle', () => {
    expect(outline).toHaveLength(4);
    expect(within(outline, 90, 50)).toBe(true);
    expect(within(outline, 101, 50)).toBe(false);
  });

  it('is nothing for fewer than three', () => {
    expect(within(outlineOf([[0, 0], [10, 10]]), 5, 5)).toBe(false);
  });
});
