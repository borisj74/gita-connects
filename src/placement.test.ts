import { describe, it, expect } from 'vitest';
import type { Node } from 'reactflow';
import { freeSpotNear, nextPlacementOrigin } from './placement.js';

const card = (id: string, x: number, y: number): Node => ({ id, position: { x, y }, data: {}, width: 320, height: 340 });
const overlaps = (p: { x: number; y: number }, n: Node) =>
  Math.abs(p.x - n.position.x) < 320 && Math.abs(p.y - n.position.y) < 340;

describe('a free spot for a card', () => {
  it('is beside the card it is connected to', () => {
    const nodes = [card('a', 0, 0), card('far', 5000, 0)];
    const p = freeSpotNear(nodes, ['a']);
    expect(Math.hypot(p.x, p.y)).toBeLessThan(500);
  });

  it('is never on top of another card, however crowded', () => {
    const nodes: Node[] = [card('a', 0, 0)];
    for (let i = 0; i < 60; i++) {
      const p = freeSpotNear(nodes, ['a']);
      expect(nodes.some((n) => overlaps(p, n))).toBe(false);
      nodes.push(card(`n${i}`, p.x, p.y));
    }
  });

  it('is to the right of everything when it is connected to nothing', () => {
    const nodes = [card('a', 0, 0), card('b', 900, 50)];
    expect(freeSpotNear(nodes, [])).toEqual(nextPlacementOrigin(nodes));
    expect(freeSpotNear([], [])).toEqual({ x: 150, y: 120 });
  });
});
