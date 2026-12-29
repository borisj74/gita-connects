import { describe, it, expect } from 'vitest';
import {
  addLine, arrangeGroup, EMPTY_WORK, groupsOf, joining, moveChapter, moveStars, nameGroup, NAME_MAX, putBack,
  removeGroup, removeLine, setNote, type SkyWork,
} from './work.js';
import * as history from './history.js';

const line = (from: string, to: string, type = 'thematic') => ({
  id: `${from}>${to}:${type}`, from, to, type, note: '', strength: 5,
});
const draw = (work: SkyWork, ...pairs: [string, string][]) =>
  pairs.reduce((w, [a, b]) => addLine(w, line(a, b)), work);
const names = (work: SkyWork) => groupsOf(work).map((g) => [g.name, g.verses.length]);

describe('grouping', () => {
  it('joins verses that lines connect, and keeps the rest apart', () => {
    const w = draw(EMPTY_WORK, ['1.1', '2.1'], ['2.1', '3.1'], ['9.1', '9.2']);
    expect(groupsOf(w).map((g) => g.verses.length)).toEqual([3, 2]);
  });

  it('puts a new line into the constellation it touches', () => {
    let w = draw(EMPTY_WORK, ['1.1', '2.1'], ['2.1', '3.1']);
    w = nameGroup(w, groupsOf(w)[0].key, 'Duty', 'n1');
    w = draw(w, ['3.1', '4.1']);
    expect(names(w)).toEqual([['Duty', 4]]);
  });

  it('takes nameless lines along when a line reaches them', () => {
    let w = draw(EMPTY_WORK, ['1.1', '2.1'], ['2.1', '3.1']);
    w = nameGroup(w, groupsOf(w)[0].key, 'Duty', 'n1');
    w = draw(w, ['9.1', '9.2'], ['9.2', '3.1']);
    expect(names(w)).toEqual([['Duty', 5]]);
  });

  it('keeps the larger constellation when two with names join, and says so first', () => {
    let w = draw(EMPTY_WORK, ['1.1', '2.1'], ['2.1', '3.1'], ['9.1', '9.2'], ['9.2', '9.3'], ['9.3', '9.4']);
    w = nameGroup(w, groupsOf(w).find((g) => g.verses.includes('1.1'))!.key, 'Duty', 'n1');
    w = nameGroup(w, groupsOf(w).find((g) => g.verses.includes('9.1'))!.key, 'Devotion', 'n2');
    expect(joining(w, '1.1', '9.1')).toEqual({ keeps: 'Devotion', loses: 'Duty' });
    expect(joining(w, '1.1', '5.5')).toBeNull();
    w = draw(w, ['1.1', '9.1']);
    expect(names(w)).toEqual([['Devotion', 7]]);
  });

  it('splits when a line is cut, and the larger piece keeps the name', () => {
    let w = draw(EMPTY_WORK, ['1.1', '2.1'], ['2.1', '3.1'], ['3.1', '4.1'], ['4.1', '5.1'], ['2.1', '1.2']);
    w = nameGroup(w, groupsOf(w)[0].key, 'Duty', 'n1');
    w = removeLine(w, '3.1>4.1:thematic');
    expect(names(w)).toEqual([['Duty', 4], [null, 2]]);
  });

  it('forgets a constellation with its last line', () => {
    let w = draw(EMPTY_WORK, ['1.1', '2.1'], ['2.1', '3.1']);
    w = nameGroup(w, groupsOf(w)[0].key, 'Duty', 'n1');
    expect(removeGroup(w, 'n1').names).toEqual([]);
    w = removeLine(removeLine(w, '1.1>2.1:thematic'), '2.1>3.1:thematic');
    expect(w.lines).toEqual([]);
    expect(w.names).toEqual([]);
  });
});

describe('lines', () => {
  it('does not draw the same kind twice between two verses, either way round', () => {
    const w = draw(EMPTY_WORK, ['1.1', '2.1']);
    expect(addLine(w, line('2.1', '1.1'))).toBe(w);
    expect(addLine(w, line('1.1', '1.1'))).toBe(w);
    expect(addLine(w, line('2.1', '1.1', 'contrast')).lines).toHaveLength(2);
  });

  it('trims notes and names', () => {
    let w = draw(EMPTY_WORK, ['1.1', '2.1']);
    w = setNote(w, w.lines[0].id, '  why  ');
    expect(w.lines[0].note).toBe('why');
    expect(setNote(w, w.lines[0].id, 'why ')).toBe(w);
    const key = groupsOf(w)[0].key;
    expect(nameGroup(w, key, '   ', 'n')).toBe(w);
    expect(nameGroup(w, key, 'x'.repeat(200), 'n').names[0].name).toHaveLength(NAME_MAX);
  });
});

describe('moves', () => {
  it('are distances, and back at the start counts as never moved', () => {
    let w = moveChapter(EMPTY_WORK, 4, [120.04, -30]);
    expect(w.chapters).toEqual({ 4: [120, -30] });
    w = moveStars(w, new Map([['2.47', [5, 5]]]));
    expect(putBack(w)).toMatchObject({ chapters: {}, stars: {} });
    expect(moveChapter(w, 4, [0.01, 0]).chapters).toEqual({});
    expect(putBack(EMPTY_WORK)).toBe(EMPTY_WORK);
  });
});

describe('verses placed by hand', () => {
  const chain = () => draw(EMPTY_WORK, ['1.1', '2.1'], ['2.1', '3.1'], ['3.1', '4.1'], ['4.1', '5.1']);
  const placed = (w: SkyWork) =>
    arrangeGroup(w, groupsOf(w)[0].key, new Map(groupsOf(w)[0].verses.map((v, k) => [v, [k * 100, k * 10] as const])));

  it('keep their place when the earliest line goes, though the constellation gets another key', () => {
    const before = placed(chain());
    const after = removeLine(before, '1.1>2.1:thematic');
    const [g] = groupsOf(after);
    expect(g.key).not.toBe(groupsOf(before)[0].key);
    expect(after.gathered).toEqual({ [g.key]: { '2.1': [100, 10], '3.1': [200, 20], '4.1': [300, 30], '5.1': [400, 40] } });
  });

  it('keep it in both pieces when a line in the middle goes, with or without a name', () => {
    for (const named of [false, true]) {
      let w = placed(chain());
      if (named) w = nameGroup(w, groupsOf(w)[0].key, 'Duty', 'n1');
      w = removeLine(w, '2.1>3.1:thematic');
      const places = groupsOf(w).map((g) => g.verses.map((v) => w.gathered[g.key][v]));
      expect(places).toContainEqual([[0, 0], [100, 10]]);
      expect(places).toContainEqual([[200, 20], [300, 30], [400, 40]]);
    }
  });

  it('are forgotten with their last line', () => {
    const w = placed(draw(EMPTY_WORK, ['1.1', '2.1']));
    expect(removeLine(w, '1.1>2.1:thematic').gathered).toEqual({});
  });
});

describe('undo', () => {
  it('covers lines, notes, names and moves, one step each', () => {
    let h = history.begin(EMPTY_WORK);
    const steps: ((w: SkyWork) => SkyWork)[] = [
      (w) => draw(w, ['1.1', '2.1']),
      (w) => draw(w, ['2.1', '3.1']),
      (w) => setNote(w, w.lines[0].id, 'why'),
      (w) => nameGroup(w, groupsOf(w)[0].key, 'Duty', 'n1'),
      (w) => moveChapter(w, 2, [40, 40]),
      (w) => moveStars(w, new Map([['2.1', [9, 0]]])),
    ];
    const seen = [h.now];
    for (const s of steps) {
      h = history.change(h, s(h.now));
      seen.push(h.now);
    }
    for (let i = steps.length - 1; i >= 0; i--) {
      h = history.undo(h);
      expect(h.now).toBe(seen[i]);
    }
    expect(history.undo(h)).toBe(h);
    for (let i = 1; i <= steps.length; i++) {
      h = history.redo(h);
      expect(h.now).toBe(seen[i]);
    }
    expect(history.redo(h)).toBe(h);
  });

  it('drops redo after a new change, and ignores a change that did nothing', () => {
    let h = history.change(history.begin(1), 2);
    expect(history.change(h, 2)).toBe(h);
    h = history.change(history.undo(h), 5);
    expect(h.future).toEqual([]);
    expect(history.undo(h).now).toBe(1);
  });
});
