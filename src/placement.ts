import type { Node } from 'reactflow';

// Grid spacing for cards the app places itself.
// Compact cards are ~320 wide / ~340 tall.
export const COL_SPACING = 460;
export const ROW_SPACING = 480;
const CARD = { width: 320, height: 360 };
const AIR = 40;

// Place a new batch to the right of all existing nodes so cards never
// stack on top of the current graph, however many are already present.
export function nextPlacementOrigin(nodes: readonly Node[]): { x: number; y: number } {
  if (nodes.length === 0) return { x: 150, y: 120 };
  let maxRight = -Infinity;
  let minTop = Infinity;
  nodes.forEach((n) => {
    maxRight = Math.max(maxRight, n.position.x + (n.width || 320));
    minTop = Math.min(minTop, n.position.y);
  });
  return { x: maxRight + 120, y: minTop };
}

/** A free spot for one card, as close as it gets to the cards in `near`. */
export function freeSpotNear(nodes: readonly Node[], near: readonly string[]): { x: number; y: number } {
  const anchors = nodes.filter((n) => near.includes(n.id)).map((n) => n.position);
  const isFree = (p: { x: number; y: number }) =>
    nodes.every(
      ({ position: q, width, height }) =>
        p.x + CARD.width + AIR <= q.x ||
        q.x + (width || CARD.width) + AIR <= p.x ||
        p.y + CARD.height + AIR <= q.y ||
        q.y + (height || CARD.height) + AIR <= p.y,
    );
  const far = (p: { x: number; y: number }) =>
    anchors.reduce((sum, a) => sum + Math.hypot(p.x - a.x, p.y - a.y), 0);
  const steps = [0, 1, -1, 2, -2, 3, -3];
  const spots = anchors
    .flatMap((a) => steps.flatMap((c) => steps.map((r) => ({ x: a.x + c * COL_SPACING, y: a.y + r * ROW_SPACING }))))
    .filter(isFree)
    .sort((a, b) => far(a) - far(b));
  return spots[0] ?? nextPlacementOrigin(nodes);
}
