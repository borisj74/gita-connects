/**
 * What a press, a drag and a tap mean. Plain rules, no drawing: the engine asks
 * and then acts, and the tests ask the same questions.
 */

export type Tool = 'connect' | 'move';

/** Where a press landed. */
export interface Landing {
  tool: Tool;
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
  /** The chapter whose stars surround the press. */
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
  /** Nothing solid there: try for a line, and otherwise close what is open. */
  | { kind: 'empty' };

/** A finger can't pick one star out of the whole sky, so far out it picks chapters. */
export const FAR = 0.42;
/** Below this a finger can't take hold of a chapter's name either. */
const NAME_GRIP = 0.12;

export const isFar = (l: Pick<Landing, 'touch' | 'zoom' | 'focused'>) => l.touch && l.zoom < FAR && !l.focused;

/** How far a press may wander and still be a tap. */
export const slop = (touch: boolean) => (touch ? 9 : 5);

/** What dragging from here does. */
export function dragFrom(l: Landing): Drag {
  if (l.linking) return { kind: 'pan' };
  const far = isFar(l);
  if (l.star !== null && !far && !(l.name && l.onLetters)) {
    return l.tool === 'move' ? { kind: 'star', star: l.star } : { kind: 'pull', star: l.star };
  }
  // A name moves its constellation whichever tool is in hand.
  if (l.name) {
    if ('group' in l.name) return { kind: 'group', group: l.name.group };
    if (!l.touch || l.zoom > NAME_GRIP) return { kind: 'chapter', chapter: l.name.chapter };
  }
  if (l.tool === 'move' && !far && !l.focused && l.insideChapter !== null) {
    return { kind: 'chapter', chapter: l.insideChapter };
  }
  return { kind: 'pan' };
}

/** What tapping here does. */
export function tapOn(l: Landing): Tap {
  const far = isFar(l);
  if (l.linking) {
    if (!far && l.star !== null) return { kind: 'link-to', star: l.star };
    return far && l.insideChapter !== null ? { kind: 'zoom-chapter', chapter: l.insideChapter } : { kind: 'empty' };
  }
  if (l.star !== null && !far) return { kind: 'open-verse', star: l.star };
  if (l.name) {
    return 'group' in l.name
      ? { kind: 'open-group', group: l.name.group }
      : { kind: 'zoom-chapter', chapter: l.name.chapter };
  }
  return far && l.insideChapter !== null ? { kind: 'zoom-chapter', chapter: l.insideChapter } : { kind: 'empty' };
}
