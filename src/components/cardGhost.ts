/**
 * The card in the reader's hand while it is over the study panel.
 *
 * A canvas card cannot leave the canvas: it is cut off at the edge, and it is
 * as large or small as the zoom makes it. So over the panel a copy takes its
 * place, at one readable size that leaves the outline visible around it.
 */
const SIZE_OVER_PANEL = 0.6;
const RETURN_MS = 280;

export interface CardGhost {
  move: (x: number, y: number) => void;
  /** Glide to where the card belongs, then disappear. */
  goHome: (x: number, y: number, zoom: number) => Promise<void>;
  remove: () => void;
}

/** `grab` is where the card is held, in its own pixels. `count` cards move together. */
export function cardGhost(card: HTMLElement, grab: { x: number; y: number }, zoom: number, count: number): CardGhost {
  const outer = document.createElement('div');
  outer.className = 'card-ghost';
  outer.setAttribute('aria-hidden', 'true');
  const inner = document.createElement('div');
  inner.style.cssText = `position:absolute;left:${-grab.x}px;top:${-grab.y}px;width:${card.offsetWidth}px;transform-origin:${grab.x}px ${grab.y}px`;
  const copy = card.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.react-flow__handle, .node-remove').forEach((el) => el.remove());
  inner.append(copy);
  if (count > 1) {
    const badge = document.createElement('span');
    badge.className = 'card-ghost-count';
    badge.textContent = `${count} verses`;
    inner.append(badge);
  }
  outer.append(inner);
  document.body.append(outer);

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  inner.style.transform = `scale(${SIZE_OVER_PANEL})`;
  if (!still) inner.animate?.([{ transform: `scale(${zoom})` }, {}], { duration: 160, easing: 'ease-out' });

  const at = (x: number, y: number) => `translate(${x}px, ${y}px)`;
  return {
    move(x, y) {
      outer.style.transform = at(x, y);
    },
    async goHome(x, y, homeZoom) {
      if (!still && outer.animate) {
        const timing = { duration: RETURN_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' } as const;
        inner.animate([{}, { transform: `scale(${homeZoom})` }], timing);
        await outer.animate([{}, { transform: at(x, y) }], timing).finished.catch(() => {});
      }
      outer.remove();
    },
    remove: () => outer.remove(),
  };
}
