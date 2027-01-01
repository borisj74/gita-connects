import type { RefObject } from 'react';

/**
 * Soft moves for the rows of the study outline.
 *
 * Everything that can move is marked `data-slide="<key>"`, and none of those
 * contain each other. Rows only ever move by `transform`, which leaves the
 * layout under them alone. That keeps a long outline smooth, and it is why a
 * drag never flickers: the place under the pointer is read from the layout,
 * so it does not depend on how far the rows have slid.
 */
export const OPEN_MS = 180;
export const SETTLE_MS = 220;
const LEAVE_MS = 140;
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** An open space, measured from the top of the scrolled content. */
export interface Space {
  top: number;
  height: number;
  /** The first row that makes way. Null: there is none below. */
  first: HTMLElement | null;
  /** How far it, and every row after it, moves down. */
  shift: number;
  /** The "drag a verse here" box the space takes the place of. */
  instead?: HTMLElement | null;
}

interface Seen {
  el: HTMLElement;
  box: DOMRect;
}
export type Positions = Map<string, Seen>;

const isRow = (key: string) => key.startsWith('verse-') || key.startsWith('heading-');
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class RowMotion {
  private root: RefObject<HTMLElement | null>;
  private offsets = new Map<HTMLElement, number>();
  private space: Space | null = null;
  private lifted: HTMLElement | null = null;
  private arrival: { key: string; y: number; at: number } | null = null;
  private tidy = 0;

  constructor(root: RefObject<HTMLElement | null>) {
    this.root = root;
  }

  private rows(): HTMLElement[] {
    return [...(this.root.current?.querySelectorAll<HTMLElement>('[data-slide]') ?? [])];
  }

  find(key: string): HTMLElement | null {
    return this.root.current?.querySelector<HTMLElement>(`[data-slide="${CSS.escape(key)}"]`) ?? null;
  }

  /** Where an element is laid out in the scrolled content, wherever it has slid to. */
  boxOf(el: HTMLElement): { top: number; bottom: number } {
    let top = 0;
    let at: HTMLElement | null = el;
    while (at && at !== this.root.current) {
      top += at.offsetTop;
      at = at.offsetParent as HTMLElement | null;
    }
    return { top, bottom: top + el.offsetHeight };
  }

  /** A height on the screen, in the scrolled content as the reader sees it. */
  seenAt(clientY: number): number {
    const root = this.root.current;
    return root ? clientY - root.getBoundingClientRect().top + root.scrollTop : 0;
  }

  /** The same height in the layout, or null when it is inside the open space. */
  laidOutAt(clientY: number): number | null {
    const y = this.seenAt(clientY);
    const s = this.space;
    if (!s || y < s.top) return y;
    return y <= s.top + s.height ? null : y - s.shift;
  }

  private slide(el: HTMLElement, by: number, ms: number) {
    if ((this.offsets.get(el) ?? 0) === by) return;
    this.offsets.set(el, by);
    el.style.transition = ms ? `transform ${ms}ms ${EASE_OUT}` : 'none';
    el.style.transform = by ? `translateY(${by}px)` : '';
  }

  /** Keep a row in the hand, this far from its place. */
  lift(key: string, by: number) {
    this.lifted = this.find(key);
    if (this.lifted) this.slide(this.lifted, by, 0);
  }

  /** Slide the rows apart. Null closes them again, as far as they are apart. */
  open(space: Space | null) {
    const ms = calm() ? 0 : OPEN_MS;
    this.space?.instead?.removeAttribute('data-filled');
    space?.instead?.setAttribute('data-filled', '');
    this.space = space;
    let below = false;
    for (const el of this.rows()) {
      if (el === space?.first) below = true;
      if (el !== this.lifted) this.slide(el, space && below ? space.shift : 0, ms);
    }
  }

  /** The drag is over: whatever was not dropped somewhere goes back. */
  close() {
    const row = this.lifted;
    this.lifted = null;
    if (!row && !this.space) return;
    if (row) row.style.zIndex = '2';
    this.open(null);
    this.tidyAfter(OPEN_MS);
  }

  /** The next change brings this row in from here, not from where it was. */
  arriveFrom(key: string, clientY: number) {
    this.arrival = { key, y: clientY, at: Date.now() };
  }

  /** Where every row is on the screen right now, in the middle of a move too. */
  positions(): Positions {
    return new Map(this.rows().map((el) => [el.dataset.slide!, { el, box: el.getBoundingClientRect() }]));
  }

  /** The rows changed places: slide each one from where it was. `follow` stays in view. */
  settle(before: Positions, follow: HTMLElement | null) {
    const root = this.root.current;
    if (!root) return;
    const rows = this.rows();
    for (const el of rows) {
      el.style.transition = 'none';
      el.style.transform = '';
    }
    this.offsets.clear();
    this.space?.instead?.removeAttribute('data-filled');
    this.space = null;
    const arrival = this.arrival && Date.now() - this.arrival.at < 500 ? this.arrival : null;
    this.arrival = null;

    const view = root.getBoundingClientRect();
    if (follow) {
      const b = follow.getBoundingClientRect();
      root.scrollTop += Math.min(0, b.top - view.top - 12) || Math.max(0, b.bottom - view.bottom + 12);
    }
    const kept = rows.filter((el) => isRow(el.dataset.slide!) && before.has(el.dataset.slide!));
    const another = kept.length === 0 && rows.some((el) => isRow(el.dataset.slide!)) && [...before.keys()].some(isRow);
    // A different study altogether is not a move.
    if (another || calm()) {
      this.tidyAfter(0);
      return;
    }

    const now = new Set(rows.map((el) => el.dataset.slide!));
    const boxes = rows.map((el) => el.getBoundingClientRect());
    const isSeen = (top: number, height: number) => top + height > view.top && top < view.bottom;
    const moving = rows.filter((el, i) => {
      const key = el.dataset.slide!;
      const { top, height } = boxes[i];
      const was = arrival?.key === key ? arrival.y - height / 2 : before.get(key)?.box.top;
      if (was === undefined) {
        el.style.opacity = '0';
        return true;
      }
      if (Math.abs(was - top) < 0.5 || (!isSeen(was, height) && !isSeen(top, height))) return false;
      el.style.transform = `translateY(${was - top}px)`;
      return true;
    });
    for (const [key, seen] of before) {
      if (!now.has(key) && !key.startsWith('empty-') && isSeen(seen.box.top, seen.box.height)) this.fadeOut(seen, root, view);
    }
    void root.offsetHeight;
    for (const el of moving) {
      el.style.transition = `transform ${SETTLE_MS}ms ${EASE_OUT}, opacity ${SETTLE_MS}ms ease-out`;
      el.style.transform = '';
      el.style.opacity = '';
    }
    this.tidyAfter(SETTLE_MS);
  }

  /** A row that is gone stays for a moment, behind the ones that close the gap. */
  private fadeOut({ el, box }: Seen, root: HTMLElement, view: DOMRect) {
    if (!el.animate || el.isConnected) return;
    el.removeAttribute('data-slide');
    el.inert = true;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = `position:absolute;z-index:-1;margin:0;top:${box.top - view.top + root.scrollTop}px;left:${box.left - view.left}px;width:${box.width}px;height:${box.height}px`;
    root.append(el);
    const gone = () => el.remove();
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE_MS, fill: 'forwards' }).finished.then(gone, gone);
  }

  private tidyAfter(ms: number) {
    clearTimeout(this.tidy);
    this.tidy = window.setTimeout(() => {
      for (const el of this.rows()) {
        if (el === this.lifted || this.space) continue;
        el.style.transition = '';
        el.style.zIndex = '';
      }
    }, ms + 40);
  }
}
