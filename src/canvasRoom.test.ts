import { describe, expect, it } from 'vitest';
import css from './components/CanvasControls.css?raw';
import index from './index.css?raw';
import { roomClasses, SIDE_PANE, STEPS, STUDY_PANEL, tooNarrowForBoth } from './canvasRoom.js';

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
