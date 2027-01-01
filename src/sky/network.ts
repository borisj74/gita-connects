import type { Edge, Node } from 'reactflow';
import type { SavedNetwork } from '../components/SavedNetworksDialog.js';
import { buildEdge } from '../buildEdge.js';
import { getTypeDef, normalizeTypeId, type ConnectionTypeDef } from '../connectionTypes.js';
import { getVerse } from '../data/index.js';
import { isAppLink } from '../reasons.js';
import { parseStudy } from '../study.js';
import { gather } from './physics.js';
import { type NamedSky, type Offset, type SkyLine } from './work.js';

/**
 * A named constellation is an ordinary saved network, so it opens on the canvas
 * and syncs like any other. What marks it as the sky's is `data.sky` on its
 * verses, which also holds where a verse was placed in the opened constellation.
 */

/** What the canvas writes for a link the reader gave no words. */
const NO_NOTE = 'User-created connection';

/** Card size on the canvas, with room between cards. */
const CARD_W = 400;
const CARD_H = 430;

interface SkyMark {
  x?: number;
  y?: number;
}

const markOf = (node: Node): SkyMark | null => {
  const mark = (node.data as { sky?: unknown } | undefined)?.sky;
  return mark && typeof mark === 'object' ? (mark as SkyMark) : null;
};

export const isSkyNetwork = (n: SavedNetwork) => Array.isArray(n.nodes) && n.nodes.some((node) => markOf(node) !== null);

const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Split a saved network into what the sky draws and what it only keeps safe. */
export function fromNetwork(n: SavedNetwork): {
  name: NamedSky;
  lines: SkyLine[];
  gathered: Record<string, Offset>;
} {
  const lines: SkyLine[] = [];
  const otherEdges: Edge[] = [];
  for (const e of n.edges ?? []) {
    const known = getVerse(e.source) && getVerse(e.target) && e.source !== e.target;
    // The sky already shows the app's own links; they are only kept safe here.
    if (!known || isAppLink(e)) {
      otherEdges.push(e);
      continue;
    }
    const { typeId, description, strength, color, ...extra } = (e.data ?? {}) as {
      typeId?: string; description?: string; strength?: number; color?: string; [key: string]: unknown;
    };
    const label = text(e.label);
    const type = normalizeTypeId(typeId ?? label);
    const said = text(description);
    const note = said === NO_NOTE || said === `${label} connection` ? '' : said;
    lines.push({
      id: e.id,
      from: e.source,
      to: e.target,
      type,
      note,
      strength: typeof strength === 'number' ? strength : 5,
      home: n.id,
      ...(label && { label }),
      ...(color && { color }),
      ...(Object.keys(extra).length > 0 && { extra }),
    });
  }
  const gathered: Record<string, Offset> = {};
  for (const node of n.nodes) {
    const mark = markOf(node);
    if (typeof mark?.x === 'number' && typeof mark.y === 'number') gathered[node.id] = [mark.x, mark.y];
  }
  const study = parseStudy(n.study);
  return {
    name: {
      id: n.id, name: n.name, selectedVerseId: n.selectedVerseId ?? null, nodes: n.nodes, otherEdges,
      ...(study && { study }),
    },
    lines,
    gathered,
  };
}

type Spot = { x: number; y: number };

const clash = (a: Spot, b: Spot) => Math.abs(a.x - b.x) < CARD_W && Math.abs(a.y - b.y) < CARD_H;

/**
 * Places on the canvas for cards that have none, so no two cards overlap.
 * Cards the reader arranged stay where they are.
 */
export function placeCards(
  taken: ReadonlyMap<string, Spot>,
  verses: readonly string[],
  lines: readonly SkyLine[],
): Map<string, Spot> {
  const spots = new Map(taken);
  const fresh = verses.filter((v) => !spots.has(v));
  if (!fresh.length) return spots;

  if (spots.size === 0) {
    // A new network: the shape it has in the opened constellation, spread out for cards.
    const index = new Map(verses.map((v, i) => [v, i]));
    const circle = verses.map((_, i): [number, number] => {
      const a = (i / verses.length) * Math.PI * 2;
      return [Math.cos(a) * 400, Math.sin(a) * 400];
    });
    const shape = gather(verses, circle, lines.map((l) => [index.get(l.from)!, index.get(l.to)!]));
    let k = 1;
    for (let a = 0; a < shape.length; a++) {
      for (let b = a + 1; b < shape.length; b++) {
        const dx = Math.abs(shape[a][0] - shape[b][0]) || 1;
        const dy = Math.abs(shape[a][1] - shape[b][1]) || 1;
        k = Math.max(k, Math.min(CARD_W / dx, CARD_H / dy));
      }
    }
    const left = Math.min(...shape.map((p) => p[0]));
    const top = Math.min(...shape.map((p) => p[1]));
    verses.forEach((v, i) =>
      spots.set(v, { x: Math.ceil((shape[i][0] - left) * k), y: Math.ceil((shape[i][1] - top) * k) }),
    );
    return spots;
  }

  // Added later: the nearest free spot to a verse it is joined to.
  for (const v of fresh) {
    const line = lines.find((l) => (l.from === v && spots.has(l.to)) || (l.to === v && spots.has(l.from)));
    const near = line ? spots.get(line.from === v ? line.to : line.from)! : [...spots.values()][0];
    const free = (s: Spot) => ![...spots.values()].some((o) => clash(s, o));
    let spot = near;
    for (let ring = 1; !free(spot); ring++) {
      for (let q = 0; q < ring * 8 && !free(spot); q++) {
        const a = (q / (ring * 8)) * Math.PI * 2;
        spot = { x: Math.round(near.x + Math.cos(a) * ring * CARD_W), y: Math.round(near.y + Math.sin(a) * ring * CARD_H) };
      }
    }
    spots.set(v, spot);
  }
  return spots;
}

/** The saved network for a named constellation. */
export function toNetwork(
  name: NamedSky,
  lines: readonly SkyLine[],
  gathered: Readonly<Record<string, Offset>>,
  types: ConnectionTypeDef[],
  timestamp: number,
  /** Where cards stood when it was last saved, for verses `name` has no card for yet. */
  before: readonly Node[] = [],
): SavedNetwork {
  const joined = [...new Set(lines.flatMap((l) => [l.from, l.to]))];
  const joinedSet = new Set(joined);
  const cards = new Map(name.nodes.map((n) => [n.id, n]));
  for (const n of before) if (!cards.has(n.id) && joinedSet.has(n.id)) cards.set(n.id, n);

  const spots = placeCards(new Map([...cards].map(([id, n]) => [id, n.position])), joined, lines);
  const nodes = [...new Set([...cards.keys(), ...joined])].map((id): Node => {
    const card = cards.get(id);
    if (!joinedSet.has(id)) return card!;
    const at = gathered[id];
    const sky: SkyMark = at ? { x: at[0], y: at[1] } : {};
    return card
      ? { ...card, data: { ...(card.data as object), sky } }
      : { id, type: 'verseNode', position: spots.get(id)!, data: { sky } };
  });

  const own = lines.map((l): Edge => {
    const built = buildEdge(
      { from: l.from, to: l.to, type: l.type, description: l.note || NO_NOTE, strength: l.strength },
      types,
    );
    const edge = l.extra ? { ...built, data: { ...l.extra, ...(built.data as object) } } : built;
    if (getTypeDef(types, l.type)) return { ...edge, id: l.id };
    // A kind of line that was deleted, or was made on another device: keep how it looked.
    const color = l.color ?? '#999999';
    return {
      ...edge,
      id: l.id,
      label: l.label ?? edge.label,
      style: { ...edge.style, stroke: color },
      data: { ...(edge.data as object), color },
    };
  });
  return {
    id: name.id,
    name: name.name,
    timestamp,
    nodes,
    edges: [...name.otherEdges, ...own],
    selectedVerseId: name.selectedVerseId,
    ...(name.study && { study: name.study }),
  };
}

/** A new line's id, in the form the canvas gives a reader's own links. */
export const newLineId = (from: string, to: string, type: string) =>
  `${from}-${to}-${type}-sky-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
