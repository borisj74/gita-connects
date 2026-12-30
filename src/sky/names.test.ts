import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chapters } from '../data/chapters.js';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { SkyEngine, type SkyLayout } from './engine.js';
import { digits, placeNumbers, spotAt } from './numbers.js';
import { createSkyStore } from './store.js';
import { paper } from './testPaper.js';

type Rect = [number, number, number, number];

/** What the page's own controls cover at each size, as measured in a browser. */
const controls = (w: number, h: number): Rect[] =>
  w < 700
    ? [[0, 0, w, 60], [12, h - 66, 54, 54], [w / 2 - 78, h - 66, 156, 54], [w - 66, h - 66, 54, 54]]
    : [
        [0, 0, 180, 68], [w / 2 - 190, 12, 380, 44], [w - 408, 12, 392, 44],
        [16, h - 70, 153, 54], [w / 2 - 112, h - 70, 224, 54], [w - 166, h - 70, 150, 54],
      ];

describe('labels on the sky', () => {
  let engine: SkyEngine;
  let unmount: () => void;
  const g = paper();

  const open = (w: number, h: number) => {
    engine = new SkyEngine(createSkyStore());
    engine.setTypes(PREDEFINED_CONNECTION_TYPES);
    unmount = engine.mount(document.createElement('canvas'), { tip: null, ring: null, say: null });
    engine.calm = true;
    const layout: SkyLayout = {
      panelWidth: 0, sheetHeight: 0, cardHeight: 0, cardSide: 0, madeHeight: 0,
      covers: controls(w, h), panels: [], lesson: null,
    };
    engine.setLayout(layout);
    engine.resize(w, h);
    engine.whole(0);
    // On a tall window the stars start at their wide places and are moved here.
    engine.x.set(engine.tx);
    engine.y.set(engine.ty);
  };
  const draw = () => {
    // Chapters are worked out one per frame.
    for (let n = 0; n < 20; n++) {
      engine.names.lay(g, true);
      engine.names.paint(g);
    }
  };
  const labelled = () =>
    new Set(engine.names.tags.flatMap((t) => ('chapter' in t.target ? [t.target.chapter] : [])));
  const missing = (chapter: number) =>
    engine.model.chapters[chapter].stars.filter((i) => !engine.names.numbered.has(i)).map((i) => engine.model.verses[i].id);

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });
  afterEach(() => {
    unmount();
    vi.restoreAllMocks();
  });

  it.each([[1440, 900], [1024, 768], [375, 812]])('names or numbers all 18 chapters on the whole sky at %i x %i', (w, h) => {
    open(w, h);
    draw();
    expect(labelled().size).toBe(18);
    // Also at the furthest zoom there is.
    engine.cam.view.z = engine.cam.min;
    draw();
    expect(labelled().size).toBe(18);
  });

  it.each([[1440, 900], [1280, 720], [1100, 800], [1920, 1080]])('has room for all 18 names in full on the whole sky at %i x %i', (w, h) => {
    open(w, h);
    draw();
    const names = engine.names.tags.filter((t) => 'chapter' in t.target && t.w > 40);
    expect(names).toHaveLength(18);
    // The sky stands in the middle, with nothing kept free at the left.
    expect(engine.cam.sx(engine.cam.box.x)).toBeCloseTo(w / 2, 5);
  });

  it('keeps names clear of the open panel of kinds, and the sky where it is', () => {
    open(1440, 900);
    draw();
    const view = { ...engine.cam.view };
    const panel: Rect = [16, 309, 272, 514];
    const under = () =>
      engine.names.tags.filter((t) => t.x < panel[0] + panel[2] && t.x + t.w > panel[0] && t.y < panel[1] + panel[3] && t.y + t.h > panel[1]);
    expect(under().length).toBeGreaterThan(0);
    engine.showExplore(true);
    engine.setLayout({
      panelWidth: 0, sheetHeight: 0, cardHeight: 0, cardSide: 0, madeHeight: 0,
      covers: [...controls(1440, 900), panel], panels: [panel], lesson: null,
    });
    draw();
    expect(under()).toEqual([]);
    expect(engine.cam.view).toEqual(view);
  });

  it('turns every name into its number together once names get too small', () => {
    open(1440, 900);
    const whole = engine.cam.view.z;
    draw();
    expect(engine.names.tags.some((t) => t.h > 25)).toBe(true);
    engine.cam.view.z = Math.min(whole, 0.2);
    draw();
    const heights = new Set(engine.names.tags.map((t) => Math.round(t.h)));
    expect(heights.size).toBe(1);
    expect(engine.names.tags.every((t) => t.w < 24)).toBe(true);
  });

  it('labels every chapter that has a star on screen, at any zoom', () => {
    open(1440, 900);
    for (let z = 2.4; z > engine.cam.min; z *= 0.9) {
      engine.cam.view.z = z;
      draw();
      const seen = new Set<number>();
      for (let i = 0; i < engine.model.count; i++) {
        const x = engine.cam.sx(engine.x[i]);
        const y = engine.cam.sy(engine.y[i]);
        if (x > 0 && y > 0 && x < 1440 && y < 900) seen.add(engine.model.chapterOf[i]);
      }
      expect([...seen].filter((c) => !labelled().has(c)), `zoom ${z.toFixed(2)}`).toEqual([]);
    }
    // It draws the whole sky at some twenty zooms, which takes seconds on a slow computer.
  }, 20_000);

  it.each([
    ...chapters.map((c) => [c.number, 1440, 900] as const),
    ...[2, 12, 18].map((c) => [c, 375, 812] as const),
  ])('shows the number of every verse after zooming to chapter %i at %i x %i', (chapter, w, h) => {
    open(w, h);
    engine.showChapter(chapter);
    draw();
    expect(missing(chapter)).toEqual([]);
  });

  it('keeps the other numbers while a verse is open or under the pointer', () => {
    open(1440, 900);
    engine.showChapter(6);
    expect(engine.cam.view.z).toBeLessThan(1.1);
    draw();
    expect(missing(6)).toEqual([]);
    const view = { ...engine.cam.view };
    engine.openVerse(engine.model.at.get('6.5')!);
    Object.assign(engine.cam.view, view);
    draw();
    expect(missing(6)).toEqual([]);
  });

  it('counts the verses of the chapter under the pointer', () => {
    open(1440, 900);
    draw();
    expect(engine.names.count).toBeNull();
    vi.spyOn(engine, 'hotChapter', 'get').mockReturnValue(12);
    draw();
    expect(engine.names.count).toBe('20 verses');
  });

  it('says beside each name how much of the chapter is in the lit theme, and moves nothing for it', () => {
    open(1440, 900);
    draw();
    const places = () => engine.names.tags.map((t) => [t.x, t.y]);
    const [before, numbered] = [places(), [...engine.names.numbered]];
    engine.setLens({ of: 'theme', id: 'duty-and-action' });
    draw();
    const { chapters: inTheme } = engine.theme!;
    expect(engine.names.tallies.length).toBeGreaterThan(8);
    for (const { title, text } of engine.names.tallies) {
      const c = (title.target as { chapter: number }).chapter;
      expect(text).toBe(`${inTheme.get(c)} of ${engine.model.chapters[c].stars.length}`);
    }
    expect([places(), [...engine.names.numbered]]).toEqual([before, numbered]);
    // None stands where it could be taken for another chapter's.
    for (const { title, x, y, w } of engine.names.tallies) {
      const near = engine.names.tags.filter((t) => t !== title && x - 18 < t.x + t.w && x + w + 18 > t.x && y - 18 < t.y + t.h && y + 18 > t.y);
      expect(near).toEqual([]);
    }
    // Under the pointer, a chapter without any says so.
    vi.spyOn(engine, 'hotChapter', 'get').mockReturnValue(10);
    draw();
    expect(engine.names.count).toBe('0 of 42');
    engine.setLens(null);
    draw();
    expect(engine.names.tallies).toEqual([]);
  });
});

describe('placing numbers', () => {
  it('never puts one on another', () => {
    const stars = Array.from({ length: 40 }, (_, k) => ({ x: (k % 8) * 34 + (k % 3) * 5, y: Math.floor(k / 8) * 30 + (k % 5) * 3, r: 2, w: 28 }));
    const spots = placeNumbers(stars, 12);
    const boxes = [...spots].flatMap((spot, k) => {
      if (spot < 0) return [];
      const [dx, dy] = spotAt(spot, 2, 28, digits(12));
      return [[stars[k].x + dx, stars[k].y + dy]];
    });
    expect(boxes.length).toBeGreaterThan(30);
    boxes.forEach(([x, y], i) =>
      boxes.slice(i + 1).forEach(([a, b]) => expect(Math.abs(a - x) >= 28 || Math.abs(b - y) >= digits(12)).toBe(true)),
    );
  });
});
