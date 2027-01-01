import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { SavedNetwork } from '../components/SavedNetworksDialog.js';
import type { VerseNetworkRef } from '../components/VerseNetwork.js';
import type { Autosave } from '../autosave.js';
import { plainNode, sameContent, updatedNetwork } from '../networkContent.js';
import { getNetworks, newNetworkId, setNetworks, subscribeNetworks } from '../networksStore.js';
import { addHeading, nameFromQuestion, newStudy, parseStudy } from '../study.js';

/** A study is written this long after the last change to it. */
const SAVE_AFTER_MS = 500;

export type SaveState = 'saved' | 'saving' | 'failed';

/**
 * Which saved network is on the canvas, and keeping the two in step.
 *
 * A study saves by itself: every change to its cards, connections or text goes
 * into its saved network, which sync then carries to the account. A network
 * without a study is written only when the reader presses Save.
 *
 * When the saved copy changes somewhere else (in the sky, in another tab, on
 * another device), the canvas takes it. If the canvas has changes of its own by
 * then, both versions are kept.
 */
export function useOpenNetwork(canvas: RefObject<VerseNetworkRef | null>, onNotice: (text: string) => void) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  /** The open network, and the saved copy the canvas was last in step with. */
  const open = useRef<{ id: string; seen: SavedNetwork } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writing = useRef(false);

  const track = useCallback((id: string | null) => {
    const seen = getNetworks().find((n) => n.id === id);
    open.current = seen ? { id: seen.id, seen } : null;
    setOpenId(seen?.id ?? null);
  }, []);

  const write = useCallback((next: SavedNetwork[]): boolean => {
    writing.current = true;
    const ok = setNetworks(next);
    writing.current = false;
    return ok;
  }, []);

  /** Save the open study now, if it changed. */
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const state = canvas.current?.getNetworkState();
    const now = open.current;
    if (!state?.study || state.loading || !now) return;
    const saved = getNetworks().find((n) => n.id === now.id);
    if (!saved) return;
    if (sameContent(saved, state)) {
      setSaveState((s) => (s === 'failed' ? s : 'saved'));
      return;
    }
    const next = updatedNetwork(saved, state);
    now.seen = next;
    setSaveState(write(getNetworks().map((n) => (n.id === next.id ? next : n))) ? 'saved' : 'failed');
  }, [canvas, write]);

  /** Something on the canvas changed. */
  const changed = useCallback(() => {
    const state = canvas.current?.getNetworkState();
    if (!state?.study || state.loading || !open.current) return;
    if (!timer.current) {
      if (sameContent(open.current.seen, state)) return;
      setSaveState('saving');
    } else {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(flush, SAVE_AFTER_MS);
  }, [canvas, flush]);

  const show = useCallback((n: SavedNetwork) => {
    canvas.current?.loadNetwork(n.nodes, n.edges, parseStudy(n.study) ?? null);
    track(n.id);
    setSaveState('saved');
  }, [canvas, track]);

  /** Put a saved network on the canvas. */
  const load = useCallback((n: SavedNetwork) => {
    flush();
    // The one asked for may be the one just saved.
    show(getNetworks().find((x) => x.id === n.id) ?? n);
  }, [flush, show]);

  /** The name an unsaved canvas would be kept under, or null when it needs no keeping. */
  const nameToKeep = useCallback((): string | null => {
    const state = canvas.current?.getNetworkState();
    if (!state || state.study || state.nodes.length === 0) return null;
    const seen = open.current?.seen;
    if (seen && sameContent(seen, state)) return null;
    if (seen) return `${seen.name.slice(0, 40)} (changed)`;
    return `Canvas, ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
  }, [canvas]);

  /** Start a study. Returns false when this browser has no room to save it. */
  const start = useCallback((question: string, useCanvas: boolean): boolean => {
    const net = canvas.current;
    if (!net) return false;
    flush();
    const before = getNetworks();
    const state = net.getNetworkState();
    // One empty topic from the start, so it is clear where verses go.
    const study = addHeading(newStudy(question), 'h0');
    const made = (over: Partial<SavedNetwork>): SavedNetwork => ({
      id: newNetworkId(),
      name: nameFromQuestion(question),
      timestamp: Date.now(),
      nodes: [],
      edges: [],
      selectedVerseId: null,
      ...over,
    });

    let next = before;
    let mine: SavedNetwork;
    const saved = open.current && before.find((n) => n.id === open.current!.id);
    if (useCanvas && saved && !state.study) {
      mine = updatedNetwork(saved, { ...state, study });
      next = before.map((n) => (n.id === mine.id ? mine : n));
    } else {
      const kept = useCanvas ? null : nameToKeep();
      if (kept) next = [...next, made({ name: kept, nodes: state.nodes.map(plainNode), edges: state.edges })];
      mine = made(useCanvas ? { nodes: state.nodes.map(plainNode), edges: state.edges, study } : { study });
      next = [...next, mine];
    }
    if (!write(next)) {
      write(before);
      return false;
    }
    if (useCanvas) net.setStudy(study);
    else net.loadNetwork([], [], study);
    track(mine.id);
    setSaveState('saved');
    return true;
  }, [canvas, flush, nameToKeep, track, write]);

  /** Bring back what was on the canvas when the page closed. */
  const restore = useCallback((saved: Autosave) => {
    if (!saved.study || !saved.networkId) {
      canvas.current?.loadNetwork(saved.nodes, saved.edges, null);
      return;
    }
    let network = getNetworks().find((n) => n.id === saved.networkId && n.study);
    if (!network) {
      network = {
        id: newNetworkId(),
        name: nameFromQuestion(saved.study.question),
        timestamp: saved.savedAt,
        nodes: saved.nodes,
        edges: saved.edges,
        selectedVerseId: null,
        study: saved.study,
      };
      write([...getNetworks(), network]);
    }
    show(network);
  }, [canvas, show, write]);

  useEffect(
    () =>
      subscribeNetworks(() => {
        const now = open.current;
        const net = canvas.current;
        if (writing.current || !now || !net) return;
        const state = net.getNetworkState();
        const saved = getNetworks().find((n) => n.id === now.id);
        if (!saved) {
          // Deleted. Its cards stay on the canvas, as they always have.
          if (timer.current) clearTimeout(timer.current);
          timer.current = null;
          if (state.study) net.setStudy(null);
          track(null);
          return;
        }
        if (saved === now.seen) return;
        // Renamed, or saved from the canvas just now.
        if (state.loading ? sameContent(saved, now.seen) : sameContent(saved, state)) {
          now.seen = saved;
          return;
        }
        const untouched = state.loading || sameContent(now.seen, state);
        // A copy with the same content but another object is not news either.
        if (!untouched && sameContent(saved, now.seen)) {
          now.seen = saved;
          return;
        }
        if (untouched) {
          show(saved);
          return;
        }
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        if (!state.study) {
          track(null);
          onNotice(`“${saved.name}” changed elsewhere. Your canvas is kept: save it as new.`);
          return;
        }
        const copy = updatedNetwork(
          { ...now.seen, id: newNetworkId(), name: `${saved.name.slice(0, 38)} (your copy)` },
          state,
        );
        const ok = write([...getNetworks(), copy]);
        track(copy.id);
        setSaveState(ok ? 'saved' : 'failed');
        onNotice('This study also changed elsewhere. Both versions are in your networks.');
      }),
    [canvas, onNotice, show, track, write],
  );

  // The page is closing or going to the background: do not wait for the timer.
  useEffect(() => {
    const onHide = () => {
      if (timer.current) flush();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onHide();
    };
    window.addEventListener('pagehide', onHide);
    // Capture: before sync looks for something to send.
    document.addEventListener('visibilitychange', onVisibility, true);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility, true);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [flush]);

  return useMemo(
    () => ({ openId, saveState, track, changed, flush, load, start, restore, nameToKeep }),
    [openId, saveState, track, changed, flush, load, start, restore, nameToKeep],
  );
}
