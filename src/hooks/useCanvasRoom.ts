import { useLayoutEffect, useState, type RefObject } from 'react';
import { roomClasses } from '../canvasRoom.js';

/** Classes for the width the canvas has now. They change only when it passes a step. */
export function useCanvasRoom(canvas: RefObject<HTMLElement | null>): string {
  const [room, setRoom] = useState('');
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const watch = new ResizeObserver(([entry]) => setRoom(roomClasses(entry.contentRect.width)));
    watch.observe(el);
    return () => watch.disconnect();
  }, [canvas]);
  return room;
}
