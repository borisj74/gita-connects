import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLUSTERS } from '../clusters.js';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { SkyEngine } from './engine.js';
import { skyModel } from './model.js';
import { createSkyStore } from './store.js';
import { paper } from './testPaper.js';
import { skyThemes, themeOf } from './themes.js';
import { addLine } from './work.js';

describe('the themes', () => {
  it('has the right number of verses and chapters in each', () => {
    expect(skyThemes.map((t) => [t.label, t.count, t.chapters.size])).toEqual([
      ["Arjuna's dilemma", 53, 4],
      ['Soul and self', 33, 7],
      ['Duty and action', 134, 12],
      ['Knowledge and realization', 93, 14],
      ['Meditation and mind', 110, 13],
      ["Kṛṣṇa's supremacy", 91, 11],
      ['Devotion and surrender', 79, 12],
      ['Cosmic vision', 24, 1],
      ['Modes of nature', 27, 9],
      ['Faith and character', 26, 8],
      ['Final liberation', 31, 9],
    ]);
    expect(skyThemes.map((t) => t.id)).toEqual(CLUSTERS.map((c) => c.id));
  });

  it('puts every verse in one theme, by its cluster and not by the name of its theme', () => {
    skyModel.verses.forEach((v, i) => {
      expect(skyThemes.filter((t) => t.stars[i]).map((t) => t.id)).toEqual([v.cluster]);
    });
    const own = skyModel.verses.filter((v) => v.theme !== themeOf(v.cluster!).label);
    expect(own).toHaveLength(37);
  });

  it('says in one short sentence what each is about', () => {
    for (const { about } of skyThemes) {
      expect(about).toMatch(/^[^.]+\.$/);
      expect(about.length).toBeLessThan(90);
    }
  });
});

describe('a theme on the sky', () => {
  const DUTY = { of: 'theme', id: 'duty-and-action' } as const;
  let engine: SkyEngine;
  let unmount: () => void;
  let still = false;
  const wait = (ms: number) => vi.advanceTimersByTime(ms);
  const star = (id: string) => engine.model.at.get(id)!;
  const start = (w = 1440, h = 900) => {
    engine = new SkyEngine(createSkyStore());
    engine.setTypes(PREDEFINED_CONNECTION_TYPES);
    unmount = engine.mount(document.createElement('canvas'), { tip: null, ring: null, say: document.createElement('p') });
    engine.resize(w, h);
    wait(200);
  };
  const isWhole = () => Math.abs(engine.cam.view.z / engine.cam.min - 1.25) < 0.02;
  const drawLines = () =>
    engine.store.change((w) => [['2.47', '3.19'], ['3.19', '12.8']].reduce(
      (all, [from, to]) => addLine(all, { id: `${from}-${to}`, from, to, type: 'goal', note: '', strength: 5, label: 'Goal' }), w));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
    localStorage.clear();
    still = false;
    vi.stubGlobal('matchMedia', () => ({ matches: still, addEventListener: () => {}, removeEventListener: () => {} }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(paper() as never);
  });
  afterEach(() => {
    unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is brighter and larger than the rest, which stays faintly visible', () => {
    start();
    engine.setLens(DUTY);
    wait(3000);
    const { stars, lines } = engine.theme!;
    stars.forEach((has, i) => {
      expect(engine.alpha[i]).toBeCloseTo(has ? 1 : 0.2, 1);
      expect(engine.warm[i]).toBeCloseTo(has ? 1 : 0, 1);
    });
    engine.model.links.forEach((k, n) => {
      expect(engine.linkAlpha[n]).toBeCloseTo(k.figure ? 0.14 : 0, 1);
      expect(engine.linkWarm[n] * engine.linkPart[n]).toBeCloseTo(lines[n], 1);
      if (k.figure) expect(engine.linkAlpha[n]).toBeGreaterThan(0.1);
      // Not in the color of a kind.
      expect(engine.linkColor[n]).toBeCloseTo(0, 1);
    });
  });

  it('is there at once with reduced motion, without a flight', () => {
    still = true;
    start();
    engine.showChapter(12);
    wait(100);
    engine.setLens(DUTY);
    wait(17);
    expect(engine.alpha[star('3.19')]).toBe(1);
    expect(engine.alpha[star('11.12')]).toBeCloseTo(0.2, 5);
    expect(isWhole()).toBe(true);
    engine.setLens(null);
    wait(17);
    expect(engine.alpha[star('11.12')]).toBeCloseTo(0.92, 5);
  });

  it('flies out to the whole sky from close by, on a phone from anywhere', () => {
    start();
    engine.showChapter(12);
    wait(2000);
    engine.setLens(DUTY);
    wait(2500);
    expect(isWhole()).toBe(true);
    unmount();
    start(390, 844);
    engine.cam.view.z = 0.5;
    engine.openVerse(star('2.47'));
    engine.setLens(DUTY);
    wait(2500);
    expect(isWhole()).toBe(true);
    // Nothing is left over it.
    expect([engine.ui.panel, engine.ui.explore]).toEqual([null, false]);
  });

  it('stays while a verse is opened or searched for, and lights that verse too', () => {
    start();
    engine.setLens(DUTY);
    engine.take('11.12');
    wait(3000);
    expect([engine.theme?.id, engine.selected]).toEqual(['duty-and-action', star('11.12')]);
    expect(engine.theme!.stars[star('11.12')]).toBe(0);
    expect(engine.alpha[star('11.12')]).toBeCloseTo(1, 1);
    expect(engine.ringOn(star('11.12'))).toBeGreaterThan(0.9);
  });

  it('steps aside while a line is drawn, and comes back', () => {
    start();
    engine.setLens(DUTY);
    engine.startLink(star('2.47'));
    expect(engine.theme).toBeNull();
    engine.openChoice(star('2.47'), star('18.66'));
    expect(engine.theme).toBeNull();
    engine.preview('goal');
    engine.draw();
    expect(engine.theme?.id).toBe('duty-and-action');
    // Picked meanwhile, it ends the search for a second verse.
    engine.startLink(star('2.47'));
    engine.setLens({ of: 'theme', id: 'soul-and-self' });
    expect([engine.ui.linkFrom, engine.theme?.id]).toEqual([null, 'soul-and-self']);
  });

  it('stays while a chapter is moved', () => {
    start();
    engine.setLens(DUTY);
    engine.setTool('move');
    engine.key(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    engine.key(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, altKey: true }));
    engine.keyUp(new KeyboardEvent('keyup', { key: 'Shift' }));
    expect(Object.keys(engine.store.getState().work.chapters)).toHaveLength(1);
    expect(engine.theme?.id).toBe('duty-and-action');
  });

  it('goes off when a constellation is opened, and picking one leaves the constellation', () => {
    start();
    drawLines();
    const { key } = engine.store.getState().groups[0];
    engine.setLens(DUTY);
    engine.openMine();
    expect(engine.theme?.id).toBe('duty-and-action');
    engine.openGroup(key);
    expect([engine.ui.lens, engine.ui.open]).toEqual([null, key]);
    engine.setLens(DUTY);
    wait(2500);
    expect([engine.theme?.id, engine.ui.open, engine.focus]).toEqual(['duty-and-action', null, null]);
    expect(isWhole()).toBe(true);
  });

  it('goes off when the walkthrough starts', () => {
    start();
    engine.setLens(DUTY);
    engine.startLesson();
    expect(engine.ui.lens).toBeNull();
  });
});
