import type { Edge, Node } from 'reactflow';
import { mergeStudies, type Study } from '../study.js';

/**
 * What the reader has made in the sky, and every change they can make to it.
 *
 * All of it is plain immutable data: a change returns a new SkyWork, so undo is
 * only a list of earlier ones.
 */

/** A distance from where something started, so it holds on a wide window and a tall one. */
export type Offset = readonly [number, number];

/** A line the reader drew. */
export interface SkyLine {
  id: string;
  from: string;
  to: string;
  type: string;
  note: string;
  strength: number;
  /** The named constellation it belongs to, or null while it has no name. */
  home: string | null;
  /** Kept for a kind of line that no longer exists on this device. */
  label?: string;
  color?: string;
  /** Anything else the canvas keeps on the line. The sky only carries it. */
  extra?: Readonly<Record<string, unknown>>;
}

/** A constellation with a name. It is a saved network; `id` is the network's id. */
export interface NamedSky {
  id: string;
  name: string;
  selectedVerseId: string | null;
  /** Its cards on the canvas, as last saved there. */
  nodes: readonly Node[];
  /** Links added on the canvas that the sky already shows as the app's own. */
  otherEdges: readonly Edge[];
  /** Its study, if the reader made it one on the canvas. The sky only carries it. */
  study?: Study;
}

export interface SkyWork {
  lines: readonly SkyLine[];
  names: readonly NamedSky[];
  /** How far each chapter's constellation has been moved. */
  chapters: Readonly<Record<string, Offset>>;
  /** How far each star has been moved, on top of its chapter. */
  stars: Readonly<Record<string, Offset>>;
  /** Verses placed by hand in an opened constellation, by constellation then verse. */
  gathered: Readonly<Record<string, Readonly<Record<string, Offset>>>>;
}

export const EMPTY_WORK: SkyWork = { lines: [], names: [], chapters: {}, stars: {}, gathered: {} };

export const NAME_MAX = 48;
export const NOTE_MAX = 140;
/** This many verses joined by the reader's own lines can carry a name. */
export const NAMEABLE = 3;

/** Every verse a set of the reader's lines joins together. */
export interface Group {
  /** The network's id when named, otherwise made from its first line. */
  key: string;
  name: string | null;
  lines: SkyLine[];
  verses: string[];
}

const versesOf = (lines: readonly SkyLine[]) => [...new Set(lines.flatMap((l) => [l.from, l.to]))];

/** Split lines into the pieces they join. */
function pieces(lines: readonly SkyLine[]): SkyLine[][] {
  const up = new Map<string, string>();
  const find = (a: string): string => {
    let r = a;
    while (up.get(r) !== r) r = up.get(r)!;
    up.set(a, r);
    return r;
  };
  for (const l of lines) {
    for (const v of [l.from, l.to]) if (!up.has(v)) up.set(v, v);
    up.set(find(l.from), find(l.to));
  }
  const by = new Map<string, SkyLine[]>();
  for (const l of lines) {
    const r = find(l.from);
    if (!by.has(r)) by.set(r, []);
    by.get(r)!.push(l);
  }
  return [...by.values()];
}

/**
 * The reader's constellations, largest first. Lines with a name stay together
 * under it; the rest are grouped by what they join.
 */
export function groupsOf(work: SkyWork): Group[] {
  const named = work.names.flatMap((n): Group[] => {
    const lines = work.lines.filter((l) => l.home === n.id);
    return lines.length ? [{ key: n.id, name: n.name, lines, verses: versesOf(lines) }] : [];
  });
  const loose = pieces(work.lines.filter((l) => l.home === null)).map((lines): Group => ({
    key: `u${lines[0].id}`,
    name: null,
    lines,
    verses: versesOf(lines),
  }));
  return [...named, ...loose].sort((a, b) => b.verses.length - a.verses.length);
}

/** The constellations a new line between two verses would touch: one, two or none. */
function touched(work: SkyWork, from: string, to: string): Group[] {
  const groups = groupsOf(work);
  const both = groups.find((g) => g.verses.includes(from) && g.verses.includes(to));
  if (both) return [both];
  // Named first: a line that touches both belongs with the name.
  const pick = (v: string) =>
    groups.filter((g) => g.verses.includes(v)).sort((a, b) => Number(!!b.name) - Number(!!a.name))[0];
  return [pick(from), pick(to)].filter((g) => g !== undefined);
}

/** Whether a line would join two named constellations, and which name would go. */
export function joining(work: SkyWork, from: string, to: string): { keeps: string; loses: string } | null {
  const [a, b] = touched(work, from, to);
  if (!a?.name || !b?.name) return null;
  const [keep, lose] = b.verses.length > a.verses.length ? [b, a] : [a, b];
  return { keeps: keep.name!, loses: lose.name! };
}

export const hasLine = (work: SkyWork, from: string, to: string, type: string) =>
  work.lines.some(
    (l) => l.type === type && ((l.from === from && l.to === to) || (l.from === to && l.to === from)),
  );

const without = <T,>(record: Readonly<Record<string, T>>, key: string): Readonly<Record<string, T>> => {
  if (!(key in record)) return record;
  const { [key]: _gone, ...rest } = record;
  return rest;
};

const unionById = <T extends { id: string }>(a: readonly T[], b: readonly T[]): T[] => {
  const seen = new Set(a.map((x) => x.id));
  return [...a, ...b.filter((x) => !seen.has(x.id))];
};

export function addLine(work: SkyWork, line: Omit<SkyLine, 'home'>): SkyWork {
  if (line.from === line.to || hasLine(work, line.from, line.to, line.type)) return work;
  const groups = touched(work, line.from, line.to);
  const named = groups.filter((g) => g.name !== null).sort((a, b) => b.verses.length - a.verses.length);
  const home = named[0]?.key ?? null;
  // Everything the line joins becomes one constellation, under the name that stays.
  const moving = new Set(home === null ? [] : groups.flatMap((g) => g.lines.map((l) => l.id)));
  const lines = [
    ...work.lines.map((l) => (moving.has(l.id) && l.home !== home ? { ...l, home } : l)),
    { ...line, home },
  ];
  const lost = named[1]?.key;
  if (!lost) return { ...work, lines };
  const gone = work.names.find((n) => n.id === lost)!;
  return {
    ...work,
    lines,
    names: work.names.flatMap((n) => {
      if (n.id === lost) return [];
      if (n.id !== home) return [n];
      const study = mergeStudies(n.study, gone.study);
      return [{
        ...n,
        ...(study && { study }),
        nodes: unionById(n.nodes, gone.nodes),
        otherEdges: unionById(n.otherEdges, gone.otherEdges),
      }];
    }),
    gathered: without(work.gathered, lost),
  };
}

/** Drop the cards of verses that left a named constellation, unless a canvas link still needs them. */
function releaseCards(name: NamedSky, left: readonly string[], lines: readonly SkyLine[]): NamedSky {
  const needed = new Set([...versesOf(lines), ...name.otherEdges.flatMap((e) => [e.source, e.target])]);
  const gone = new Set(left.filter((v) => !needed.has(v)));
  return gone.size ? { ...name, nodes: name.nodes.filter((n) => !gone.has(n.id)) } : name;
}

/**
 * Verses placed by hand stay put when a constellation without a name gets
 * another key, or part of one is cut off: each piece takes its places along.
 */
function keepPlaces(before: SkyWork, after: SkyWork): SkyWork {
  const was = groupsOf(before).filter((g) => before.gathered[g.key]);
  if (!was.length) return after;
  const now = groupsOf(after);
  const kept = new Set([...now.map((g) => g.key), ...after.names.map((n) => n.id)]);
  const gathered = Object.fromEntries(Object.entries(after.gathered).filter(([key]) => kept.has(key)));
  for (const g of now) {
    if (gathered[g.key]) continue;
    const from = was.find((w) => w.lines.some((l) => g.lines.some((k) => k.id === l.id)));
    if (!from) continue;
    const places = before.gathered[from.key];
    gathered[g.key] = Object.fromEntries(g.verses.flatMap((v) => (places[v] ? [[v, places[v]]] : [])));
  }
  return { ...after, gathered };
}

export const removeLine = (work: SkyWork, id: string): SkyWork => {
  const next = cutLine(work, id);
  return next === work ? work : keepPlaces(work, next);
};

function cutLine(work: SkyWork, id: string): SkyWork {
  const line = work.lines.find((l) => l.id === id);
  if (!line) return work;
  let lines: readonly SkyLine[] = work.lines.filter((l) => l.id !== id);
  if (line.home === null) return { ...work, lines };

  const home = line.home;
  let kept = lines.filter((l) => l.home === home);
  const left = [line.from, line.to];
  // Cutting a constellation in two: the larger piece keeps the name.
  const parts = pieces(kept).filter((p) => p.some((l) => left.includes(l.from) || left.includes(l.to)));
  if (parts.length > 1) {
    const [, ...cut] = [...parts].sort((a, b) => versesOf(b).length - versesOf(a).length);
    const loose = new Set(cut.flat().map((l) => l.id));
    left.push(...versesOf(cut.flat()));
    lines = lines.map((l) => (loose.has(l.id) ? { ...l, home: null } : l));
    kept = kept.filter((l) => !loose.has(l.id));
  }
  const names = work.names.flatMap((n) => {
    if (n.id !== home) return [n];
    const next = releaseCards(n, left, kept);
    // Its last line has gone. Keep it only if the canvas put something else in it.
    return kept.length || next.nodes.length || next.study ? [next] : [];
  });
  return { ...work, lines, names };
}

export function removeGroup(work: SkyWork, key: string): SkyWork {
  const group = groupsOf(work).find((g) => g.key === key);
  if (!group) return work;
  const ids = new Set(group.lines.map((l) => l.id));
  return {
    ...work,
    lines: work.lines.filter((l) => !ids.has(l.id)),
    // A study is more than its lines, and the sky cannot show the rest: its
    // writing and cards stay in Networks, where deleting asks first.
    names: work.names.filter((n) => n.id !== key || n.study),
    gathered: without(work.gathered, key),
  };
}

export function setNote(work: SkyWork, id: string, text: string): SkyWork {
  const line = work.lines.find((l) => l.id === id);
  if (!line) return work;
  // The canvas allows longer reasons, over several lines. Text the reader did
  // not change comes back without its line breaks; leave it as it was.
  const flat = (s: string) => s.replace(/[\r\n]/g, '').trim();
  if (flat(text) === flat(line.note)) return work;
  const note = text.trim().slice(0, NOTE_MAX);
  if (line.note === note) return work;
  return { ...work, lines: work.lines.map((l) => (l.id === id ? { ...l, note } : l)) };
}

/** Name a constellation, or rename it. An empty name changes nothing. */
export function nameGroup(work: SkyWork, key: string, text: string, newId: string): SkyWork {
  const name = text.trim().slice(0, NAME_MAX);
  const group = groupsOf(work).find((g) => g.key === key);
  if (!group || !name || group.name === name) return work;
  if (group.name !== null) {
    return { ...work, names: work.names.map((n) => (n.id === key ? { ...n, name } : n)) };
  }
  const ids = new Set(group.lines.map((l) => l.id));
  const { [key]: places, ...gathered } = work.gathered;
  return {
    ...work,
    lines: work.lines.map((l) => (ids.has(l.id) ? { ...l, home: newId } : l)),
    names: [...work.names, { id: newId, name, selectedVerseId: null, nodes: [], otherEdges: [] }],
    gathered: places ? { ...gathered, [newId]: places } : gathered,
  };
}

const round = (o: Offset): Offset => [Math.round(o[0] * 10) / 10, Math.round(o[1] * 10) / 10];

function place(record: Readonly<Record<string, Offset>>, key: string, offset: Offset) {
  const next = round(offset);
  // Back where it started is the same as never moved.
  return next[0] === 0 && next[1] === 0 ? without(record, key) : { ...record, [key]: next };
}

export const moveChapter = (work: SkyWork, chapter: number, offset: Offset): SkyWork => ({
  ...work,
  chapters: place(work.chapters, String(chapter), offset),
});

export const moveStars = (work: SkyWork, offsets: ReadonlyMap<string, Offset>): SkyWork => {
  let stars = work.stars;
  offsets.forEach((offset, id) => {
    stars = place(stars, id, offset);
  });
  return { ...work, stars };
};

export const arrangeGroup = (work: SkyWork, key: string, places: ReadonlyMap<string, Offset>): SkyWork => ({
  ...work,
  gathered: {
    ...work.gathered,
    [key]: Object.fromEntries([...places].map(([id, p]) => [id, [Math.round(p[0]), Math.round(p[1])] as Offset])),
  },
});

export const hasMoves = (work: SkyWork) =>
  Object.keys(work.chapters).length > 0 || Object.keys(work.stars).length > 0;

export const putBack = (work: SkyWork): SkyWork => (hasMoves(work) ? { ...work, chapters: {}, stars: {} } : work);
