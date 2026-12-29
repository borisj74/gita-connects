import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { getNetworks } from '../networksStore.js';
import { LESSON_VERSE, SkyEngine } from './engine.js';
import { SKY_LESSON_KEY } from './keys.js';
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
    unmount = engine.mount(document.createElement('canvas'), { tip: null, ring: null, say: null });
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

  describe('the walkthrough', () => {
    const showCard = () =>
      engine.setLayout({
        panelWidth: 0, sheetHeight: 0, cardHeight: 0, cardSide: 0, madeHeight: 0,
        covers: [[550, 709, 340, 107]], panels: [], lesson: [550, 709, 340, 107],
      });
    beforeEach(() => {
      engine.calm = true;
      engine.startLesson();
      showCard();
    });

    it('brings its verse into view above the card, and remembers it was shown', () => {
      const i = star(LESSON_VERSE);
      expect(engine.taught).toBe(i);
      expect(engine.cam.sy(engine.y[i])).toBeLessThan(709);
      expect(engine.cam.sy(engine.y[i])).toBeGreaterThan(64);
      expect(localStorage.getItem(SKY_LESSON_KEY)).not.toBeNull();
    });

    it('leaves the view where it is when closed', () => {
      const before = { ...engine.cam.view };
      engine.closeLesson();
      expect(engine.ui.lesson).toBeNull();
      expect(engine.cam.view).toEqual(before);
    });

    it('makes way for a verse, the choice card and the note card, one card at a time', () => {
      engine.openVerse(star('3.19'), true);
      expect(engine.lessonShown).toBe(false);
      press(engine, 'Escape');
      expect(engine.lessonShown).toBe(true);
      engine.openChoice(star(LESSON_VERSE), star('3.19'));
      expect(engine.lessonShown).toBe(false);
      engine.preview(PREDEFINED_CONNECTION_TYPES[0].id);
      engine.draw();
      expect(engine.ui.lesson).toBe(2);
      expect(engine.ui.made).not.toBeNull();
      expect(engine.lessonShown).toBe(false);
      engine.hideMade();
      expect(engine.lessonShown).toBe(true);
    });

    it('brings a name into reach for the second step, also when its card appears while the hand is down', () => {
      const canvas = document.createElement('canvas');
      unmount();
      unmount = engine.mount(canvas, { tip: null, ring: null, say: null });
      engine.calm = true;
      engine.openChoice(star(LESSON_VERSE), star('3.19'));
      engine.preview(PREDEFINED_CONNECTION_TYPES[0].id);
      engine.draw();
      const fire = (type: string, x: number, buttons: number) =>
        canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 400, buttons }));
      engine.holdSpace(true);
      fire('pointerdown', 700, 1);
      fire('pointermove', 760, 1);
      showCard();
      const held = { ...engine.cam.view };
      fire('pointerup', 760, 0);
      expect(engine.ui.lesson).toBe(2);
      expect(engine.cam.view).not.toEqual(held);
    });

    it('stays on the first step when no line is drawn', () => {
      engine.openChoice(star(LESSON_VERSE), star('3.19'));
      engine.closeChoice();
      expect(engine.ui.lesson).toBe(1);
      expect(engine.lessonShown).toBe(true);
    });
  });
});
