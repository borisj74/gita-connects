import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { Painter } from './draw.js';
import { SkyEngine, type Lens } from './engine.js';
import { skyModel } from './model.js';
import { createSkyStore } from './store.js';
import { paper } from './testPaper.js';
import { skyWords, wordOf } from './words.js';

const word = (id: string): Lens => ({ of: 'word', id });

describe('lighting up', () => {
  let engine: SkyEngine;
  let unmount: () => void;
  let still = false;
  let drawn = 0;
  const wait = (ms: number) => vi.advanceTimersByTime(ms);
  const star = (id: string) => engine.model.at.get(id)!;
  const lit = (id: string) => [...wordOf(id).stars.keys()].filter((i) => wordOf(id).stars[i]);
  const lines = (id: string) => engine.model.links.map((_, n) => n).filter((n) => wordOf(id).lines[n]);
  /** How much of each line between two lit verses shows. */
  const shown = (n: number) => engine.linkWarm[n] * engine.linkPart[n];
  const bright = () =>
    [engine.alpha, engine.glow, engine.warm, engine.linkAlpha, engine.linkWarm.map((_, n) => shown(n))].map((a) => a.slice());
  /** The largest step any of these took since `before`. */
  const jump = (before: Float32Array[]) =>
    Math.max(...bright().map((now, k) => now.reduce((most, v, i) => Math.max(most, Math.abs(v - before[k][i])), 0)));
  /** Call `look` after every frame, for this long. */
  const watch = (ms: number, look: (t: number) => void) => {
    for (let t = 16; t <= ms; t += 16) {
      wait(16);
      look(t);
    }
  };

  const start = () => {
    engine = new SkyEngine(createSkyStore());
    engine.setTypes(PREDEFINED_CONNECTION_TYPES);
    unmount = engine.mount(document.createElement('canvas'), { tip: null, ring: null, say: null });
    engine.resize(1440, 900);
    wait(2000);
    drawn = 0;
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
    localStorage.clear();
    localStorage.setItem('gita-connects-sky-lesson-seen', '1');
    still = false;
    vi.stubGlobal('matchMedia', () => ({ matches: still, addEventListener: () => {}, removeEventListener: () => {} }));
    // The night is painted once in every full drawing.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      paper((method, args) => void (method === 'fillRect' && args[2] === 1440 && drawn++)) as never);
    start();
  });
  afterEach(() => {
    unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps stars in reading order', () => {
    const place = (id: string) => {
      const [c, v] = id.split('.');
      return Number(c) * 1000 + parseInt(v);
    };
    const places = skyModel.verses.map((v) => place(v.id));
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it('draws a line from the earlier verse to the later one, whichever way round it is kept', () => {
    // The two directions there are: every line is alone on the paper, half drawn, with no word in its way.
    for (const back of [false, true]) {
      const n = engine.model.links.findIndex((k) => k.i > k.j === back && !k.figure);
      const { i, j } = engine.model.links[n];
      const ends: [number, number][] = [];
      const painter = new Painter(engine, paper((method, args) => {
        const v = args as number[];
        if (method === 'moveTo') ends.push([v[0], v[1]]);
        else if (method === 'quadraticCurveTo') ends.push([v[2], v[3]]);
      }));
      engine.linkAlpha.fill(0);
      engine.linkWarm.fill(0)[n] = 1;
      engine.linkPart[n] = 0.3;
      painter.appLines();
      expect(ends).toHaveLength(2);
      const far = (s: number) => Math.min(...ends.map(([x, y]) => Math.hypot(x - engine.cam.sx(engine.x[s]), y - engine.cam.sy(engine.y[s]))));
      expect(far(Math.min(i, j))).toBeLessThan(12);
      expect(far(Math.max(i, j))).toBeGreaterThan(far(Math.min(i, j)) * 2);
    }
  });

  it.each(['karma', 'buddhi', 'dhyāna'])('lights the verses of %s one after another in reading order, within 0.7 seconds', (id) => {
    const stars = lit(id);
    const began = new Map<number, number>();
    const full = new Map<number, number>();
    const lineBegan = new Map<number, number>();
    engine.setLens(word(id));
    let dimmed = 0;
    watch(720, (t) => {
      for (const i of stars) {
        if (engine.warm[i] > 0 && !began.has(i)) began.set(i, t);
        if (engine.warm[i] === 1 && !full.has(i)) full.set(i, t);
      }
      for (const n of lines(id)) if (shown(n) > 0 && !lineBegan.has(n)) lineBegan.set(n, t);
      if (!dimmed && engine.alpha[star('1.1')] < 0.201) dimmed = t;
    });
    expect(dimmed).toBeLessThanOrEqual(232);
    const starts = stars.map((i) => began.get(i)!);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(new Set(starts).size).toBeGreaterThan(Math.min(8, stars.length - 1));
    expect(Math.max(...starts)).toBeLessThanOrEqual(400);
    // A line waits for both its verses.
    for (const n of lines(id)) {
      const { i, j } = engine.model.links[n];
      expect(lineBegan.get(n)).toBeGreaterThanOrEqual(Math.max(full.get(i)!, full.get(j)!));
      expect(shown(n)).toBe(1);
    }
    expect(stars.every((i) => engine.warm[i] === 1 && engine.alpha[i] === 1)).toBe(true);
    // Then nothing is drawn any more.
    wait(100);
    expect(engine.lighting).toBeNull();
    drawn = 0;
    wait(1500);
    expect(drawn).toBe(0);
  });

  it('never gets brighter than it ends, and never makes a star grow', () => {
    engine.setLens(word('karma'));
    const last = bright();
    watch(720, () => {
      for (const i of lit('karma')) {
        expect(engine.warm[i]).toBeGreaterThanOrEqual(last[2][i]);
        expect(engine.warm[i]).toBeLessThanOrEqual(1);
        // A star's size follows its glow.
        expect(engine.glow[i]).toBe(0);
        last[2][i] = engine.warm[i];
      }
    });
  });

  it.each([100, 250, 400, 600])('goes on from the brightness of each star when the word changes after %i ms', (ms) => {
    engine.setLens(word('karma'));
    wait(ms);
    const before = bright();
    const both = lit('karma').filter((i) => wordOf('buddhi').stars[i]);
    const had = both.map((i) => engine.warm[i]);
    engine.setLens(word('buddhi'));
    wait(16);
    expect(jump(before)).toBeLessThan(0.05);
    watch(720, () => both.forEach((i, k) => {
      expect(engine.warm[i]).toBeGreaterThanOrEqual(had[k]);
      had[k] = engine.warm[i];
    }));
    engine.warm.forEach((w, i) => expect(w).toBe(wordOf('buddhi').stars[i]));
    engine.model.links.forEach((_, n) => expect(shown(n)).toBe(wordOf('buddhi').lines[n]));
  });

  it('moves in small steps, whatever is chosen, pointed at or cleared on the way', () => {
    const steps: (() => void)[] = [
      () => engine.setLens(word('karma')),
      () => engine.peekLens(word('buddhi')),
      () => engine.peekLens({ of: 'theme', id: 'duty-and-action' }),
      () => engine.peekLens(null),
      () => engine.setLens(null),
      () => engine.setLens(word('yoga')),
      () => engine.setLens(null),
    ];
    for (const step of steps) {
      step();
      watch(144, () => {
        const before = bright();
        wait(16);
        expect(jump(before)).toBeLessThan(0.2);
      });
    }
  });

  const theme: Lens = { of: 'theme', id: 'duty-and-action' };

  it.each([['a word', word('karma')], ['a theme', theme]])('only previews %s while its row is pointed at, and a click brings it to full in order', (_, lens) => {
    engine.peekLens(lens);
    wait(128);
    const { stars, lines: between } = engine.lit!;
    const verses = [...stars.keys()].filter((i) => stars[i]);
    const now = verses.map((i) => engine.warm[i]);
    expect(now[0]).toBeGreaterThan(0.1);
    expect(new Set(now).size).toBe(1);
    wait(160);
    const preview = () => {
      engine.warm.forEach((w, i) => expect(w).toBeCloseTo(stars[i] ? 0.6 : 0, 5));
      engine.model.links.forEach((_, n) => expect(shown(n)).toBe(0));
      expect(engine.alpha[engine.lit!.stars.indexOf(0)]).toBeCloseTo(0.2, 5);
    };
    preview();
    wait(1000);
    preview();
    const before = bright();
    engine.setLens(lens);
    wait(16);
    expect(jump(before)).toBeLessThan(0.05);
    const began = new Map<number, number>();
    watch(720, (t) => {
      for (const i of verses) {
        expect(engine.warm[i]).toBeGreaterThan(0.599);
        if (engine.warm[i] > 0.601 && !began.has(i)) began.set(i, t);
      }
    });
    const starts = verses.map((i) => began.get(i)!);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(new Set(starts).size).toBeGreaterThan(8);
    engine.warm.forEach((w, i) => expect(w).toBe(stars[i]));
    engine.model.links.forEach((_, n) => expect(shown(n)).toBe(between[n]));
  });

  it('fades a preview out softly when the pointer moves away', () => {
    engine.peekLens(word('karma'));
    wait(400);
    engine.peekLens(null);
    const one = lit('karma')[0];
    wait(128);
    expect(engine.warm[one]).toBeGreaterThan(0.1);
    expect(engine.warm[one]).toBeLessThan(0.5);
    wait(160);
    expect(Math.max(...engine.warm)).toBe(0);
  });

  it('goes back to the chosen word after a preview of another, and keeps it full under the pointer', () => {
    engine.setLens(word('karma'));
    wait(800);
    engine.peekLens(word('buddhi'));
    wait(400);
    expect(lines('karma').every((n) => shown(n) === 0)).toBe(true);
    engine.peekLens(word('karma'));
    wait(300);
    const full = () => {
      engine.warm.forEach((w, i) => expect(w).toBe(wordOf('karma').stars[i]));
      expect(lines('karma').every((n) => shown(n) === 1)).toBe(true);
    };
    full();
    engine.peekLens(null);
    wait(16);
    full();
  });

  it('fades everything back when the word is cleared', () => {
    engine.setLens(word('karma'));
    wait(800);
    engine.setLens(null);
    wait(128);
    expect(engine.warm[lit('karma')[0]]).toBeGreaterThan(0.2);
    expect(engine.warm[lit('karma')[0]]).toBeLessThan(0.8);
    wait(160);
    expect(Math.max(...engine.warm, ...engine.linkWarm)).toBe(0);
    engine.alpha.forEach((a) => expect(a).toBeCloseTo(0.92, 5));
  });

  it('shows the result at once with reduced motion', () => {
    unmount();
    still = true;
    start();
    const same = (id: string | null) => {
      engine.warm.forEach((w, i) => expect(w).toBe(id ? wordOf(id).stars[i] : 0));
      engine.model.links.forEach((_, n) => expect(shown(n)).toBe(id ? wordOf(id).lines[n] : 0));
      expect(engine.alpha[star('1.1')]).toBeCloseTo(id ? 0.2 : 0.92, 5);
      expect(engine.lighting).toBeNull();
    };
    for (const id of ['karma', 'buddhi', null]) {
      engine.setLens(id ? word(id) : null);
      wait(17);
      same(id);
    }
    engine.peekLens(word('karma'));
    wait(17);
    engine.warm.forEach((w, i) => expect(w).toBeCloseTo(wordOf('karma').stars[i] * 0.6, 5));
    engine.setLens(word('karma'));
    engine.peekLens(null);
    wait(17);
    same('karma');
  });

  it('has no word with more verses than karma', () => {
    expect(Math.max(...skyWords().map((w) => w.count))).toBe(wordOf('karma').count);
  });
});
