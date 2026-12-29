import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { getNetworks } from '../networksStore.js';
import { SkyEngine } from './engine.js';
import { createSkyStore } from './store.js';

const press = (engine: SkyEngine, ...keys: string[]) =>
  keys.map((key) => engine.key(new KeyboardEvent('keydown', { key })));

describe('the sky from the keyboard', () => {
  let engine: SkyEngine;
  let unmount: () => void;
  const star = (id: string) => engine.model.at.get(id)!;
  const lines = () => engine.store.getState().work.lines;

  beforeEach(() => {
    localStorage.clear();
    engine = new SkyEngine(createSkyStore());
    engine.setTypes(PREDEFINED_CONNECTION_TYPES);
    // Nothing is drawn here: jsdom has no canvas.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    unmount = engine.mount(document.createElement('canvas'), { tip: null, ring: null, lesson: null, say: null });
    engine.resize(1440, 900);
  });
  afterEach(() => {
    unmount();
    vi.restoreAllMocks();
  });

  it('joins two verses with C, arrows and Enter', () => {
    engine.openVerse(star('2.47'));
    press(engine, 'c', 'ArrowRight', 'Enter');
    const { choice } = engine.ui;
    expect(choice?.from).toBe(star('2.47'));
    expect(choice?.to).not.toBe(star('2.47'));
    press(engine, 'ArrowRight', 'Enter');
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toMatchObject({ from: '2.47', type: PREDEFINED_CONNECTION_TYPES[0].id, strength: 5, note: '' });
    expect(engine.ui.made).toBe(lines()[0].id);
  });

  it('does not draw the same kind twice between two verses', () => {
    const draw = (type: string) => {
      engine.openChoice(star('2.47'), star('3.19'));
      engine.preview(type);
      engine.draw();
      engine.closeChoice();
    };
    draw('thematic');
    draw('thematic');
    expect(lines()).toHaveLength(1);
    draw('contrast');
    expect(lines()).toHaveLength(2);
  });

  it('swaps the direction of a line before it is drawn', () => {
    engine.openChoice(star('2.47'), star('3.19'));
    engine.swap();
    engine.preview('sequential');
    engine.draw();
    expect(lines()[0]).toMatchObject({ from: '3.19', to: '2.47' });
  });

  it('keeps nothing when the choice is left with Escape', () => {
    engine.openChoice(star('2.47'), star('3.19'));
    press(engine, 'Escape');
    expect(engine.ui.choice).toBeNull();
    expect(lines()).toHaveLength(0);
  });

  it('moves a star with Shift and the arrows as one step for undo', () => {
    engine.openVerse(star('2.47'));
    engine.setTool('move');
    const shift = (type: string) => new KeyboardEvent(type, { key: 'ArrowRight', shiftKey: true });
    engine.key(shift('keydown'));
    engine.key(shift('keydown'));
    engine.keyUp(shift('keyup'));
    expect(engine.store.getState().work.stars).toEqual({ '2.47': [24, 0] });
    engine.undo();
    expect(engine.store.getState().work.stars).toEqual({});
  });

  it('opens a constellation, and names it into the saved networks', () => {
    for (const [a, b] of [['2.47', '2.48'], ['2.48', '3.19']]) {
      engine.openChoice(star(a), star(b));
      engine.preview('thematic');
      engine.draw();
    }
    const [{ group }] = engine.groups;
    engine.openGroup(group.key);
    engine.nameGroup(group.key, 'Work without reward');
    expect(engine.ui.open).toBe(getNetworks()[0].id);
    expect(getNetworks()[0].name).toBe('Work without reward');
    // Undoing the last line's name leaves the constellation open; undoing its lines closes it.
    engine.undo();
    expect(engine.ui.open).toBe(engine.groups[0].group.key);
    engine.undo();
    engine.undo();
    expect(engine.ui.open).toBeNull();
  });
});
