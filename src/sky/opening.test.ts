import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { SkyEngine } from './engine.js';
import { skyModel } from './model.js';
import { nextOpening, Opening, rememberOpening, type OpeningKind, _forgetOpeningForTests } from './opening.js';
import { createSkyStore } from './store.js';
import { paper } from './testPaper.js';

const homes = () => {
  const engine = new SkyEngine(createSkyStore());
  return [engine.x, engine.y] as const;
};

const at = (kind: OpeningKind, t: number) => {
  const opening = new Opening(kind, skyModel, ...homes());
  opening.step(1000);
  opening.step(1000 + t);
  return opening;
};
const stars = [...skyModel.verses.keys()];
const meanOf = (chapter: number, opening: Opening) => {
  const mine = skyModel.chapters[chapter].stars;
  return mine.reduce((sum, i) => sum + opening.star(i), 0) / mine.length;
};

describe('how much of the sky shows while it opens', () => {
  it('shows only the night at first', () => {
    const o = at('full', 0);
    expect([o.ground, o.circle(400), o.words]).toEqual([0, 0, 0]);
    expect(stars.every((i) => o.star(i) === 0)).toBe(true);
    expect(o.scale).toBe(0.95);
  });

  it('brings the circles from the center out in the first half second', () => {
    const o = at('full', 250);
    expect(o.circle(400)).toBeGreaterThan(o.circle(1130));
    expect(o.circle(1130)).toBeGreaterThan(o.circle(1548));
    expect(at('full', 500).circle(1548)).toBe(1);
  });

  it('brings the inner chapters first', () => {
    const o = at('full', 900);
    expect(meanOf(18, o)).toBeGreaterThan(0.8);
    expect(meanOf(14, o)).toBe(0);
  });

  it('draws a line only after the stars of both its ends have begun to show', () => {
    for (let t = 0; t <= 3000; t += 50) {
      const o = at('full', t);
      for (const { i, j } of skyModel.links) if (o.line(i, j)) expect(Math.min(o.star(i), o.star(j))).toBeGreaterThan(0);
    }
  });

  it('has every star and line in place at 2.4 seconds, before the names have come', () => {
    const o = at('full', 2400);
    expect(stars.every((i) => o.star(i) === 1)).toBe(true);
    expect(skyModel.links.every(({ i, j }) => o.line(i, j) === 1)).toBe(true);
    expect(o.scale).toBe(1);
    expect(o.words).toBeLessThan(0.1);
    expect(at('full', 2300).words).toBe(0);
  });

  it.each([['full', 3000], ['short', 600]] as const)('ends the %s version after %i ms, with everything there', (kind, ends) => {
    expect(at(kind, ends - 1).ended).toBe(false);
    const o = at(kind, ends);
    expect(o.ended).toBe(true);
    expect([o.ground, o.circle(1548), o.scale, o.words]).toEqual([1, 1, 1, 1]);
    expect(stars.every((i) => o.star(i) === 1)).toBe(true);
    expect(skyModel.links.every(({ i, j }) => o.line(i, j) === 1)).toBe(true);
  });
});

describe('a visit', () => {
  beforeEach(_forgetOpeningForTests);
  afterEach(_forgetOpeningForTests);

  it('opens in full once, then short', () => {
    expect(nextOpening()).toBe('full');
    expect(nextOpening()).toBe('full');
    rememberOpening();
    expect(nextOpening()).toBe('short');
  });

  it('still opens in full only once when the browser keeps nothing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(nextOpening()).toBe('full');
    rememberOpening();
    expect(nextOpening()).toBe('short');
  });
});

describe('the sky opening', () => {
  let engine: SkyEngine;
  let unmount: () => void;
  let arcs: number[][] = [];
  let events: string[] = [];
  const wait = (ms: number) => vi.advanceTimersByTime(ms);

  const open = (kind: OpeningKind = 'full') => {
    const canvas = document.createElement('canvas');
    document.body.append(canvas);
    engine = new SkyEngine(createSkyStore());
    engine.setTypes(PREDEFINED_CONNECTION_TYPES);
    unmount = engine.mount(canvas, { tip: null, ring: null, say: null });
    engine.startOpening(kind, {
      begin: () => events.push('begin'),
      end: (cutShort) => events.push(cutShort ? 'cut short' : 'ended'),
    });
    engine.resize(1440, 900);
  };

  beforeEach(() => {
    localStorage.clear();
    events = [];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
    wait(1000);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => paper((m, args) => {
      if (m === 'arc') arcs.push(args as number[]);
    })) as never);
  });

  afterEach(() => {
    unmount();
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it('runs for three seconds and then leaves nothing running', () => {
    open();
    expect(events).toEqual([]);
    wait(100);
    expect(events).toEqual(['begin']);
    wait(2800);
    expect(engine.opening).not.toBeNull();
    wait(200);
    expect(events).toEqual(['begin', 'ended']);
    wait(300);
    const frames = vi.spyOn(window, 'requestAnimationFrame');
    // A far star may flicker from four seconds on.
    wait(500);
    expect(frames).not.toHaveBeenCalled();
  });

  it('never moves a star or the view', () => {
    open();
    const was = [[...engine.x], [...engine.y], { ...engine.cam.view }];
    wait(1200);
    expect([[...engine.x], [...engine.y], { ...engine.cam.view }]).toEqual(was);
    wait(2500);
    expect([[...engine.x], [...engine.y], { ...engine.cam.view }]).toEqual(was);
  });

  it('can be cut short, once', () => {
    open();
    wait(700);
    engine.endOpening();
    engine.endOpening();
    expect(engine.opening).toBeNull();
    expect(events).toEqual(['begin', 'cut short']);
  });

  it('ends when the window changes size, and not when it is only measured again', () => {
    open();
    wait(500);
    engine.resize(1440, 900);
    expect(engine.opening).not.toBeNull();
    engine.resize(1000, 900);
    expect(engine.opening).toBeNull();
  });

  it('is left out for a certain verse', () => {
    open();
    engine.endOpening();
    expect(engine.opensAtOnce).toBe(false);
    engine.openVerse(0);
    expect(engine.opensAtOnce).toBe(true);
  });

  it('centers every circle of the star map, the dashed one halfway between the strong one and the outer ring', () => {
    open();
    engine.endOpening();
    wait(100);
    arcs = [];
    engine.wake();
    wait(16);
    const { view, sx, sy } = engine.cam;
    const circles = arcs.filter(([, , r]) => r > 390 * view.z);
    expect(circles.map(([, , r]) => Math.round(r / view.z))).toEqual([400, 760, 1130, 1500, 1548, 1315]);
    circles.forEach(([x, y]) => expect([x, y]).toEqual([sx(0), sy(0)]));
  });
});
