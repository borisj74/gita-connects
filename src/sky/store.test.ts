import { afterEach, describe, it, expect } from 'vitest';
import { getNetworks, setNetworks } from '../networksStore.js';
import { buildEdge } from '../buildEdge.js';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { connections } from '../data/index.js';
import { createSkyStore, type SkyStore } from './store.js';
import { SKY_KEY } from './keys.js';
import { isSkyNetwork } from './network.js';
import { addLine, arrangeGroup, moveChapter, moveStars, removeGroup, removeLine, setNote } from './work.js';

const made: SkyStore[] = [];
const open = () => {
  const s = createSkyStore();
  made.push(s);
  return s;
};
afterEach(() => made.splice(0).forEach((s) => s.dispose()));

const line = (from: string, to: string, type = 'thematic', note = '') => ({
  id: `${from}-${to}-${type}-sky-t`, from, to, type, note, strength: 5,
});
const triangle = (s: SkyStore) => {
  s.change((w) => addLine(w, line('2.47', '3.19')));
  s.change((w) => addLine(w, line('3.19', '18.66', 'goal', 'Both let go.')));
  return s.name(s.getState().groups[0].key, 'Letting go');
};

describe('a named constellation', () => {
  it('is saved as a network in the shape the canvas uses', () => {
    const s = open();
    const id = triangle(s);
    const [n] = getNetworks();
    expect(n).toMatchObject({ id, name: 'Letting go', selectedVerseId: null });
    expect(isSkyNetwork(n)).toBe(true);
    expect(n.nodes.map((x) => x.id).sort()).toEqual(['18.66', '2.47', '3.19']);
    expect(n.nodes.every((x) => x.type === 'verseNode')).toBe(true);
    const goal = n.edges.find((e) => e.source === '3.19')!;
    const same = buildEdge(
      { from: '3.19', to: '18.66', type: 'goal', description: 'Both let go.', strength: 5 },
      PREDEFINED_CONNECTION_TYPES,
    );
    expect({ ...goal, id: '' }).toEqual({ ...same, id: '' });
  });

  it('keeps cards on the canvas from overlapping', () => {
    const s = open();
    triangle(s);
    ['4.7', '4.8', '9.22', '12.6', '15.15'].forEach((v) => s.change((w) => addLine(w, line('2.47', v))));
    const at = getNetworks()[0].nodes.map((n) => n.position);
    expect(at).toHaveLength(8);
    for (let a = 0; a < at.length; a++) {
      for (let b = a + 1; b < at.length; b++) {
        expect(Math.abs(at[a].x - at[b].x) >= 340 || Math.abs(at[a].y - at[b].y) >= 360).toBe(true);
      }
    }
  });

  it('comes back after a reload, with notes and places', () => {
    const s = open();
    const id = triangle(s);
    s.change((w) => arrangeGroup(w, id, new Map([['2.47', [10, -20]]])));
    const again = open().getState();
    expect(again.groups).toHaveLength(1);
    expect(again.groups[0]).toMatchObject({ key: id, name: 'Letting go' });
    expect(again.work.lines.map((l) => l.note).sort()).toEqual(['', 'Both let go.']);
    expect(again.work.gathered[id]).toEqual({ '2.47': [10, -20] });
    expect(localStorage.getItem(SKY_KEY)).toBeNull();
  });

  it('gets a later time with each change, so sync takes the newest', () => {
    const s = open();
    triangle(s);
    const first = getNetworks()[0].timestamp;
    s.change((w) => setNote(w, w.lines[0].id, 'A reason'));
    expect(getNetworks()[0].timestamp).toBeGreaterThan(first);
  });

  it('keeps verses, app links and card places added on the canvas', () => {
    const s = open();
    const id = triangle(s);
    const app = connections.find((c) => c.from === '2.47')!;
    const [n] = getNetworks();
    const edge = buildEdge(app, PREDEFINED_CONNECTION_TYPES);
    setNetworks([{
      ...n,
      timestamp: n.timestamp + 5,
      nodes: [
        ...n.nodes.map((x) => (x.id === '2.47' ? { ...x, position: { x: 5000, y: 5000 } } : x)),
        { id: app.to, type: 'verseNode', position: { x: 9000, y: 0 }, data: {} },
      ],
      edges: [...n.edges, edge],
    }]);
    expect(s.getState().canUndo).toBe(false);
    s.change((w) => addLine(w, line('2.47', '12.6')));
    const now = getNetworks()[0];
    expect(now.id).toBe(id);
    expect(now.edges.map((e) => e.id)).toContain(edge.id);
    expect(now.nodes.find((x) => x.id === app.to)?.position).toEqual({ x: 9000, y: 0 });
    expect(now.nodes.find((x) => x.id === '2.47')?.position).toEqual({ x: 5000, y: 5000 });
  });

  it('is deleted with its network, and undo brings both back', () => {
    const s = open();
    const id = triangle(s);
    s.change((w) => removeGroup(w, id));
    expect(getNetworks()).toEqual([]);
    s.undo();
    expect(getNetworks().map((n) => n.name)).toEqual(['Letting go']);
    expect(s.getState().groups[0].lines).toHaveLength(2);
  });
});

describe('other networks', () => {
  it('are never touched or shown', () => {
    const canvas = {
      id: 'c1', name: 'From the canvas', timestamp: 1, selectedVerseId: null, edges: [],
      nodes: [{ id: '1.1', type: 'verseNode', position: { x: 0, y: 0 }, data: {} }],
    };
    setNetworks([canvas]);
    const s = open();
    expect(s.getState().groups).toEqual([]);
    const id = triangle(s);
    s.change((w) => removeGroup(w, id));
    expect(getNetworks()).toEqual([canvas]);
  });
});

describe('what stays on this device', () => {
  it('is unnamed lines and moves, and they survive a reload', () => {
    const s = open();
    s.change((w) => addLine(w, line('2.47', '3.19')));
    s.change((w) => moveChapter(w, 6, [50, 60]));
    s.change((w) => moveStars(w, new Map([['2.47', [7, 8]]])));
    expect(getNetworks()).toEqual([]);
    const again = open().getState().work;
    expect(again.lines).toHaveLength(1);
    expect(again.chapters).toEqual({ 6: [50, 60] });
    expect(again.stars).toEqual({ '2.47': [7, 8] });
  });

  it('keeps verses placed by hand after the first line of a constellation is deleted', () => {
    localStorage.clear();
    const s = open();
    s.change((w) => addLine(addLine(w, line('1.1', '2.1')), line('2.1', '3.1')));
    s.change((w) => arrangeGroup(w, s.getState().groups[0].key, new Map([['1.1', [0, 0]], ['2.1', [90, 0]], ['3.1', [90, 80]]])));
    s.change((w) => removeLine(w, line('1.1', '2.1').id));
    const { work, groups } = open().getState();
    expect(work.gathered[groups[0].key]).toEqual({ '2.1': [90, 0], '3.1': [90, 80] });
  });

  it('leaves nothing behind when all is undone', () => {
    const s = open();
    s.change((w) => moveChapter(w, 6, [50, 60]));
    expect(localStorage.getItem(SKY_KEY)).not.toBeNull();
    s.undo();
    expect(localStorage.getItem(SKY_KEY)).toBeNull();
  });

  it('opens an empty sky when the saved text is damaged', () => {
    localStorage.setItem(SKY_KEY, '{"lines":[{"id":1},null],"chapters":{"2":["a"]}}');
    expect(open().getState().work).toMatchObject({ lines: [], chapters: {} });
    localStorage.setItem(SKY_KEY, 'not json');
    expect(open().getState().groups).toEqual([]);
  });
});
