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

/** The row over the canvas: its gap, its distance from the canvas's right edge,
    and its four buttons, with Auto Arrange named and as an icon (Toolbar.css). */
export const ROW_GAP = 10;
export const ROW_EDGE = 20;
export const ROW_BUTTONS = 458;
export const ROW_BUTTONS_SHORT = 360;
/** The search field is never narrower than this; then it is an icon. */
export const SEARCH_MIN = 220;
/** Opened from the icon it may be a little narrower, but no less than this. */
export const SEARCH_OPEN_MIN = 200;

/**
 * How search fits in the row: as a field, as an icon, or ("tight") as an icon
 * whose field has to open over the panel. `covered` is how much of the canvas a
 * panel lies over, from the right.
 */
export type SearchRoom = 'field' | 'icon' | 'tight';
export const searchRoom = (row: number, covered: number): SearchRoom => {
  const inSight = covered ? row + ROW_EDGE - covered - 12 : row;
  if (inSight < SEARCH_OPEN_MIN) return 'tight';
  return Math.min(inSight, row - ROW_GAP - ROW_BUTTONS_SHORT) < SEARCH_MIN ? 'icon' : 'field';
};

/** "under-640 under-870 …" for a canvas of this width. */
export const roomClasses = (width: number): string =>
  STEPS.filter((step) => width < step).map((step) => `under-${step}`).join(' ');

/** Whether the side pane and a study, both open, leave too little canvas between them. */
export const tooNarrowForBoth = (windowWidth: number): boolean =>
  windowWidth - SIDE_PANE - STUDY_PANEL < ENOUGH_CANVAS;
