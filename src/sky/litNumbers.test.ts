import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { SkyEngine, type Lens } from './engine.js';
import { createSkyStore } from './store.js';
import { paper } from './testPaper.js';

type Box = { text: string; x: number; y: number; w: number; h: number };

/** What the page's own controls cover at each size, as measured in a browser. */
const controls = (w: number, h: number): [number, number, number, number][] =>
  w < 700
    ? [[0, 0, w, 60], [12, h - 66, 54, 54], [w / 2 - 78, h - 66, 156, 54], [w - 66, h - 66, 54, 54]]
    : [[0, 0, 180, 68], [w / 2 - 190, 12, 380, 44], [w - 408, 12, 392, 44], [16, h - 70, 153, 54], [w / 2 - 112, h - 70, 224, 54], [w - 166, h - 70, 150, 54]];

const BUDDHI: Lens = { of: 'word', id: 'buddhi' };
const KARMA: Lens = { of: 'word', id: 'karma' };
const DUTY: Lens = { of: 'theme', id: 'duty-and-action' };
const cases = [[1440, 900], [390, 844]].flatMap(([w, h]) =>
  ([['buddhi', BUDDHI], ['karma', KARMA], ['a theme', DUTY]] as const).map(([name, lens]) => [name, w, h, lens] as const));

describe('numbers while a word or theme is on', () => {
  let engine: SkyEngine;
  let unmount: () => void;
  let words: Box[] = [];
  const wait = (ms: number) => vi.advanceTimersByTime(ms);
  const star = (id: string) => engine.model.at.get(id)!;
  const inside = () => engine as unknown as { hover: number | null; keyAt: number | null };
  const point = (i: number | null) => {
    inside().hover = i;
    engine.wake();
  };
  const ids = () => words.map((b) => b.text).filter((t) => /^\d+\.\d+/.test(t));
  const settle = (ms = 1200) => {
    wait(ms);
    words = [];
    engine.wake();
    wait(17);
  };
  const g = paper((method, args, state) => {
    if (method !== 'fillText' || Number(state.globalAlpha) < 0.05) return;
    const [text, x, y] = args as [string, number, number];
    const size = Number(/([\d.]+)px/.exec(String(state.font))![1]);
    words.push({ text, x, y, w: g.measureText(text).width, h: size * 0.86 });
  });
  const start = (w: number, h: number) => {
    engine = new SkyEngine(createSkyStore());
    engine.setTypes(PREDEFINED_CONNECTION_TYPES);
    unmount = engine.mount(document.createElement('canvas'), { tip: null, ring: null, say: null });
    engine.setLayout({ panelWidth: 0, sheetHeight: 0, cardHeight: 0, cardSide: 0, madeHeight: 0, covers: controls(w, h), panels: [], lesson: null });
    engine.resize(w, h);
    settle(2500);
  };
  const touching = () => words.flatMap((a, k) => words.slice(k + 1).flatMap((b) =>
    a.x < b.x + b.w && b.x < a.x + a.w && Math.abs(a.y - b.y) < (a.h + b.h) / 2 && (/^\d+\.\d/.test(a.text) || /^\d+\.\d/.test(b.text))
      ? [`${a.text} on ${b.text}`] : []));

  /** Numbers that stand on a star that is lit or linked, or nearer to it than to their own. */
  const mistaken = (stars: number[]) => words.filter((b) => /^\d+\.\d/.test(b.text)).flatMap((b) => {
    const far = (i: number) => Math.hypot(
      Math.max(0, Math.abs(engine.cam.sx(engine.x[i]) - b.x - b.w / 2) - b.w / 2),
      Math.max(0, Math.abs(engine.cam.sy(engine.y[i]) - b.y) - b.h / 2));
    const own = star(b.text);
    return stars.filter((i) => i !== own && (far(i) === 0 || far(i) + 1 < far(own))).map((i) => `${b.text} by ${engine.model.verses[i].id}`);
  });
  const litStars = () => [...engine.lit!.stars.keys()].filter((i) => engine.lit!.stars[i]);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
    localStorage.clear();
    localStorage.setItem('gita-connects-sky-lesson-seen', '1');
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(g as never);
  });
  afterEach(() => {
    unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(cases)('are only on lit verses, and touch nothing: %s at %i x %i', (_, w, h, lens) => {
    start(w, h);
    engine.setLens(lens);
    settle(2500);
    const { stars, count } = engine.lit!;
    const far = ids();
    expect(far.filter((id) => !stars[star(id)])).toEqual([]);
    expect(touching()).toEqual([]);
    expect(mistaken(litStars())).toEqual([]);
    expect(far.length).toBeGreaterThan(w > 700 ? count * 0.6 : count * 0.3);
    // Closer in, more of those in the window have theirs.
    const share = () => {
      const seen = [...stars.keys()].filter((i) => {
        const [x, y] = [engine.cam.sx(engine.x[i]), engine.cam.sy(engine.y[i])];
        return stars[i] && x > 30 && x < w - 30 && y > 70 && y < h - 80;
      });
      return seen.filter((i) => engine.names.numbered.has(i)).length / seen.length;
    };
    const before = share();
    engine.showChapter(3);
    settle(2500);
    expect(ids().filter((id) => !stars[star(id)])).toEqual([]);
    expect(touching()).toEqual([]);
    expect(share()).toBeGreaterThanOrEqual(before);
    expect(share()).toBeGreaterThan(0.8);
  });

  it('wait for the click while a row is pointed at, and then come in with their verses', () => {
    start(1440, 900);
    expect(ids()).toContain('18.66');
    inside().keyAt = star('2.20');
    engine.peekLens(BUDDHI);
    settle();
    expect(ids()).toEqual([]);
    inside().keyAt = null;
    engine.setLens(BUDDHI);
    engine.peekLens(null);
    wait(130);
    // The first verses are on their way, and the last haven't begun.
    const { lighting, lit, names } = engine;
    const shown = [...names.numbered].sort((a, b) => a - b);
    expect(shown.every((i) => lit!.stars[i])).toBe(true);
    expect(lighting!.shareOf(shown[0])).toBeGreaterThan(0.1);
    expect(lighting!.shareOf(shown.at(-1)!)).toBe(0);
    settle();
    expect(ids().length).toBe(names.numbered.size);
  });

  it.each([['a verse without the word', '18.66'], ['a verse with it', '2.39']])('show for %s while it is pointed at, with its lines and their ends', (_, id) => {
    start(1440, 900);
    engine.setLens(BUDDHI);
    settle();
    const places = () => new Map(words.filter((b) => /^\d+\.\d/.test(b.text)).map((b) => [b.text, `${b.x.toFixed(2)},${b.y.toFixed(2)}`]));
    const before = places();
    const i = star(id);
    point(i);
    settle();
    const now = places();
    expect(now.has(id)).toBe(true);
    const ends = engine.linkedTo(i).map((k) => engine.model.verses[k].id);
    expect(ends.length).toBeGreaterThan(0);
    expect(ends.filter((e) => !now.has(e))).toEqual([]);
    expect(mistaken([i, ...engine.linkedTo(i)]).filter((m) => m.startsWith('12.'))).toEqual([]);
    // The others stay where they are.
    now.forEach((at, t) => before.has(t) && expect([t, at]).toEqual([t, before.get(t)]));
    expect(touching()).toEqual([]);
    engine.model.links.forEach((k, n) => {
      const mine = k.i === i || k.j === i;
      expect(engine.linkColor[n]).toBeCloseTo(mine ? 1 : 0, 1);
      if (mine) expect(engine.linkAlpha[n]).toBeCloseTo(0.6, 1);
    });
    point(null);
    settle();
    expect(places()).toEqual(before);
    expect(Math.max(...engine.linkColor)).toBeLessThan(0.02);
  });

  it('are as they were once nothing is lit', () => {
    start(1440, 900);
    const before = ids().sort();
    engine.setLens(BUDDHI);
    settle();
    expect(ids().sort()).not.toEqual(before);
    engine.setLens(null);
    settle();
    expect(ids().sort()).toEqual(before);
  });
});
