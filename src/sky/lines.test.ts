import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chapters } from '../data/chapters.js';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { Painter } from './draw.js';
import { SkyEngine } from './engine.js';
import { along, crosses, Gaps, type Curve } from './lines.js';
import { digits } from './numbers.js';
import { createSkyStore } from './store.js';
import { paper } from './testPaper.js';

interface Word {
  text: string;
  box: [x: number, y: number, w: number, h: number];
}

/** Everything the engine draws in one frame: the words, and the lines strong enough to be in their way. */
describe('words and lines on the sky', () => {
  let engine: SkyEngine;
  let painter: Painter;
  let unmount: () => void;
  let words: Word[] = [];
  let lines: Curve[] = [];
  let forbidden: string[] = [];
  let path: Curve[] = [];
  let at: [number, number] = [0, 0];

  const g = paper((method, args, state) => {
    const n = args as number[];
    if (Number(state.shadowBlur ?? 0) > 0) forbidden.push('shadow');
    if (method === 'strokeText') forbidden.push(method);
    else if (method === 'beginPath') path = [];
    else if (method === 'moveTo') at = [n[0], n[1]];
    else if (method === 'quadraticCurveTo') path.push([at[0], at[1], n[0], n[1], n[2], n[3], n[2], n[3]]);
    else if (method === 'stroke') {
      const alpha = Number(/,([\d.]+)\)$/.exec(String(state.strokeStyle))?.[1] ?? 1);
      if (alpha > 0.2) lines.push(...path);
    } else if (method === 'fillText') {
      const text = String(args[0]);
      const size = Number(/([\d.]+)px/.exec(String(state.font))![1]);
      const w = g.measureText(text).width;
      words.push({ text, box: [n[1] + w / 2, n[2], w / 2 + 1, digits(size) / 2 + 1] });
    }
  });

  const open = (w: number, h: number) => {
    engine.resize(w, h);
    engine.whole(0);
    engine.x.set(engine.tx);
    engine.y.set(engine.ty);
  };
  /** As the engine draws, once everything has eased into place. `moving` is a frame with the sky under way. */
  const draw = (moving = false) => {
    const inside = engine as unknown as {
      paint: (...args: unknown[]) => void;
      easeLinks: (frames: number) => boolean;
      easeStars: (frames: number) => boolean;
    };
    for (let k = 0; !moving && k < 200 && (inside.easeLinks(2) || inside.easeStars(2)); k++);
    for (let k = 0; k < (moving ? 1 : 24); k++) {
      words = [];
      lines = [];
      engine.names.step(20, true);
      inside.paint(g, painter, 0, 1, !moving);
    }
  };
  const themes = new Set<string | undefined>();
  const numbers = () => words.filter(({ text }) => /^\d+\.\d+$/.test(text));
  const struck = (among = words) => among.filter(({ box }) => lines.some((q) => crosses(q, box))).map((w) => w.text);
  const star = (id: string) => engine.model.at.get(id)!;
  const join = (a: string, b: string, type: string) => {
    engine.openChoice(star(a), star(b));
    engine.preview(type);
    engine.draw();
    engine.hideMade();
    engine.born.clear();
  };

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => paper()) as never);
    vi.stubGlobal('requestAnimationFrame', () => 0);
    engine = new SkyEngine(createSkyStore());
    engine.setTypes(PREDEFINED_CONNECTION_TYPES);
    unmount = engine.mount(document.createElement('canvas'), { tip: null, ring: null, say: null });
    engine.calm = true;
    // Only the first makes the pictures of the night, which take a while.
    painter ??= new Painter(engine, g);
    Object.assign(painter, { sky: engine });
    engine.model.verses.forEach((v) => themes.add(v.theme));
    themes.delete(undefined);
    forbidden = [];
  });
  afterEach(() => {
    unmount();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ...chapters.map((c) => [c.number, 1440, 900] as const),
    ...[2, 12, 18].map((c) => [c, 375, 812] as const),
  ])('no line runs through a number of chapter %i at %i x %i', (chapter, w, h) => {
    open(w, h);
    engine.showChapter(chapter);
    draw();
    expect(numbers().length).toBeGreaterThanOrEqual(engine.model.chapters[chapter].stars.length);
    expect(lines.length).toBeGreaterThan(20);
    expect(struck()).toEqual([]);
  });

  it.each([null, 0.5, 0.7, 1, 1.9, 2.4])('nor through a number or title at zoom %d, or while zooming from there', (z) => {
    open(1440, 900);
    engine.showChapter(18);
    if (z === null) engine.whole(0);
    else engine.cam.view.z = z;
    draw();
    expect(numbers().length).toBeGreaterThan(10);
    if (z && z > 1.8) expect(words.filter((t) => themes.has(t.text)).length).toBeGreaterThan(20);
    expect(struck()).toEqual([]);
    for (let k = 0; k < 6; k++) {
      engine.cam.view.z *= k < 3 ? 1.06 : 0.9;
      draw(true);
      expect(struck()).toEqual([]);
    }
  });

  it('nor where the lines of an open verse light up, one kind is shown, or the reader drew their own', () => {
    open(1440, 900);
    join('2.47', '3.19', 'thematic');
    join('3.19', '18.66', 'goal');
    engine.nameGroup(engine.groups[0].group.key, 'Work');
    engine.showChapter(3);
    draw();
    expect(struck()).toEqual([]);
    engine.openVerse(star('3.19'));
    draw();
    expect(struck()).toEqual([]);
    engine.setLens({ of: 'kind', id: 'sequential' });
    engine.showChapter(2);
    draw();
    expect(struck()).toEqual([]);
    engine.setLens(null);
    engine.openGroup(engine.groups[0].group.key);
    // Its stars gather.
    engine.x.set(engine.tx);
    engine.y.set(engine.ty);
    draw();
    expect(numbers().length).toBeGreaterThanOrEqual(3);
    expect(struck()).toEqual([]);
  });

  it.each([2, 12, 18])('puts the numbers of chapter %i on a free side first, so that few lines have to stop', (chapter) => {
    vi.spyOn(Gaps.prototype, 'pieces').mockImplementation((q) => [q]);
    open(1440, 900);
    engine.showChapter(chapter);
    draw();
    expect(struck(numbers()).length).toBeLessThanOrEqual(2);
  });

  it("puts the name of the reader's constellation where no star is, and leaves it there while the sky moves", () => {
    open(1440, 900);
    join('2.47', '2.56', 'thematic');
    join('2.56', '2.62', 'goal');
    engine.nameGroup(engine.groups[0].group.key, 'Work without reward');
    engine.showChapter(2);
    draw();
    const name = () => words.find((w) => w.text.replace(/\u200a/g, '') === 'WORK WITHOUT REWARD')!.box;
    const [x, y, w, h] = name();
    const { cam, model } = engine;
    expect(model.verses.filter((_, i) => Math.abs(cam.sx(engine.x[i]) - x) < w && Math.abs(cam.sy(engine.y[i]) - y) < h)).toEqual([]);
    const from = cam.sx(engine.x[star('2.47')]) - x;
    cam.view.x += 40;
    draw(true);
    expect(cam.sx(engine.x[star('2.47')]) - name()[0]).toBeCloseTo(from, 5);
  });

  it('draws every word as plain letters: no edge, no shadow', () => {
    open(1440, 900);
    join('2.47', '2.56', 'thematic');
    engine.nameGroup(engine.groups[0].group.key, 'Kṛṣṇa');
    vi.spyOn(engine, 'hotChapter', 'get').mockReturnValue(2);
    draw();
    expect(words.some((w) => w.text === '72 verses')).toBe(true);
    expect(words.some((w) => w.text.replace(/\u200a/g, '') === 'KRSNA')).toBe(true);
    expect(words.some((w) => w.text === '2.47')).toBe(true);
    expect(forbidden).toEqual([]);
  });

  it('keeps every number at the same place beside its star while the sky moves', () => {
    open(1440, 900);
    engine.showChapter(18);
    draw();
    const spots = () => new Map((engine.names as unknown as { shown: { i: number; dx: number; dy: number }[] }).shown.map((n) => [n.i, [n.dx, n.dy]]));
    const before = spots();
    expect(before.size).toBeGreaterThan(70);
    for (let k = 0; k < 10; k++) {
      engine.cam.view.x += 9;
      engine.cam.view.z *= 1.01;
      draw(true);
      for (const [i, spot] of spots()) expect(spot).toEqual(before.get(i));
    }
  });
});

describe('a line that meets a word', () => {
  const straight: Curve = [0, 50, 100, 50, 200, 50, 200, 50];
  const bent: Curve = [0, 0, 100, 160, 200, 0, 200, 0];

  it('stops before it and goes on after it', () => {
    const [a, b, ...more] = new Gaps([[100, 50, 20, 8]], 400, 400).pieces(straight);
    expect(more).toEqual([]);
    expect([a[0], a[4], b[0], b[4]].map(Math.round)).toEqual([0, 80, 120, 200]);
  });

  it('follows its own bend on both sides', () => {
    const word = [100, 80, 24, 10] as const;
    const pieces = new Gaps([word], 400, 400).pieces(bent);
    expect(pieces).toHaveLength(2);
    expect(pieces.some((q) => crosses(q, [100, 80, 23.9, 9.9]))).toBe(false);
    for (const q of pieces) {
      const [x, y] = along(q, 0.5);
      // On the parabola of the whole line.
      expect(y).toBeCloseTo(320 * (x / 200) * (1 - x / 200), 5);
    }
  });

  it('is left whole when no word is near', () => {
    expect(new Gaps([[100, 90, 20, 8]], 400, 400).pieces(straight)).toEqual([straight]);
  });
});
