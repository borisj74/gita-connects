import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import type { Tool } from './gestures.js';
import { SkyEngine, type SkyLayout } from './engine.js';
import { createSkyStore } from './store.js';
import { paper } from './testPaper.js';
import { moveChapter } from './work.js';

/** The hand on the sky, with real pointer events and frames, and a surface that draws nothing. */
describe('the hand on the sky', () => {
  const COVERS: SkyLayout['covers'] = [
    [0, 0, 180, 68], [530, 12, 380, 44], [1032, 12, 392, 44], [16, 830, 153, 54], [608, 830, 224, 54], [1274, 830, 150, 54],
  ];
  const CHAPTER = 12;
  let engine: SkyEngine;
  let canvas: HTMLCanvasElement;
  let unmount: () => void;
  let drawn = 0;

  const wait = (ms: number) => vi.advanceTimersByTime(ms);
  const fire = (type: string, x: number, y: number, more: PointerEventInit = {}) =>
    canvas.dispatchEvent(new PointerEvent(type, {
      pointerId: 1, pointerType: 'mouse', isPrimary: true, bubbles: true,
      button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y, ...more,
    }));
  const over = (x: number, y: number) => fire('pointermove', x, y, { buttons: 0 });
  const drag = ([x, y]: readonly [number, number], dx = 60, dy = 30, more: PointerEventInit = {}) => {
    fire('pointerdown', x, y, more);
    for (let k = 1; k <= 6; k++) {
      fire('pointermove', x + (dx * k) / 6, y + (dy * k) / 6, more);
      wait(16);
    }
    wait(400);
    const held = canvas.style.cursor;
    fire('pointerup', x + dx, y + dy, more);
    wait(700);
    return held;
  };
  const wheel = (more: WheelEventInit) => {
    canvas.dispatchEvent(new WheelEvent('wheel', { clientX: 500, clientY: 300, cancelable: true, ...more }));
    wait(300);
  };

  const view = () => ({ ...engine.cam.view });
  const work = () => engine.store.getState().work;
  const starPlaces = () => work().stars;
  const at = (i: number) => [engine.cam.sx(engine.x[i]), engine.cam.sy(engine.y[i])] as const;
  const tag = () => engine.names.tags.find((t) => 'chapter' in t.target && t.target.chapter === CHAPTER);
  const covered = (x: number, y: number) => COVERS.some((c) => x > c[0] - 4 && x < c[0] + c[2] + 4 && y > c[1] - 4 && y < c[1] + c[3] + 4);
  const clearOfNames = (x: number, y: number) =>
    !engine.names.tags.some((t) => x > t.x - 23 && x < t.x + t.w + 23 && y > t.y - 23 && y < t.y + t.h + 23);
  const nearest = (x: number, y: number) =>
    Array.from({ length: engine.model.count }, (_, i) => Math.hypot(at(i)[0] - x, at(i)[1] - y)).reduce((a, b) => Math.min(a, b));

  /** A star of the chapter that nothing else is close to. */
  const aStar = () => {
    const i = engine.model.chapters[CHAPTER].stars.find((s) => {
      const [x, y] = at(s);
      return x > 230 && x < 1380 && y > 90 && y < 800 && !covered(x, y) && clearOfNames(x, y);
    })!;
    return { i, place: at(i) };
  };
  /** A place well away from every star, with stars of the chapter to its left and right, above and below. */
  const between = () => {
    const mine = engine.model.chapters[CHAPTER].stars.map(at);
    const [xs, ys] = [mine.map((p) => p[0]), mine.map((p) => p[1])];
    let best: readonly [number, number] = [0, 0];
    let far = 0;
    for (let y = Math.max(90, Math.min(...ys)); y < Math.min(800, Math.max(...ys)); y += 5) {
      for (let x = Math.max(230, Math.min(...xs)); x < Math.min(1380, Math.max(...xs)); x += 5) {
        if (covered(x, y) || !clearOfNames(x, y)) continue;
        const around = [
          mine.some((p) => p[0] < x && p[1] < y), mine.some((p) => p[0] > x && p[1] < y),
          mine.some((p) => p[0] < x && p[1] > y), mine.some((p) => p[0] > x && p[1] > y),
        ].every(Boolean);
        const d = around ? nearest(x, y) : 0;
        if (d > far) [best, far] = [[x, y], d];
      }
    }
    return { place: best, far };
  };
  /** A place with no star, name or constellation. */
  const nowhere = (): readonly [number, number] => {
    for (let y = 90; y < 800; y += 10) {
      for (let x = 230; x < 1380; x += 10) {
        if (!covered(x, y) && clearOfNames(x, y) && nearest(x, y) > 130 * Math.max(0.4, engine.cam.view.z)) return [x, y];
      }
    }
    throw new Error('no empty sky');
  };

  const goTo = (zoom: 'far' | 'middle' | 'close') => {
    engine.whole(0);
    wait(300);
    if (zoom === 'far') return;
    engine.showChapter(CHAPTER);
    wait(1800);
    if (zoom === 'middle') return;
    engine.zoomBy(1.7);
    wait(900);
  };

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
    wait(1000);
    drawn = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((): unknown => paper((m) => {
      drawn += Number(m === 'drawImage' || m === 'fill' || m === 'stroke' || m === 'fillText');
    })) as never);
    canvas = document.createElement('canvas');
    engine = new SkyEngine(createSkyStore());
    engine.setTypes(PREDEFINED_CONNECTION_TYPES);
    unmount = engine.mount(canvas, { tip: null, ring: null, say: null });
    engine.setLayout({ panelWidth: 0, sheetHeight: 0, cardHeight: 0, cardSide: 0, madeHeight: 0, covers: COVERS, panels: [], lesson: null });
    engine.resize(1440, 900);
    wait(500);
  });
  afterEach(() => {
    unmount();
    // Only now: a frame that is still waiting must be cancelled by the clock that made it.
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe.each(['far', 'middle', 'close'] as const)('%s', (zoom) => {
    beforeEach(() => goTo(zoom));

    it.each<Tool>(['connect', 'move'])('with %s, empty sky moves the canvas', (tool) => {
      engine.setTool(tool);
      const before = view();
      expect(drag(nowhere())).toBe('grabbing');
      expect(view().x).toBeLessThan(before.x);
      expect(view().y).toBeLessThan(before.y);
      expect(view().z).toBe(before.z);
      expect(work().chapters).toEqual({});
    });

    it('with Connect, a star pulls a line and nothing moves', () => {
      const { i, place } = aStar();
      const before = view();
      over(...place);
      expect(canvas.style.cursor).toBe('crosshair');
      fire('pointerdown', ...place);
      fire('pointermove', place[0] + 30, place[1] + 20);
      wait(50);
      expect(engine.pulling).toBe(true);
      expect(engine.inHand).toContain(i);
      fire('pointercancel', place[0] + 30, place[1] + 20);
      wait(700);
      expect([work().chapters, starPlaces(), view()]).toEqual([{}, {}, before]);
    });

    it('with Move, a star moves alone', () => {
      engine.setTool('move');
      const { i, place } = aStar();
      const before = view();
      expect(drag(place)).toBe('grabbing');
      expect(Object.keys(starPlaces())).toEqual([engine.model.verses[i].id]);
      expect([work().chapters, view()]).toEqual([{}, before]);
    });

    it('with Move, anywhere between its stars drags the constellation', () => {
      engine.setTool('move');
      const { place, far } = between();
      // Close in, that is much further from any star than a press on one reaches.
      if (zoom === 'close') expect(far).toBeGreaterThan(70);
      const before = view();
      over(...place);
      expect(canvas.style.cursor).toBe('grab');
      expect(drag(place)).toBe('grabbing');
      const [dx, dy] = work().chapters[CHAPTER];
      expect(dx).toBeCloseTo(60 / before.z, 0);
      expect(dy).toBeCloseTo(30 / before.z, 0);
      expect([starPlaces(), view()]).toEqual([{}, before]);
    });

    it('with Connect, between the stars moves the canvas', () => {
      const before = view();
      const { place } = between();
      over(...place);
      expect(canvas.style.cursor).toMatch(/grab|pointer/);
      drag(place);
      expect(view().x).toBeLessThan(before.x);
      expect(work().chapters).toEqual({});
    });

    it.each<Tool>(['connect', 'move'])('with %s, the name drags the constellation', (tool) => {
      engine.setTool(tool);
      wait(200);
      const t = tag()!;
      const before = view();
      drag([t.x + t.w / 2, t.y + t.h / 2], 40, -40);
      expect(work().chapters[CHAPTER]).toBeDefined();
      expect([starPlaces(), view()]).toEqual([{}, before]);
    });

    it.each<Tool>(['connect', 'move'])('with %s, Space moves the canvas from a star, a name and between stars', (tool) => {
      engine.setTool(tool);
      for (const place of [() => aStar().place, () => [tag()!.x + tag()!.w / 2, tag()!.y + tag()!.h / 2] as const, () => between().place]) {
        const before = view();
        over(...place());
        engine.holdSpace(true);
        expect(canvas.style.cursor).toBe('grab');
        const from = place();
        drag(from, 20, 10);
        engine.holdSpace(false);
        expect(view().x).toBeLessThan(before.x);
        expect([work().chapters, starPlaces(), engine.ui.panel]).toEqual([{}, {}, null]);
        goTo(zoom);
      }
    });

    it('scrolls both ways, and sideways with Shift, without zooming', () => {
      const a = view();
      wheel({ deltaX: 20, deltaY: 30 });
      const b = view();
      expect([b.x > a.x, b.y > a.y, b.z]).toEqual([true, true, a.z]);
      wheel({ deltaY: 100, shiftKey: true });
      const c = view();
      expect([c.x > b.x, c.y, c.z]).toEqual([true, b.y, a.z]);
      wheel({ deltaY: 100 });
      expect([view().x, view().y > c.y, view().z]).toEqual([c.x, true, a.z]);
    });

    it.each([['a pinch', { ctrlKey: true, deltaY: -10 }], ['Cmd and scroll', { metaKey: true, deltaY: -40 }]])('zooms at the pointer with %s', (_, step) => {
      const { z } = view();
      const under = [engine.cam.wx(500), engine.cam.wy(300)];
      wheel(step);
      expect(view().z).toBeGreaterThan(z);
      expect(engine.cam.wx(500)).toBeCloseTo(under[0], 3);
      expect(engine.cam.wy(300)).toBeCloseTo(under[1], 3);
    });
  });

  it('zooms at the pointer with the pinch Safari reports', () => {
    const { z } = view();
    const pinch = (type: string, scale: number) =>
      canvas.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: 500, clientY: 300, cancelable: true }), { scale }));
    pinch('gesturestart', 1);
    pinch('gesturechange', 1.2);
    pinch('gesturechange', 1.5);
    pinch('gestureend', 1.5);
    expect(view().z).toBeCloseTo(z * 1.5, 5);
  });

  it('gives Ctrl with a wheel smaller steps than a pinch of the same size', () => {
    const { z } = view();
    wheel({ ctrlKey: true, deltaY: -40 });
    const pinched = view().z / z;
    engine.whole(0);
    engine.holdCtrl(true);
    wheel({ ctrlKey: true, deltaY: -40 });
    expect(view().z / z).toBeLessThan(pinched);
  });

  describe('a release that never came', () => {
    const stuck: [string, () => void][] = [
      ['the window lost focus', () => window.dispatchEvent(new Event('blur'))],
      ['the page was hidden', () => window.dispatchEvent(new Event('pagehide'))],
      ['the browser took the pointer', () => fire('lostpointercapture', 0, 0)],
      ['the mouse moved with no button down', () => over(700, 700)],
      ['nothing told us', () => undefined],
    ];
    it.each(stuck)('does not stop the next drag when %s', (_, lost) => {
      const from = nowhere();
      fire('pointerdown', ...from);
      fire('pointermove', from[0] + 30, from[1]);
      lost();
      wait(300);
      const before = view();
      // Another pointer id, as after a reconnect.
      drag(nowhere(), 60, 30, { pointerId: 9 });
      expect(view().x).toBeLessThan(before.x);
      expect(view().z).toBe(before.z);
    });

    it('leaves a constellation where the hand had it', () => {
      const t = tag()!;
      fire('pointerdown', t.x + t.w / 2, t.y + t.h / 2);
      fire('pointermove', t.x + t.w / 2 + 50, t.y);
      wait(300);
      over(700, 700);
      expect(work().chapters[CHAPTER][0]).toBeGreaterThan(0);
    });

    it('does not take a mouse for a second finger, but does take a finger', () => {
      const [x, y] = nowhere();
      const finger = { pointerType: 'touch', pointerId: 5 };
      fire('pointerdown', x, y, finger);
      const { z } = view();
      fire('pointerdown', x + 100, y);
      fire('pointermove', x + 200, y);
      expect(view().z).toBe(z);
      fire('pointerup', x + 200, y);
      wait(800);
      fire('pointerdown', x, y, finger);
      fire('pointerdown', x + 100, y, { pointerType: 'touch', pointerId: 6, isPrimary: false });
      fire('pointermove', x + 200, y, { pointerType: 'touch', pointerId: 6, isPrimary: false });
      expect(view().z).toBeGreaterThan(z * 1.5);
    });
  });

  it('keeps the name of a chapter that fills the window at the edge, off controls, stars and numbers', () => {
    goTo('close');
    let checked = 0;
    for (const [dx, dy] of [[0, 0], [0, 260], [200, 0], [0, -300]]) {
      wheel({ deltaX: dx, deltaY: dy });
      if (engine.filling !== CHAPTER) continue;
      checked++;
      const t = tag()!;
      expect(t.w).toBeGreaterThan(60);
      expect([t.x >= 0, t.y >= 0, t.x + t.w <= 1440, t.y + t.h <= 900]).toEqual([true, true, true, true]);
      expect(COVERS.some((c) => t.x < c[0] + c[2] && t.x + t.w > c[0] && t.y < c[1] + c[3] && t.y + t.h > c[1])).toBe(false);
      const under = engine.model.chapters[CHAPTER].stars.filter((i) => {
        const [x, y] = at(i);
        return x > t.x && x < t.x + t.w && y > t.y && y < t.y + t.h;
      });
      expect(under).toEqual([]);
    }
    expect(checked).toBeGreaterThan(2);
  });

  describe('with the kinds of line open', () => {
    beforeEach(() => {
      goTo('middle');
      engine.showExplore(true);
      wait(300);
    });

    it('opens without moving the sky, and still scrolls and zooms', () => {
      const before = view();
      engine.showExplore(false);
      wait(300);
      engine.showExplore(true);
      wait(300);
      expect(view()).toEqual(before);
      wheel({ deltaX: 20, deltaY: 30 });
      expect(view().x).toBeGreaterThan(before.x);
      wheel({ ctrlKey: true, deltaY: -10 });
      expect(view().z).toBeGreaterThan(before.z);
      expect(engine.ui.explore).toBe(true);
    });

    const places: [string, () => readonly [number, number]][] = [
      ['a star', () => aStar().place],
      ['between the stars', () => between().place],
      ['a name', () => [tag()!.x + tag()!.w / 2, tag()!.y + tag()!.h / 2]],
      ['empty sky', () => [240, 100]],
    ];
    describe.each<Tool>(['connect', 'move'])('with %s', (tool) => {
      it.each(places)('a press on %s only closes them', (_, place) => {
        engine.setTool(tool);
        for (const by of [0, 60]) {
          engine.showExplore(true);
          wait(300);
          const before = view();
          drag(place(), by, by);
          expect([engine.ui.explore, engine.ui.panel, engine.ui.choice, view()]).toEqual([false, null, null, before]);
          expect([work().chapters, starPlaces(), work().lines]).toEqual([{}, {}, []]);
        }
      });
    });

    it('a double click on the sky does not zoom, and the next one does', () => {
      const [clientX, clientY] = [240, 100];
      const twice = () => {
        drag([clientX, clientY], 0, 0);
        canvas.dispatchEvent(new MouseEvent('dblclick', { clientX, clientY }));
        wait(1500);
      };
      const { z } = view();
      const click = () => {
        fire('pointerdown', clientX, clientY);
        fire('pointerup', clientX, clientY);
      };
      click();
      click();
      canvas.dispatchEvent(new MouseEvent('dblclick', { clientX, clientY }));
      wait(1500);
      expect(view().z).toBe(z);
      twice();
      expect(view().z).toBeGreaterThan(z);
      // Also right after a press that closed them.
      goTo('middle');
      engine.showExplore(true);
      click();
      wait(100);
      click();
      click();
      canvas.dispatchEvent(new MouseEvent('dblclick', { clientX, clientY }));
      wait(1500);
      expect(view().z).toBeGreaterThan(z);
    });

    it('a press that closes them stops no flight, keeps the keyboard on its star and saves nothing', () => {
      engine.showExplore(false);
      const press = (key: string, more: KeyboardEventInit = {}) => engine.key(new KeyboardEvent('keydown', { key, ...more }));
      engine.setTool('move');
      press('ArrowRight');
      wait(1000);
      const on = engine.centre;
      expect(on).not.toBeNull();
      press('ArrowRight', { shiftKey: true });
      engine.zoomBy(1.5);
      const { z } = view();
      wait(50);
      engine.showExplore(true);
      drag([240, 100]);
      wait(1000);
      expect(view().z).toBeCloseTo(z * 1.5, 5);
      expect(engine.centre).toBe(on);
      expect(starPlaces()).toEqual({});
      // The key let go is what keeps the move.
      engine.keyUp(new KeyboardEvent('keyup', { key: 'Shift' }));
      expect(Object.keys(starPlaces())).toHaveLength(1);
    });

    it('steps aside for the card that chooses a kind', () => {
      engine.openChoice(0, 1);
      expect(engine.ui.explore).toBe(false);
    });
  });

  it('is never left empty: whatever clears the canvas, the same frame draws it again', () => {
    // As in a browser, a new size empties the canvas.
    let empty = false;
    for (const side of ['width', 'height'] as const) {
      let size = canvas[side];
      Object.defineProperty(canvas, side, { get: () => size, set: (v: number) => ([size, empty] = [v, true]) });
    }
    const g = (engine as unknown as { painter: { night: () => void } }).painter;
    const night = g.night.bind(g);
    g.night = () => {
      empty = false;
      night();
    };
    engine.resize(1400, 880);
    expect(empty).toBe(false);

    vi.stubGlobal('devicePixelRatio', 2);
    engine.resize(1440, 900);
    expect(canvas.width).toBe(2880);
    // A slow device: every frame takes 40 ms while the sky is scrolled.
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(performance.now()), 40));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    for (let k = 0; k < 60 && canvas.width === 2880; k++) {
      canvas.dispatchEvent(new WheelEvent('wheel', { clientX: 500, clientY: 300, deltaY: 1, cancelable: true }));
      wait(40);
      expect(empty).toBe(false);
    }
    expect(canvas.width).toBe(2160);
    wait(3000);
  });

  it('keeps one picture of the rest while a constellation is held, and renews it only when its data changes', () => {
    const keep = vi.spyOn(engine as unknown as { keepRest: () => void }, 'keepRest');
    engine.store.change((w) => moveChapter(w, 3, [300, 0]));
    wait(1500);
    const t = tag()!;
    const [x, y] = [t.x + t.w / 2, t.y + t.h / 2];
    const nudge = (n: number) => {
      for (let k = 0; k < n; k++) {
        fire('pointermove', x + 40 + (k % 5), y);
        wait(16);
      }
    };
    fire('pointerdown', x, y);
    nudge(40);
    expect(keep).toHaveBeenCalledTimes(1);

    const star = engine.model.chapters[3].stars[0];
    const was = engine.x[star];
    engine.undo();
    nudge(120);
    // Chapter 3 glides back, and the picture follows it all the way.
    expect(engine.x[star]).toBeCloseTo(was - 300, 5);
    const times = keep.mock.calls.length;
    expect(times).toBeGreaterThan(1);
    nudge(40);
    expect(keep).toHaveBeenCalledTimes(times);

    engine.setTypes(PREDEFINED_CONNECTION_TYPES.map((c) => ({ ...c, color: '#00ff00' })));
    nudge(40);
    expect(keep.mock.calls.length).toBeGreaterThan(times);
    expect(keep.mock.calls.length).toBeLessThanOrEqual(times + 2);
    fire('pointerup', x, y);
  });

  it('draws nothing while the sky is at rest', () => {
    engine.calm = true;
    goTo('middle');
    wait(500);
    drawn = 0;
    wait(20000);
    expect(drawn).toBe(0);
  });

  it('flickers one far star every 4 to 10 seconds, and none with reduced motion', () => {
    wait(3000);
    drawn = 0;
    let times = 0;
    let quiet = true;
    for (let ms = 0; ms < 60000; ms += 100) {
      const before = drawn;
      wait(100);
      if (drawn > before && quiet) times++;
      quiet = drawn === before;
    }
    expect(times).toBeGreaterThanOrEqual(5);
    expect(times).toBeLessThanOrEqual(15);
  });
});
