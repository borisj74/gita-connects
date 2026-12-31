import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { SavedNetwork } from '../components/SavedNetworksDialog.js';
import { getNetworks, setNetworks } from '../networksStore.js';
import { newStudy, setConclusion } from '../study.js';
import type { NetworkRow } from './rows.js';

/** A stand-in for the database: the networks table, with or without the study column. */
const db = vi.hoisted(() => ({
  hasStudy: true,
  rows: new Map<string, Record<string, unknown>>(),
  sent: [] as Record<string, unknown>[][],
}));

vi.mock('./supabase.js', () => {
  const missing = { code: '42703', message: 'column networks.study does not exist' };
  const table = (name: string) => ({
    select: (what: string) => {
      const data = name === 'networks' ? [...db.rows.values()].map((r) => ({ ...r })) : [];
      const result = name === 'networks' && what === 'study' && !db.hasStudy ? { data: null, error: missing } : { data, error: null };
      return Object.assign(Promise.resolve(result), {
        limit: async () => result,
        maybeSingle: async () => ({ data: null, error: null }),
      });
    },
    upsert: async (list: Record<string, unknown>[]) => {
      if (name !== 'networks') return { error: null };
      // As the REST API does: all rows of one request name the same columns.
      const keys = (r: Record<string, unknown>) => Object.keys(r).sort().join();
      if (new Set(list.map(keys)).size > 1) return { error: { code: 'PGRST102', message: 'All object keys must match' } };
      if (!db.hasStudy && 'study' in list[0]) return { error: { ...missing, code: 'PGRST204' } };
      db.sent.push(list);
      for (const r of list) db.rows.set(r.id as string, { ...db.rows.get(r.id as string), ...JSON.parse(JSON.stringify(r)) });
      return { error: null };
    },
    delete: () => ({ in: async () => ({ error: null }) }),
  });
  return { supabase: { from: table }, cloudEnabled: true };
});

const { startSync, stopSync } = await import('./sync.js');

const study = setConclusion(newStudy('What happens after death?'), 'We go on.');
const net = (id: string, timestamp: number, over: Partial<SavedNetwork> = {}): SavedNetwork => ({
  id, name: id, timestamp, nodes: [], edges: [], selectedVerseId: null, ...over,
});
const row = (id: string, at: number, over: Partial<NetworkRow> = {}) => ({
  id, user_id: 'u', name: id, nodes: [], edges: [], selected_verse_id: null, updated_at: new Date(at).toISOString(), ...over,
});

beforeEach(() => {
  db.hasStudy = true;
  db.rows.clear();
  db.sent = [];
});
afterEach(() => {
  stopSync();
  vi.useRealTimers();
});

describe('studies in the account', () => {
  it('go up, and come down on another device with marks it does not know', async () => {
    const marked = { ...study, conclusion: { ...study.conclusion, mark: 'AI draft' } };
    setNetworks([net('s', 5, { study: marked }), net('plain', 6)]);
    await startSync('u');
    expect(db.rows.get('s')!.study).toEqual(marked);
    expect(db.rows.get('plain')).not.toHaveProperty('study');

    stopSync();
    setNetworks([]);
    await startSync('u');
    expect(getNetworks().find((n) => n.id === 's')!.study).toEqual(marked);
  });

  it('wait on the device until the column exists, while everything else syncs', async () => {
    db.hasStudy = false;
    setNetworks([net('s', 5, { study }), net('plain', 6)]);
    await startSync('u');
    expect([...db.rows.keys()].sort()).toEqual(['plain', 's']);
    expect(db.rows.get('s')).not.toHaveProperty('study');
    expect(getNetworks().find((n) => n.id === 's')!.study).toEqual(study);

    // The migration runs; the next visit brings the study up, unchanged as it is.
    db.hasStudy = true;
    stopSync();
    await startSync('u');
    expect(db.rows.get('s')!.study).toEqual(study);
  });

  it('are not erased by a copy that has not heard of them', async () => {
    // An older version of the app saved this network later, without the study.
    db.rows.set('s', row('s', 5, { study }));
    setNetworks([net('s', 9)]);
    await startSync('u');
    expect(getNetworks()[0]).toMatchObject({ timestamp: 9, study });
    expect(db.rows.get('s')!.study).toEqual(study);

    // The other way round: the newer copy without a study is in the account.
    stopSync();
    db.rows.set('t', row('t', 9));
    setNetworks([net('t', 5, { study })]);
    await startSync('u');
    expect(getNetworks().find((n) => n.id === 't')).toMatchObject({ timestamp: 9, study });
  });

  it('go up by themselves after a change', async () => {
    await startSync('u');
    vi.useFakeTimers();
    setNetworks([net('s', 5, { study })]);
    await vi.advanceTimersByTimeAsync(1300);
    expect(db.rows.get('s')!.study).toEqual(study);
    setNetworks([net('s', 6, { study: setConclusion(study, 'Changed.') })]);
    await vi.advanceTimersByTimeAsync(1300);
    expect(db.rows.get('s')!.study).toMatchObject({ conclusion: { text: 'Changed.' } });
  });
});
