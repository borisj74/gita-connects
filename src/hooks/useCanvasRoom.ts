import { useLayoutEffect, useState, type RefObject } from 'react';
import { roomClasses, searchRoom, type SearchRoom } from '../canvasRoom.js';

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

/** How search fits in the top row now, with a panel over `covered` px of the canvas. */
export function useSearchRoom(row: RefObject<HTMLElement | null>, covered: number): SearchRoom {
  const [room, setRoom] = useState<SearchRoom>('field');
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const look = () => { if (el.clientWidth) setRoom(searchRoom(el.clientWidth, covered)); };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, [row, covered]);
  return room;
}
