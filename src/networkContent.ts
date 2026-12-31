import type { Edge, Node } from 'reactflow';
import type { SavedNetwork } from './components/SavedNetworksDialog.js';
import { getVerse } from './data/index.js';
import type { Study } from './study.js';

/** What is on the canvas right now. */
export interface CanvasContent {
  nodes: Node[];
  edges: Edge[];
  study?: Study | null;
}

/** What the canvas adds to a card while it is on screen. None of it is saved. */
const ON_SCREEN = new Set([
  'verse', 'onSelect', 'onRemove', 'onExpand', 'isSelected', 'connectedCount', 'conceptFilter', 'onConceptSelect',
  'hasNote', 'onOpenNote', 'connectPulse', 'pulseColor', 'connectHover', 'connectReject', 'connectCandidate',
  'connectSource', 'onStartConnect',
]);

export const plainNode = (n: Node): Node => ({
  id: n.id,
  type: n.type,
  position: n.position,
  width: n.width,
  height: n.height,
  data: Object.fromEntries(Object.entries((n.data ?? {}) as object).filter(([k]) => !ON_SCREEN.has(k))),
});

/** The same text for the same data, whatever order a database gave its keys back in. */
export function canonical(v: unknown): string {
  return (
    JSON.stringify(v, (_key, x: unknown) =>
      x && typeof x === 'object' && !Array.isArray(x)
        ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
        : x,
    ) ?? ''
  );
}

const print = (c: CanvasContent) => {
  const nodes = c.nodes.filter((n) => getVerse(n.id));
  const ids = new Set(nodes.map((n) => n.id));
  return canonical([
    nodes.map((n) => [n.id, Math.round(n.position.x), Math.round(n.position.y)]),
    // A link to a verse that is not there never reaches the canvas.
    c.edges.filter((e) => ids.has(e.source) && ids.has(e.target)).map((e) => [e.id, e.source, e.target, e.data]),
    c.study ?? null,
  ]);
};

/** Whether saving one over the other would change anything the reader can see. */
export const sameContent = (a: CanvasContent, b: CanvasContent): boolean => print(a) === print(b);

/** A saved network brought up to date with the canvas. */
export function updatedNetwork(saved: SavedNetwork, canvas: CanvasContent): SavedNetwork {
  return {
    ...saved,
    // Later than whatever is there, so sync always takes this one.
    timestamp: Math.max(Date.now(), saved.timestamp + 1),
    nodes: canvas.nodes.map(plainNode),
    edges: canvas.edges,
    ...(canvas.study && { study: canvas.study }),
  };
}
