/**
 * What a press, a drag and a tap mean. Plain rules, no drawing: the engine asks
 * and then acts, and the tests ask the same questions.
 */

export type Tool = 'connect' | 'move';

/** Where a press landed. */
export interface Landing {
  tool: Tool;
  /** Space is held down: whatever is there, the hand moves the sky. */
  space: boolean;
  touch: boolean;
  zoom: number;
  /** One of the reader's constellations is open and the rest of the sky is dim. */
  focused: boolean;
  /** The reader is choosing the second verse of a line by tapping. */
  linking: boolean;
  star: number | null;
  /** A name under the press: a chapter's, or one of the reader's own. */
  name: { chapter: number } | { group: string } | null;
  /** The press is on the letters themselves, not only in the space around them. */
  onLetters: boolean;
  /** The chapter whose stars the press is among: near one, or anywhere within the area they cover. */
  insideChapter: number | null;
}

export type Drag =
  | { kind: 'pan' }
  | { kind: 'pull'; star: number }
  | { kind: 'star'; star: number }
  | { kind: 'chapter'; chapter: number }
  | { kind: 'group'; group: string };

export type Tap =
  | { kind: 'open-verse'; star: number }
  | { kind: 'link-to'; star: number }
  | { kind: 'zoom-chapter'; chapter: number }
  | { kind: 'open-group'; group: string }
  | { kind: 'none' }
  /** Nothing solid there: try for a line, and otherwise close what is open. */
  | { kind: 'empty' };

/** A finger can't pick one star out of the whole sky, so far out it picks chapters.
 * A long chapter that fills a phone is just closer than this. */
export const FAR = 0.34;

export const isFar = (l: Pick<Landing, 'touch' | 'zoom' | 'focused'>) => l.touch && l.zoom < FAR && !l.focused;

/** How far a press may wander and still be a tap. */
export const slop = (touch: boolean) => (touch ? 9 : 5);

/** A star wins over the empty room around a name, but not over its letters. */
export const onStar = (l: Landing) => l.star !== null && !isFar(l) && !(l.name && l.onLetters);

/** What dragging from here does. */
export function dragFrom(l: Landing): Drag {
  if (l.space || l.linking) return { kind: 'pan' };
  const far = isFar(l);
  if (onStar(l) && l.star !== null) {
    return l.tool === 'move' ? { kind: 'star', star: l.star } : { kind: 'pull', star: l.star };
  }
  // A name moves its constellation whichever tool is in hand.
  if (l.name) {
    if ('group' in l.name) return { kind: 'group', group: l.name.group };
    return { kind: 'chapter', chapter: l.name.chapter };
  }
  if (l.tool === 'move' && !far && !l.focused && l.insideChapter !== null) {
    return { kind: 'chapter', chapter: l.insideChapter };
  }
  return { kind: 'pan' };
}

/** What tapping here does. */
export function tapOn(l: Landing): Tap {
  if (l.space) return { kind: 'none' };
  const far = isFar(l);
  if (l.linking) {
    if (!far && l.star !== null) return { kind: 'link-to', star: l.star };
    return far && l.insideChapter !== null ? { kind: 'zoom-chapter', chapter: l.insideChapter } : { kind: 'empty' };
  }
  if (onStar(l) && l.star !== null) return { kind: 'open-verse', star: l.star };
  if (l.name) {
    return 'group' in l.name
      ? { kind: 'open-group', group: l.name.group }
      : { kind: 'zoom-chapter', chapter: l.name.chapter };
  }
  return far && l.insideChapter !== null ? { kind: 'zoom-chapter', chapter: l.insideChapter } : { kind: 'empty' };
}

/** What one turn of a wheel, or one step of two fingers on a trackpad, does. */
export type Wheel = { kind: 'zoom'; by: number } | { kind: 'pan'; dx: number; dy: number };

type WheelStep = Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey' | 'metaKey' | 'shiftKey'>;

/**
 * Scrolling moves the sky, and a pinch, or Cmd or Ctrl with the wheel, zooms.
 * Browsers report a pinch as a wheel with Ctrl, in much smaller steps than a
 * real wheel, so `ctrlHeld` says whether the key itself is down.
 */
export function wheelDoes(e: WheelStep, ctrlHeld: boolean, page: number): Wheel {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? page : 1;
  const [dx, dy] = [e.deltaX * unit, e.deltaY * unit];
  if (e.ctrlKey || e.metaKey) {
    const pinch = e.ctrlKey && !ctrlHeld;
    const d = Math.max(-1, Math.min(1, (dy || dx) / (pinch ? 40 : 160)));
    return { kind: 'zoom', by: Math.exp(-d * (pinch ? 0.44 : 0.4)) };
  }
  // Some browsers turn a wheel sideways by themselves when Shift is down.
  return e.shiftKey && dx === 0 ? { kind: 'pan', dx: -dy, dy: 0 } : { kind: 'pan', dx: dx ? -dx : 0, dy: dy ? -dy : 0 };
}
