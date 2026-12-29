import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import type { SkyEngine } from './engine.js';
import { SKY_LESSON_KEY } from './keys.js';
import SkyView from './SkyView.js';

const nothing = () => {};
const engineOf = () => {
  // The engine is the first thing SkyView keeps.
  const canvas = document.querySelector('canvas')!;
  const key = Object.keys(canvas).find((k) => k.startsWith('__reactFiber'))!;
  let f = (canvas as unknown as Record<string, { return: never; memoizedState: { memoizedState: SkyEngine } }>)[key];
  while (!f.memoizedState?.memoizedState?.cam) f = f.return;
  return f.memoizedState.memoizedState;
};

describe('the Connections button', () => {
  let engine: SkyEngine;
  const button = () => screen.getByRole('button', { name: /^Connections/ });
  const panel = () => screen.queryByRole('region', { name: 'Connections' });
  const row = (name: string) => within(panel()!).getByRole('button', { name: new RegExp(`^${name}`) });
  const meaning = () => panel()!.querySelector('p')!.textContent;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(SKY_LESSON_KEY, '1');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal('ResizeObserver', class { observe = nothing; disconnect = nothing; unobserve = nothing; });
    render(<SkyView connectionTypes={PREDEFINED_CONNECTION_TYPES} signedIn={false} onLeave={nothing} onOpenOnCanvas={nothing} />);
    engine = engineOf();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('starts closed, and opens and closes with a click', async () => {
    const user = userEvent.setup();
    expect(panel()).toBeNull();
    expect(button().getAttribute('aria-expanded')).toBe('false');
    await user.click(button());
    expect(button().getAttribute('aria-expanded')).toBe('true');
    const rows = [...panel()!.querySelectorAll('.sky-kinds-list button')].map((b) => b.textContent);
    expect(rows).toHaveLength(PREDEFINED_CONNECTION_TYPES.length + 1);
    expect(rows[0]).toMatch(/^Sequential\d+$/);
    expect(rows.at(-1)).toBe('Yours0');
    await user.click(button());
    expect(panel()).toBeNull();
  });

  it('lights a kind while the pointer is on its row, and says what it means', async () => {
    const user = userEvent.setup();
    await user.click(button());
    const before = meaning();
    await user.hover(row('Goal'));
    expect(engine.lensShown).toBe('goal');
    expect(meaning()).toMatch(/same final aim/);
    await user.unhover(row('Goal'));
    expect(engine.lensShown).toBeNull();
    expect(meaning()).toBe(before);
  });

  it('keeps the kind that is clicked, and clears it with the x or its row', async () => {
    const user = userEvent.setup();
    await user.click(button());
    await user.click(row('Goal'));
    expect([panel(), engine.ui.lens, engine.lensShown]).toEqual([null, 'goal', 'goal']);
    expect(button().textContent).toBe('Goal');
    expect(button().querySelector('i')).not.toBeNull();
    // Another row is seen alone while the pointer is on it.
    await user.click(button());
    expect(row('Goal').getAttribute('aria-pressed')).toBe('true');
    await user.hover(row('Contrast'));
    expect(engine.lensShown).toBe('contrast');
    await user.click(row('Goal'));
    expect([panel(), engine.lensShown]).toEqual([null, null]);

    await user.click(button());
    await user.click(row('Goal'));
    await user.click(screen.getByRole('button', { name: 'Clear Goal and show all lines' }));
    expect(engine.lensShown).toBeNull();
    expect(button().textContent).toBe('Connections');
    expect(document.activeElement).toBe(document.querySelector('canvas'));
  });

  it('works from the keyboard, and gives the focus back', async () => {
    const user = userEvent.setup();
    act(() => button().focus());
    await user.keyboard('{Enter}');
    expect(document.activeElement).toBe(row('Sequential'));
    expect(engine.lensShown).toBe('sequential');
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(row('Thematic'));
    expect([engine.lensShown, meaning()]).toEqual(['thematic', expect.stringMatching(/share a concept/)]);
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(document.activeElement).toBe(row('Yours'));

    await user.keyboard('{Escape}');
    expect([panel(), engine.lensShown]).toEqual([null, null]);
    expect(document.activeElement).toBe(button());

    await user.keyboard('{Enter}{ArrowDown}{Enter}');
    expect([panel(), engine.ui.lens]).toEqual([null, 'thematic']);
    expect(document.activeElement).toBe(button());
  });

  it('goes back to the row the keyboard is on when the pointer leaves', async () => {
    const user = userEvent.setup();
    act(() => button().focus());
    await user.keyboard('{Enter}');
    await user.hover(row('Goal'));
    expect(engine.lensShown).toBe('goal');
    await user.unhover(row('Goal'));
    expect([engine.lensShown, meaning()]).toEqual(['sequential', expect.stringMatching(/next verse/)]);
    // The keyboard moves on while the pointer rests on a row.
    await user.hover(row('Goal'));
    await user.keyboard('{ArrowDown}');
    expect(engine.lensShown).toBe('thematic');
  });

  it('closes on Escape from the sky too', async () => {
    const user = userEvent.setup();
    await user.click(button());
    act(() => document.querySelector('canvas')!.focus());
    await user.keyboard('{Escape}');
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it('closes on a press on the sky', async () => {
    const user = userEvent.setup();
    await user.click(button());
    fireEvent.pointerDown(document.querySelector('canvas')!, { pointerId: 1, pointerType: 'mouse', clientX: 500, clientY: 300 });
    expect(panel()).toBeNull();
    expect(engine.ui.panel).toBeNull();
  });

  it('leaves an open verse open when the lit kind is cleared', async () => {
    const user = userEvent.setup();
    act(() => {
      engine.setLens('goal');
      engine.openVerse(3);
    });
    await user.click(screen.getByRole('button', { name: /^Clear Goal/ }));
    expect(engine.selected).toBe(3);
  });
});
