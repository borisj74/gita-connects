import { describe, it, expect } from 'vitest';
import { dragFrom, slop, tapOn, wheelDoes, type Landing } from './gestures.js';

const land = (l: Partial<Landing>): Landing => ({
  tool: 'connect',
  space: false,
  touch: false,
  zoom: 1,
  focused: false,
  linking: false,
  star: null,
  name: null,
  onLetters: false,
  insideChapter: null,
  ...l,
});

describe('Connect tool', () => {
  it('pulls a line from a star and opens it on a tap', () => {
    const l = land({ star: 4, insideChapter: 2 });
    expect(dragFrom(l)).toEqual({ kind: 'pull', star: 4 });
    expect(tapOn(l)).toEqual({ kind: 'open-verse', star: 4 });
  });

  it('never moves a constellation from between its stars', () => {
    expect(dragFrom(land({ insideChapter: 2 }))).toEqual({ kind: 'pan' });
  });
});

describe('Move tool', () => {
  it('moves a star, and still opens it on a tap', () => {
    const l = land({ tool: 'move', star: 4, insideChapter: 2 });
    expect(dragFrom(l)).toEqual({ kind: 'star', star: 4 });
    expect(tapOn(l)).toEqual({ kind: 'open-verse', star: 4 });
  });

  it('moves a constellation from anywhere inside it', () => {
    expect(dragFrom(land({ tool: 'move', insideChapter: 2 }))).toEqual({ kind: 'chapter', chapter: 2 });
  });

  it('pans on empty sky', () => {
    expect(dragFrom(land({ tool: 'move' }))).toEqual({ kind: 'pan' });
  });
});

describe('names', () => {
  it.each(['connect', 'move'] as const)('drag their constellation with the %s tool', (tool) => {
    expect(dragFrom(land({ tool, name: { chapter: 9 }, onLetters: true }))).toEqual({ kind: 'chapter', chapter: 9 });
    expect(dragFrom(land({ tool, name: { group: 'g' }, onLetters: true }))).toEqual({ kind: 'group', group: 'g' });
  });

  it('give way to a star beside the letters, but not under them', () => {
    expect(dragFrom(land({ star: 1, name: { chapter: 9 } }))).toEqual({ kind: 'pull', star: 1 });
    expect(dragFrom(land({ star: 1, name: { chapter: 9 }, onLetters: true }))).toEqual({ kind: 'chapter', chapter: 9 });
  });

  it('open on a tap', () => {
    expect(tapOn(land({ name: { chapter: 9 } }))).toEqual({ kind: 'zoom-chapter', chapter: 9 });
    expect(tapOn(land({ name: { group: 'g' } }))).toEqual({ kind: 'open-group', group: 'g' });
  });
});

describe('a finger on the whole sky', () => {
  const far = { touch: true, zoom: 0.2, star: 4, insideChapter: 2 };

  it('zooms to the chapter, since it cannot pick one star', () => {
    expect(tapOn(land(far))).toEqual({ kind: 'zoom-chapter', chapter: 2 });
    expect(dragFrom(land(far))).toEqual({ kind: 'pan' });
    expect(dragFrom(land({ ...far, tool: 'move' }))).toEqual({ kind: 'pan' });
  });

  it('is a mouse matter only for touch', () => {
    expect(tapOn(land({ ...far, touch: false }))).toEqual({ kind: 'open-verse', star: 4 });
  });

  it('still picks verses in an opened constellation', () => {
    expect(tapOn(land({ ...far, focused: true }))).toEqual({ kind: 'open-verse', star: 4 });
  });
});

describe('choosing the second verse by tapping', () => {
  it('takes the tapped star, and a drag only pans', () => {
    const l = land({ linking: true, star: 7 });
    expect(tapOn(l)).toEqual({ kind: 'link-to', star: 7 });
    expect(dragFrom(l)).toEqual({ kind: 'pan' });
  });
});

it('lets a finger wander further than a mouse before a tap becomes a drag', () => {
  expect(slop(true)).toBeGreaterThan(slop(false));
});

it('moves the sky from anywhere while Space is down, and a tap does nothing', () => {
  for (const tool of ['connect', 'move'] as const) {
    const l = land({ tool, space: true, star: 4, name: { chapter: 9 }, onLetters: true, insideChapter: 2 });
    expect(dragFrom(l)).toEqual({ kind: 'pan' });
    expect(tapOn(l)).toEqual({ kind: 'none' });
  }
});

describe('the wheel', () => {
  const step = { deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false };

  it('counts lines and pages as well as pixels', () => {
    expect(wheelDoes({ ...step, deltaY: 3, deltaMode: 1 }, false, 900)).toEqual({ kind: 'pan', dx: 0, dy: -48 });
    expect(wheelDoes({ ...step, deltaY: 1, deltaMode: 2 }, false, 900)).toEqual({ kind: 'pan', dx: 0, dy: -900 });
  });

  it('goes sideways with Shift, also where the browser has turned it already', () => {
    expect(wheelDoes({ ...step, deltaY: 100, shiftKey: true }, false, 900)).toEqual({ kind: 'pan', dx: -100, dy: 0 });
    expect(wheelDoes({ ...step, deltaX: 100, shiftKey: true }, false, 900)).toEqual({ kind: 'pan', dx: -100, dy: 0 });
  });
});
