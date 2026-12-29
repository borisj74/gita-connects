import type { SavedNetwork } from '../components/SavedNetworksDialog.js';
import type { ConnectionTypeDef } from '../connectionTypes.js';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { getVerse } from '../data/index.js';
import { getNetworks, newNetworkId, setNetworks, subscribeNetworks } from '../networksStore.js';
import * as history from './history.js';
import { SKY_KEY } from './keys.js';
import { fromNetwork, isSkyNetwork, toNetwork } from './network.js';
import {
  EMPTY_WORK, groupsOf, nameGroup,
  type Group, type Offset, type SkyLine, type SkyWork,
} from './work.js';

/**
 * Keeps the reader's sky between visits.
 *
 * A named constellation is written to the saved networks, which sync carries to
 * their other devices. Everything else stays in this browser under SKY_KEY:
 * lines without a name yet, and where stars and chapters were moved to.
 */

interface Draft {
  v: 1;
  lines: SkyLine[];
  chapters: Record<string, Offset>;
  stars: Record<string, Offset>;
  gathered: Record<string, Record<string, Offset>>;
}

const isOffset = (o: unknown): o is Offset =>
  Array.isArray(o) && o.length === 2 && o.every((n) => typeof n === 'number' && Number.isFinite(n));

const offsets = (o: unknown): Record<string, Offset> =>
  o && typeof o === 'object'
    ? Object.fromEntries(Object.entries(o).filter((e): e is [string, Offset] => isOffset(e[1])))
    : {};

function readDraft(): Draft {
  const empty: Draft = { v: 1, lines: [], chapters: {}, stars: {}, gathered: {} };
  try {
    const raw = localStorage.getItem(SKY_KEY);
    if (!raw) return empty;
    const d = JSON.parse(raw) as Partial<Record<keyof Draft, unknown>>;
    const lines = Array.isArray(d.lines) ? (d.lines as Partial<SkyLine>[]) : [];
    return {
      v: 1,
      lines: lines.flatMap((l) => {
        if (!l || typeof l.id !== 'string' || typeof l.type !== 'string') return [];
        if (!l.from || !l.to || !getVerse(l.from) || !getVerse(l.to)) return [];
        return [{
          ...l,
          id: l.id,
          from: l.from,
          to: l.to,
          type: l.type,
          note: typeof l.note === 'string' ? l.note : '',
          strength: typeof l.strength === 'number' ? l.strength : 5,
          home: null,
        }];
      }),
      chapters: offsets(d.chapters),
      stars: offsets(d.stars),
      gathered: Object.fromEntries(
        Object.entries(d.gathered && typeof d.gathered === 'object' ? d.gathered : {}).map(([k, v]) => [k, offsets(v)]),
      ),
    };
  } catch {
    return empty;
  }
}

function readWork(): SkyWork {
  const draft = readDraft();
  const work = { ...EMPTY_WORK, chapters: draft.chapters, stars: draft.stars, gathered: { ...draft.gathered } };
  const lines = [...draft.lines];
  const names: SkyWork['names'][number][] = [];
  for (const n of getNetworks()) {
    if (!isSkyNetwork(n)) continue;
    const s = fromNetwork(n);
    names.push(s.name);
    lines.push(...s.lines);
    if (Object.keys(s.gathered).length) work.gathered[n.id] = s.gathered;
  }
  return { ...work, lines, names };
}

/** What this store last knew about the sky's networks, to tell its own writes from others'. */
const stampOf = (networks: readonly SavedNetwork[]) =>
  networks.filter(isSkyNetwork).map((n) => `${n.id} ${n.timestamp} ${n.name}`).sort().join('\n');

export interface SkyState {
  work: SkyWork;
  groups: Group[];
  canUndo: boolean;
  canRedo: boolean;
  /** This browser refused to keep the last change. */
  unsaved: boolean;
}

export interface SkyStore {
  getState: () => SkyState;
  subscribe: (listener: () => void) => () => void;
  /** Make a change that undo can take back. Returns false when nothing changed. */
  change: (edit: (work: SkyWork) => SkyWork) => boolean;
  /** Name a constellation; returns its key, which changes when it gets its first name. */
  name: (key: string, text: string) => string;
  undo: () => boolean;
  redo: () => boolean;
  /** The kinds of line there are now, for the colors saved networks carry. */
  setTypes: (types: ConnectionTypeDef[]) => void;
  dispose: () => void;
}

export function createSkyStore(): SkyStore {
  let h = history.begin(readWork());
  let types: ConnectionTypeDef[] = PREDEFINED_CONNECTION_TYPES;
  let stamp = stampOf(getNetworks());
  let unsaved = false;
  let writing = false;
  const listeners = new Set<() => void>();

  const snapshot = (): SkyState => ({
    work: h.now,
    groups: groupsOf(h.now),
    canUndo: h.past.length > 0,
    canRedo: h.future.length > 0,
    unsaved,
  });
  let state = snapshot();
  const publish = () => {
    state = snapshot();
    listeners.forEach((l) => l());
  };

  const writeDraft = (work: SkyWork): boolean => {
    const named = new Set(work.names.map((n) => n.id));
    const lines = work.lines.filter((l) => l.home === null);
    const loose = new Set(groupsOf(work).map((g) => g.key));
    const gathered = Object.fromEntries(Object.entries(work.gathered).filter(([k]) => !named.has(k) && loose.has(k)));
    const draft = { v: 1, lines, chapters: work.chapters, stars: work.stars, gathered };
    try {
      if (!lines.length && !Object.keys(work.chapters).length && !Object.keys(work.stars).length) {
        localStorage.removeItem(SKY_KEY);
      } else {
        localStorage.setItem(SKY_KEY, JSON.stringify(draft));
      }
      return true;
    } catch {
      return false;
    }
  };

  const linesIn = (work: SkyWork, id: string) => work.lines.filter((l) => l.home === id);
  const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);

  const writeNetworks = (before: SkyWork, work: SkyWork): boolean => {
    const was = new Map(before.names.map((n) => [n.id, n]));
    const changed = work.names.filter(
      (n) =>
        was.get(n.id) !== n ||
        before.gathered[n.id] !== work.gathered[n.id] ||
        !same(linesIn(before, n.id), linesIn(work, n.id)),
    );
    const now = new Set(work.names.map((n) => n.id));
    const gone = new Set(before.names.filter((n) => !now.has(n.id)).map((n) => n.id));
    if (!changed.length && !gone.size) return true;

    const saved = new Map(getNetworks().map((n) => [n.id, n]));
    const made = new Map(
      changed.map((n) => {
        const old = saved.get(n.id);
        // Later than whatever is there, so sync always takes this one.
        const at = Math.max(Date.now(), (old?.timestamp ?? 0) + 1);
        return [n.id, toNetwork(n, linesIn(work, n.id), work.gathered[n.id] ?? {}, types, at, old?.nodes)];
      }),
    );
    const next = getNetworks().filter((n) => !gone.has(n.id)).map((n) => made.get(n.id) ?? n);
    made.forEach((n, id) => {
      if (!saved.has(id)) next.push(n);
    });
    writing = true;
    const ok = setNetworks(next);
    writing = false;
    stamp = stampOf(next);
    return ok;
  };

  const travel = (next: typeof h): boolean => {
    if (next === h) return false;
    const before = h.now;
    h = next;
    const wroteNetworks = writeNetworks(before, h.now);
    unsaved = !(writeDraft(h.now) && wroteNetworks);
    publish();
    return true;
  };

  // Sync, or the Networks menu, changed a constellation: take it as it is now.
  // Undo would bring back a state that no longer matches, so it starts over.
  const stop = subscribeNetworks(() => {
    if (writing) return;
    const next = stampOf(getNetworks());
    if (next === stamp) return;
    stamp = next;
    h = history.begin(readWork());
    publish();
  });

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    change: (edit) => travel(history.change(h, edit(h.now))),
    name: (key, text) => {
      const id = newNetworkId();
      const had = h.now.names.some((n) => n.id === key);
      travel(history.change(h, nameGroup(h.now, key, text, id)));
      return had || !h.now.names.some((n) => n.id === id) ? key : id;
    },
    undo: () => travel(history.undo(h)),
    redo: () => travel(history.redo(h)),
    setTypes: (next) => {
      types = next;
    },
    dispose: stop,
  };
}

let shared: SkyStore | null = null;
/** One store for the session, so undo survives a visit to the canvas. */
export const skyStore = (): SkyStore => (shared ??= createSkyStore());
