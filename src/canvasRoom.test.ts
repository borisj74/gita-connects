import { describe, expect, it } from 'vitest';
import css from './components/CanvasControls.css?raw';
import toolbar from './components/Toolbar.css?raw';
import field from './components/SearchField.css?raw';
import index from './index.css?raw';
import {
  roomClasses, ROW_BUTTONS, ROW_BUTTONS_SHORT, ROW_GAP, SEARCH_MIN, SEARCH_OPEN_MIN, searchRoom, SIDE_PANE, STEPS,
  STUDY_PANEL, tooNarrowForBoth,
} from './canvasRoom.js';

describe('room on the canvas', () => {
  it('names every step the canvas is narrower than', () => {
    expect(roomClasses(1150)).toBe('');
    expect(roomClasses(664)).toBe('under-1150 under-870');
    expect(roomClasses(244).split(' ')).not.toContain('under-240');
  });

  it('says when a study and the side pane leave less than 400px', () => {
    expect([984, 1100, 1139, 1140, 1440].map(tooNarrowForBoth)).toEqual([true, true, true, false, false]);
  });

  it('agrees with the styles', () => {
    const used = new Set([...css.matchAll(/\.under-(\d+)/g)].map((m) => Number(m[1])));
    expect([...used].sort((a, b) => b - a)).toEqual([...STEPS]);
    expect(index).toContain(`--sidebar-width: ${SIDE_PANE}px`);
    expect(index).toContain(`--detail-width: ${STUDY_PANEL}px`);
  });
});

describe('room for search in the top row', () => {
  // The row is 40px narrower than the canvas, and 54px more with the pane closed.
  const row = (windowWidth: number, paneOpen: boolean) => windowWidth - (paneOpen ? SIDE_PANE + 40 : 94);

  it('is a field while it can have 220px', () => {
    expect([1440, 1100, 984].map((w) => searchRoom(row(w, true), 0))).toEqual(['field', 'field', 'field']);
    expect(searchRoom(590, 0)).toBe('field');
    expect(searchRoom(589, 0)).toBe('icon');
  });

  it('never goes under a study', () => {
    expect([1440, 1100, 984].map((w) => searchRoom(row(w, false), STUDY_PANEL))).toEqual(['field', 'field', 'field']);
    expect([1440, 1100, 984, 900].map((w) => searchRoom(row(w, true), STUDY_PANEL))).toEqual(['field', 'field', 'icon', 'tight']);
  });

  it('agrees with the styles', () => {
    const steps = [...toolbar.matchAll(/canvas-toolbar \(max-width: (\d+)px\)/g)].map((m) => Number(m[1]));
    // Auto Arrange gives up its name first, then search becomes an icon, then the arrows go.
    expect(steps).toContain(ROW_BUTTONS + ROW_GAP + SEARCH_MIN - 1);
    expect(steps).toContain(ROW_BUTTONS_SHORT + ROW_GAP + 44 - 1);
    expect(field).toContain(`width: max(${SEARCH_OPEN_MIN}px, var(--in-sight))`);
  });
});
