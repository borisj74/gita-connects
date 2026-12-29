/** Undo and redo over whole states. States are immutable, so keeping many costs little. */
export interface History<T> {
  now: T;
  past: readonly T[];
  future: readonly T[];
}

const MOST = 100;

export const begin = <T,>(now: T): History<T> => ({ now, past: [], future: [] });

export function change<T>(h: History<T>, next: T): History<T> {
  if (next === h.now) return h;
  return { now: next, past: [...h.past, h.now].slice(-MOST), future: [] };
}

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { now: h.past[h.past.length - 1], past: h.past.slice(0, -1), future: [...h.future, h.now] };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { now: h.future[h.future.length - 1], past: [...h.past, h.now], future: h.future.slice(0, -1) };
}
