/**
 * How much canvas there is between the side pane and the study panel, and what
 * that means for the controls that float over it. Window widths say little
 * here: the same window can leave 1100px of canvas, or 250.
 */
export const SIDE_PANE = 320;
export const STUDY_PANEL = 420;
/** Less canvas than this is too little to work on beside a study. */
export const ENOUGH_CANVAS = 400;

/** Widths under which CanvasControls.css places the controls differently. */
export const STEPS = [1150, 870, 640, 464, 360, 240, 128] as const;

/** "under-640 under-870 …" for a canvas of this width. */
export const roomClasses = (width: number): string =>
  STEPS.filter((step) => width < step).map((step) => `under-${step}`).join(' ');

/** Whether the side pane and a study, both open, leave too little canvas between them. */
export const tooNarrowForBoth = (windowWidth: number): boolean =>
  windowWidth - SIDE_PANE - STUDY_PANEL < ENOUGH_CANVAS;
