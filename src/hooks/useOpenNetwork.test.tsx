import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { Edge, Node } from 'reactflow';
import type { VerseNetworkRef } from '../components/VerseNetwork.js';
import { buildEdge } from '../buildEdge.js';
import { PREDEFINED_CONNECTION_TYPES as TYPES } from '../connectionTypes.js';
import { getNetworks, setNetworks } from '../networksStore.js';
import { reasonOf, withReason } from '../reasons.js';
import { createSkyStore } from '../sky/store.js';
import { addLine, removeGroup, removeLine, setNote } from '../sky/work.js';
import { addHeading, placeVerse, setConclusion, setReason, type Study } from '../study.js';
import { useOpenNetwork } from './useOpenNetwork.js';

const card = (id: string, x = 0): Node => ({ id, type: 'verseNode', position: { x, y: 0 }, data: {} });

/** The canvas, as far as the hook sees it. */
function fakeCanvas() {
  const state = { nodes: [] as Node[], edges: [] as Edge[], study: null as Study | null, loading: false };
  const ref = {
    getNetworkState: () => ({ ...state }),
    loadNetwork: (nodes: Node[], edges: Edge[], study: Study | null = null) => Object.assign(state, { nodes, edges, study }),
    setStudy: (study: Study | null) => Object.assign(state, { study }),
  } as unknown as VerseNetworkRef;
  return { state, ref: { current: ref } };
}

function setup() {
  const canvas = fakeCanvas();
  const notice = vi.fn();
  const { result } = renderHook(() => useOpenNetwork(canvas.ref, notice));
  const change = (over: Partial<typeof canvas.state>) => act(() => {
    Object.assign(canvas.state, over);
    result.current.changed();
  });
  return { canvas, notice, result, change };
}
const saved = (id: string) => getNetworks().find((n) => n.id === id)!;
const elsewhere = (id: string, over: object) =>
  act(() => void setNetworks(getNetworks().map((n) => (n.id === id ? { ...n, timestamp: n.timestamp + 1000, ...over } : n))));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('a study saves by itself', () => {
  it('from the moment it starts, with no verses yet', () => {
    const { result } = setup();
    act(() => void result.current.start('What happens after death?', false));
    expect(getNetworks()).toHaveLength(1);
    expect(getNetworks()[0]).toMatchObject({ name: 'What happens after death?', study: { question: 'What happens after death?' } });
    expect(JSON.parse(localStorage.getItem('gita-connects-saved-networks')!)[0].study.question).toBe('What happens after death?');
  });

  it('after moving a card, removing one, and writing', () => {
    const { result, change, canvas } = setup();
    act(() => void result.current.start('Q', false));
    const id = result.current.openId!;
    change({ nodes: [card('2.13'), card('2.22')] });
    expect(result.current.saveState).toBe('saving');
    act(() => void vi.advanceTimersByTime(500));
    expect(result.current.saveState).toBe('saved');
    expect(saved(id).nodes).toHaveLength(2);
    change({ nodes: [card('2.13', 300)] });
    act(() => void vi.advanceTimersByTime(500));
    expect(saved(id).nodes).toMatchObject([{ id: '2.13', position: { x: 300 } }]);
    change({ study: setConclusion(canvas.state.study!, 'We go on.') });
    act(() => void vi.advanceTimersByTime(500));
    expect(saved(id).study!.conclusion.text).toBe('We go on.');
  });

  it('at once when the page is closed', () => {
    const { result, change } = setup();
    act(() => void result.current.start('Q', false));
    change({ nodes: [card('2.13')] });
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(saved(result.current.openId!).nodes).toHaveLength(1);
  });

  it('writes nothing when nothing changed, so another device is not overruled', () => {
    const { result, change } = setup();
    act(() => void result.current.start('Q', false));
    const at = saved(result.current.openId!).timestamp;
    change({});
    act(() => void vi.advanceTimersByTime(1000));
    expect(saved(result.current.openId!).timestamp).toBe(at);
  });

  it('says so when the browser has no room', () => {
    const { result, change } = setup();
    act(() => void result.current.start('Q', false));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    change({ nodes: [card('2.13')] });
    act(() => void vi.advanceTimersByTime(500));
    expect(result.current.saveState).toBe('failed');
  });

  it('while a network without a study still waits for Save', () => {
    const { result, change } = setup();
    act(() => void setNetworks([{ id: 'n', name: 'N', timestamp: 1, nodes: [card('2.13')], edges: [], selectedVerseId: null }]));
    act(() => result.current.load(saved('n')));
    change({ nodes: [card('2.13'), card('2.22')] });
    act(() => void vi.advanceTimersByTime(1000));
    expect(saved('n').nodes).toHaveLength(1);
  });
});

describe('starting a study', () => {
  it('uses the verses on the canvas, and turns the open network into the study', () => {
    const { result } = setup();
    act(() => void setNetworks([{ id: 'n', name: 'N', timestamp: 1, nodes: [card('2.13')], edges: [], selectedVerseId: null }]));
    act(() => result.current.load(saved('n')));
    act(() => void result.current.start('Q', true));
    expect(getNetworks()).toHaveLength(1);
    expect(saved('n')).toMatchObject({ name: 'N', study: { question: 'Q' }, nodes: [{ id: '2.13' }] });
  });

  it('keeps an unsaved canvas when starting empty', () => {
    const { result, change } = setup();
    change({ nodes: [card('2.13')] });
    expect(result.current.nameToKeep()).toMatch(/^Canvas, \d+ \w+$/);
    act(() => void result.current.start('Q', false));
    expect(getNetworks().map((n) => [n.nodes.length, !!n.study])).toEqual([[1, false], [0, true]]);
  });

  it('has one empty topic to put verses under', () => {
    const { result } = setup();
    act(() => void result.current.start('Q', false));
    expect(getNetworks()[0].study!.outline).toEqual([{ id: 'h0', title: '', verses: [] }]);
  });

  it('makes a separate study from the verses of another one', () => {
    const { result } = setup();
    act(() => void result.current.start('First', false));
    act(() => void result.current.start('Second', true));
    expect(getNetworks().map((n) => n.study!.question)).toEqual(['First', 'Second']);
  });
});

describe('the same network changed elsewhere', () => {
  it('is taken when the canvas has nothing of its own', () => {
    const { result, canvas } = setup();
    act(() => void result.current.start('Q', false));
    elsewhere(result.current.openId!, { nodes: [card('2.13')] });
    expect(canvas.state.nodes).toHaveLength(1);
    expect(getNetworks()).toHaveLength(1);
  });

  it('is kept beside the canvas version when both changed', () => {
    const { result, change, notice, canvas } = setup();
    act(() => void result.current.start('Q', false));
    const id = result.current.openId!;
    change({ nodes: [card('2.13')] });
    elsewhere(id, { nodes: [card('8.6')] });
    expect(getNetworks().map((n) => n.nodes.map((c) => c.id))).toEqual([['8.6'], ['2.13']]);
    expect(result.current.openId).not.toBe(id);
    expect(canvas.state.nodes[0].id).toBe('2.13');
    expect(notice).toHaveBeenCalledOnce();
  });

  it('keeps saving after a rename, under the new name', () => {
    const { result, change } = setup();
    act(() => void result.current.start('Q', false));
    const id = result.current.openId!;
    act(() => void setNetworks(getNetworks().map((n) => ({ ...n, name: 'Renamed' }))));
    change({ nodes: [card('2.13')] });
    act(() => void vi.advanceTimersByTime(500));
    expect(saved(id)).toMatchObject({ name: 'Renamed', nodes: [{ id: '2.13' }] });
  });

  it('stops being a study when it is deleted, and does not come back', () => {
    const { result, change, canvas } = setup();
    act(() => void result.current.start('Q', false));
    act(() => void setNetworks([]));
    expect(canvas.state.study).toBeNull();
    change({ nodes: [card('2.13')] });
    act(() => void vi.advanceTimersByTime(1000));
    expect(getNetworks()).toEqual([]);
  });
});

describe('from the sky to the canvas and back', () => {
  const line = (from: string, to: string, note = '') => ({ id: `${from}-${to}-parallel-sky-x`, from, to, type: 'parallel', note, strength: 5 });

  /** Name a constellation, make it a study on the canvas and write in it. */
  function studyFromSky() {
    const sky = createSkyStore();
    sky.setTypes(TYPES);
    sky.change((w) => addLine(w, line('2.13', '8.6', 'From the sky')));
    sky.change((w) => addLine(w, line('8.6', '15.8')));
    const id = sky.name(sky.getState().groups[0].key, 'After death');
    const t = setup();
    act(() => t.result.current.load(saved(id)));
    act(() => void t.result.current.start('What happens after death?', true));
    let study = addHeading(t.canvas.state.study!, 'a', 'The self goes on');
    study = setConclusion(setReason(placeVerse(study, '2.13', 'a'), '2.13', 'Start here.'), 'We go on.');
    study = { ...study, conclusion: { ...study.conclusion, mark: 'AI draft' }, later: true };
    const long = `First line.\n${'A long reason. '.repeat(30)}`.trim();
    // A link from the app's own data, with the reader's reason and a mark on it.
    const app = buildEdge({ from: '2.22', to: '2.13', type: 'illustration', description: 'Ours', strength: 8 }, TYPES);
    const edges = [
      ...t.canvas.state.edges.map((e, i) => (i === 0 ? { ...withReason(e, long), data: { ...withReason(e, long).data, mark: 'AI draft' } } : e)),
      { ...withReason(app, 'My own'), data: { ...withReason(app, 'My own').data, reason: 'My own' } },
    ];
    t.change({ study, edges, nodes: [...t.canvas.state.nodes, card('2.22', 900)] });
    act(() => t.result.current.flush());
    expect(sky.getState().work.names[0].study).toEqual(study);
    return { sky, id, study, long, ...t };
  }

  it('loses nothing when the sky adds, notes, renames and undoes', () => {
    const { sky, id, study, long, canvas } = studyFromSky();
    act(() => void sky.change((w) => addLine(w, line('15.8', '14.14'))));
    act(() => void sky.change((w) => setNote(w, '8.6-15.8-parallel-sky-x', 'New note')));
    act(() => void sky.name(id, 'Renamed in the sky'));
    act(() => void sky.undo());
    expect(saved(id).study).toEqual(study);
    expect(saved(id).nodes.map((n) => n.id)).toContain('14.14');
    const first = saved(id).edges.find((e) => e.source === '2.13' && e.target === '8.6')!;
    expect(reasonOf(first)).toBe(long);
    expect(first.data.mark).toBe('AI draft');
    expect(saved(id).edges.find((e) => e.source === '2.22')!.data.reason).toBe('My own');
    // The open canvas has it all too.
    expect(canvas.state.study).toEqual(study);
    expect(canvas.state.nodes.map((n) => n.id)).toContain('14.14');
    sky.dispose();
  });

  it('does not cut a long reason that was only looked at', () => {
    const { sky, id, long } = studyFromSky();
    // A one-line box gives the text back without its line breaks.
    act(() => void sky.change((w) => setNote(w, '2.13-8.6-parallel-sky-x', long.replace(/\n/g, ''))));
    expect(reasonOf(saved(id).edges.find((e) => e.source === '2.13')!)).toBe(long);
    sky.dispose();
  });

  it('keeps the writing when the sky removes its lines, one by one or all at once', () => {
    const one = studyFromSky();
    for (const l of [...one.sky.getState().work.lines]) act(() => void one.sky.change((w) => removeLine(w, l.id)));
    expect(saved(one.id).study).toEqual(one.study);
    act(() => void one.sky.undo());
    act(() => void one.sky.change((w) => removeGroup(w, one.id)));
    expect(saved(one.id).study).toEqual(one.study);
    one.sky.dispose();
  });

  it('merges two studies that the sky joins', () => {
    const { sky, id } = studyFromSky();
    act(() => void sky.change((w) => addLine(w, line('3.19', '3.30'))));
    act(() => void sky.change((w) => addLine(w, line('3.30', '4.18'))));
    const other = sky.name(sky.getState().groups.find((g) => !g.name)!.key, 'Duty');
    act(() => void setNetworks(getNetworks().map((n) =>
      n.id === other ? { ...n, timestamp: n.timestamp + 5, study: { question: 'Why act?', outline: [], reasons: {}, conclusion: { text: 'Because.' } } } : n)));
    act(() => void sky.change((w) => addLine(w, line('3.19', '2.13'))));
    const left = getNetworks().filter((n) => n.id === id || n.id === other);
    expect(left).toHaveLength(1);
    const all = JSON.stringify(left[0].study);
    for (const words of ['What happens after death?', 'We go on.', 'Why act?', 'Because.', 'Start here.']) expect(all).toContain(words);
    sky.dispose();
  });
});
