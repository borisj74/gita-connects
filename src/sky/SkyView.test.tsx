import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { _forgetOpeningForTests, rememberOpening } from './opening.js';
import { loadingText } from './loadingText.js';
import SkyView from './SkyView.js';
import { paper } from './testPaper.js';

const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const nothing = () => {};

describe('the page while the sky opens', () => {
  const parted = vi.fn();
  const show = () => {
    const { container } = render(
      <SkyView connectionTypes={PREDEFINED_CONNECTION_TYPES} signedIn={false} onLeave={nothing} onOpenOnCanvas={nothing} />,
    );
    const sky = container.querySelector<HTMLElement>('.sky')!;
    return { sky, clouds: () => sky.querySelectorAll('.sky-veil canvas').length };
  };

  beforeEach(() => {
    _forgetOpeningForTests();
    loadingText.shown = false;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
    wait(1000);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1440);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(900);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => paper()) as never);
    HTMLElement.prototype.animate = parted.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    _forgetOpeningForTests();
    delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  });

  it('opens from behind clouds, and takes them away', () => {
    const { sky, clouds } = show();
    expect([sky.dataset.opening, clouds()]).toEqual(['waits', 12]);
    wait(50);
    expect(sky.dataset.opening).toBe('full');
    expect(parted).toHaveBeenCalledTimes(24);
    wait(3100);
    expect([sky.dataset.opening, clouds()]).toEqual([undefined, 0]);
  });

  it('opens short and without clouds later in the visit', () => {
    rememberOpening();
    const { sky, clouds } = show();
    wait(50);
    expect([sky.dataset.opening, clouds()]).toEqual(['short', 0]);
    wait(650);
    expect(sky.dataset.opening).toBeUndefined();
  });

  it.each(['pointerDown', 'touchStart', 'wheel', 'keyDown'] as const)('is all there at once on %s', (what) => {
    const { sky, clouds } = show();
    wait(500);
    fireEvent[what](sky.querySelector('.sky-canvas')!, { key: 'x' });
    expect([sky.dataset.opening, clouds()]).toEqual([undefined, 0]);
  });

  it('still does what the key or click asked for', () => {
    const { sky } = show();
    wait(500);
    fireEvent.keyDown(sky, { key: 'm' });
    expect(sky.querySelector('.sky-modes [aria-checked="true"]')).toHaveTextContent('Move');
  });

  it('shows the walkthrough only after it has ended', () => {
    localStorage.removeItem('gita-connects-sky-lesson-seen');
    const { sky } = show();
    wait(3000);
    expect(sky.querySelector('.sky-lesson')).toBeNull();
    wait(800);
    expect(sky.dataset.opening).toBeUndefined();
    expect(sky.querySelector('.sky-lesson')).not.toBeNull();
  });

  it('is there at once with reduced motion', () => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: media.includes('reduced-motion'), media, addEventListener: nothing, removeEventListener: nothing,
    }));
    const { sky, clouds } = show();
    expect([sky.dataset.opening, clouds()]).toEqual([undefined, 0]);
  });

  it('carries on the loading text only when it was on the page', () => {
    const first = show();
    expect(first.sky).not.toHaveClass('was-loading');
    fireEvent.keyDown(first.sky, { key: 'x' });
    loadingText.shown = true;
    const next = show();
    expect(next.sky).toHaveClass('was-loading');
    wait(3100);
    expect(next.sky).not.toHaveClass('was-loading');
    expect(loadingText.shown).toBe(false);
  });
});
