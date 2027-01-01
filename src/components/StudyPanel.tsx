import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent, type Ref } from 'react';
import type { Edge } from 'reactflow';
import { ChevronDown, Copy, FileText, GripVertical, Plus, X } from 'lucide-react';
import { getTypeColor, getTypeLabel, type ConnectionTypeDef } from '../connectionTypes.js';
import { getVerse } from '../data/index.js';
import { useBottomSheet } from '../hooks/useBottomSheet.js';
import type { Notes } from '../notes.js';
import { LINK_REASON_MAX, reasonOf, typeOfEdge } from '../reasons.js';
import {
  addHeading, CONCLUSION_MAX, HEADING_MAX, moveHeading, placeVerse, QUESTION_MAX, reasonFor, removeHeading,
  renameHeading, setConclusion, setQuestion, setReason, VERSE_REASON_MAX, viewOf, type Study,
} from '../study.js';
import { linksBetween } from '../studyOutline.js';
import BeforeMove from './BeforeMove.js';
import LiveField from './LiveField.js';
import { RowMotion, type Space } from './rowMotion.js';
import './VerseDetail.css';
import './StudyPanel.css';

interface StudyPanelProps {
  study: Study;
  /** Verses on the canvas, in the order they were added. */
  verses: readonly string[];
  edges: readonly Edge[];
  connectionTypes: ConnectionTypeDef[];
  /** "My note" on each verse, offered as a start for its reason. */
  notes: Notes;
  /** "Saved", "Saving…", or what went wrong. */
  status: string;
  isMobile: boolean;
  /** A verse is open over the panel. */
  covered: boolean;
  onEdit: (edit: (study: Study) => Study, field?: string) => void;
  onLinkReason: (edgeId: string, text: string) => void;
  onShowVerse: (verseId: string) => void;
  /** Take a verse out of the study: its row, its reason, its card and its lines. */
  onRemoveVerse: (verseId: string) => void;
  onCopy: () => void;
  onPdf: () => Promise<void>;
  onClose: () => void;
  /** A verse dropped here from the chapters. */
  onDropVerse: (verseId: string, spot: Spot) => void;
  dropZone?: Ref<StudyDropZone>;
}

/** The panel as a place to drop a card carried over from the canvas. */
export interface StudyDropZone {
  /** The card is at this point of the screen. True when that is on the panel. */
  over: (x: number, y: number, verseId: string) => boolean;
  /** Let go. The place it was over, or null when that was none. */
  drop: () => Spot | null;
}

type Kind = 'verse' | 'heading';
interface Held {
  kind: Kind;
  id: string;
}
/** Where a dragged row would land: under a heading (null: not placed), before a row (null: last). */
export interface Spot {
  heading: string | null;
  before: string | null;
}

const LOOSE = '';
/** How close to the top or bottom a drag starts to scroll the outline, and how fast at most. */
const SCROLL_ZONE = 56;
const SCROLL_STEP = 14;
/** How far the pointer moves before it lets go of a list that slid away under it. */
const HOLD = 24;
/** The space between two rows, and between two headings. */
const ROW_GAP = 8;
const HEADING_GAP = 16;
const themeOf = (id: string) => getVerse(id)?.theme ?? '';

export default function StudyPanel({
  study, verses, edges, connectionTypes, notes, status, isMobile, covered,
  onEdit, onLinkReason, onShowVerse, onRemoveVerse, onCopy, onPdf, onClose, onDropVerse, dropZone,
}: StudyPanelProps) {
  const { sheetClassName, sheetStyle, grabberProps, snap, setSnap } = useBottomSheet({ enabled: isMobile, onClose });
  const view = viewOf(study, verses);
  const panelRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [said, setSaid] = useState('');
  const [shown, setShown] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ row: Held; spot: Spot | null; guest: boolean } | null>(null);
  const press = useRef<{ row: Held; y: number; from: number; middle: number } | null>(null);
  const [motion] = useState(() => new RowMotion(scrollRef));
  const slotRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);

  // Scroll the outline for as long as a drag is held near its top or bottom.
  const hold = useRef<{ y: number; look: () => void; frame: number } | null>(null);
  const holdAt = (y: number, look: () => void) => {
    if (hold.current) {
      Object.assign(hold.current, { y, look });
      return;
    }
    const tick = () => {
      const now = hold.current;
      const root = scrollRef.current;
      if (!now || !root) return;
      const box = root.getBoundingClientRect();
      const deep = Math.max(box.top + SCROLL_ZONE - now.y, 0) - Math.max(now.y - box.bottom + SCROLL_ZONE, 0);
      if (deep !== 0) {
        const was = root.scrollTop;
        root.scrollTop -= Math.sign(deep) * Math.max(2, Math.min(1, Math.abs(deep) / SCROLL_ZONE) * SCROLL_STEP);
        if (root.scrollTop !== was) now.look();
      }
      now.frame = requestAnimationFrame(tick);
    };
    hold.current = { y, look, frame: requestAnimationFrame(tick) };
  };
  const release = () => {
    if (hold.current) cancelAnimationFrame(hold.current.frame);
    hold.current = null;
    setDrag(null);
  };
  useEffect(() => () => {
    if (hold.current) cancelAnimationFrame(hold.current.frame);
  }, []);

  const linksAfter = (ids: readonly string[], i: number) =>
    ids[i + 1] ? linksBetween(edges, ids[i], ids[i + 1]) : [];
  // Everything that decides where the rows are, apart from what is typed in them.
  const order = [
    ...view.sections.map(
      ({ heading, verses: ids }) =>
        `${heading.id}: ${ids.map((id, i) => [id, ...linksAfter(ids, i).map((e) => e.id)].join(' ')).join(', ')}`,
    ),
    view.loose.join(', '),
  ].join('\n');

  // A row that moves to another list is drawn anew there; keep the keyboard on
  // it. The change comes back through the canvas, so this holds until it has.
  const focus = useRef<{ on: string; order: string } | null>(null);
  const keepFocus = (on: string) => {
    focus.current = { on, order };
  };
  const focused = () =>
    focus.current ? scrollRef.current?.querySelector<HTMLElement>(focus.current.on) ?? null : null;
  useEffect(() => {
    if (!focus.current) return;
    focused()?.focus({ preventScroll: true });
    if (focus.current.order !== order) focus.current = null;
  });

  const titleOf = (id: string | null) =>
    id === null ? 'Not placed yet' : study.outline.find((h) => h.id === id)?.title || 'untitled topic';
  const gripOf = (row: Held) => `[data-grip="${row.kind}-${CSS.escape(row.id)}"]`;

  const place = (verse: string, to: Spot, thenOn = gripOf({ kind: 'verse', id: verse })) => {
    keepFocus(thenOn);
    onEdit((s) => placeVerse(s, verse, to.heading, to.before));
    setSaid(`${verse}: ${to.heading === null ? 'not placed yet' : `under ${titleOf(to.heading)}`}`);
  };

  const step = (row: Held, up: boolean) => {
    if (row.kind === 'heading') {
      const all = study.outline.map((h) => h.id);
      const at = all.indexOf(row.id);
      if (up ? at === 0 : at === all.length - 1) return;
      const before = up ? all[at - 1] : all[at + 2] ?? null;
      keepFocus(gripOf(row));
      onEdit((s) => moveHeading(s, row.id, before));
      setSaid(`${titleOf(row.id)}: topic ${up ? at : at + 2} of ${all.length}`);
      return;
    }
    const lists = view.sections.map((s) => ({ id: s.heading.id, verses: s.verses }));
    const here = lists.findIndex((l) => l.verses.includes(row.id));
    if (here < 0) {
      // Not placed: up leads to the end of the last heading.
      if (up && lists.length) place(row.id, { heading: lists[lists.length - 1].id, before: null });
      return;
    }
    const list = lists[here].verses;
    const at = list.indexOf(row.id);
    if (up && at > 0) place(row.id, { heading: lists[here].id, before: list[at - 1] });
    else if (!up && at < list.length - 1) place(row.id, { heading: lists[here].id, before: list[at + 2] ?? null });
    else if (up && here > 0) place(row.id, { heading: lists[here - 1].id, before: null });
    else if (!up && here < lists.length - 1) {
      place(row.id, { heading: lists[here + 1].id, before: lists[here + 1].verses[0] ?? null });
    } else if (!up) place(row.id, { heading: null, before: null });
  };

  const onGripKey = (row: Held) => (e: KeyboardEvent) => {
    const holding = held?.kind === row.kind && held.id === row.id;
    const name = row.kind === 'verse' ? row.id : titleOf(row.id);
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      setHeld(holding ? null : row);
      setSaid(holding ? `${name} dropped` : `${name} picked up. Use the up and down arrow keys.`);
    } else if (!holding) {
      return;
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      step(row, e.key === 'ArrowUp');
    } else if (e.key === 'Escape') {
      setHeld(null);
      setSaid(`${name} dropped`);
    } else {
      if (e.key === 'Tab') setHeld(null);
      return;
    }
    e.stopPropagation();
  };

  const remove = (id: string) => {
    const rows = [...view.sections.flatMap((s) => s.verses), ...view.loose];
    const at = rows.indexOf(id);
    const next = rows[at + 1] ?? rows[at - 1];
    // The keyboard goes on to the next row, so it is never left nowhere.
    keepFocus(next ? gripOf({ kind: 'verse', id: next }) : '.study-add');
    setHeld(null);
    onRemoveVerse(id);
  };
  const onRowKey = (id: string) => (e: KeyboardEvent<HTMLElement>) => {
    // The key a Mac calls "delete" is Backspace.
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as HTMLElement).closest('textarea, input, select')) return;
    e.preventDefault();
    // Not for the canvas too, which deletes the cards selected there.
    e.stopPropagation();
    remove(id);
  };

  const show = (row: Held, spot: Spot | null, guest = false) =>
    setDrag((d) =>
      d?.row.id === row.id && d.spot?.heading === spot?.heading && d.spot?.before === spot?.before
        ? d
        : { row, spot, guest },
    );

  /** Dropped here, nothing would change. */
  const isHome = (row: Held, { heading, before }: Spot): boolean => {
    const ids =
      row.kind === 'heading'
        ? study.outline.map((h) => h.id)
        : heading === null
          ? null
          : view.sections.find((s) => s.heading.id === heading)?.verses ?? [];
    // Verses without a place have no order of their own.
    if (!ids) return view.loose.includes(row.id);
    const at = ids.indexOf(row.id);
    return at >= 0 && (before === row.id || before === (ids[at + 1] ?? null));
  };

  /** The space to open for a row at this spot. */
  const spaceFor = (row: Held, spot: Spot): Space | null => {
    const own = motion.find(`${row.kind}-${row.id}`);
    if (own && isHome(row, spot)) {
      return { top: motion.boxOf(own).top, height: own.offsetHeight, first: null, shift: 0 };
    }
    if (row.kind === 'heading') {
      const first = motion.find(spot.before === null ? 'add' : `heading-${spot.before}`);
      const height = own?.offsetHeight ?? 0;
      return first && { top: motion.boxOf(first).top, height, first, shift: height + HEADING_GAP };
    }
    const list = scrollRef.current?.querySelector(`[data-list="${CSS.escape(spot.heading ?? LOOSE)}"]`);
    if (!list) return null;
    const all = [...scrollRef.current!.querySelectorAll<HTMLElement>('[data-slide]')];
    const last = [...list.querySelectorAll<HTMLElement>('[data-slide]')].at(-1);
    const after = last ? all[all.indexOf(last) + 1] ?? null : null;
    const height = (own ?? scrollRef.current!.querySelector<HTMLElement>('.study-verse'))?.offsetHeight ?? 72;
    if (last?.classList.contains('study-empty')) {
      const shift = Math.max(0, height - last.offsetHeight);
      return { top: motion.boxOf(last).top, height, first: after, shift, instead: last };
    }
    // Without a place, a verse comes where it is in the order of the canvas.
    const before =
      spot.heading === null
        ? view.loose.find((v) => verses.includes(row.id) && verses.indexOf(v) > verses.indexOf(row.id))
        : spot.before;
    const first = before ? motion.find(`verse-${before}`) : null;
    if (first) return { top: motion.boxOf(first).top, height, first, shift: height + ROW_GAP };
    return last ? { top: motion.boxOf(last).bottom + ROW_GAP, height, first: after, shift: height + ROW_GAP } : null;
  };

  // Going down to the next list closes the space above it, so that list slides
  // up from under the pointer. It stays the one until the pointer moves on.
  const opened = useRef<{ heading: string | null; space: Space } | null>(null);
  const pointedAt = useRef(0);
  const heldAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    const slot = slotRef.current;
    const space = drag?.spot ? spaceFor(drag.row, drag.spot) : null;
    const was = opened.current;
    opened.current = drag?.spot && space ? { heading: drag.spot.heading, space } : null;
    if (!opened.current) heldAt.current = null;
    else if (was && was.heading !== opened.current.heading) {
      heldAt.current = was.space.shift > 0 && was.space.top < opened.current.space.top ? pointedAt.current : null;
    }
    if (drag) motion.open(space);
    else motion.close();
    if (!slot) return;
    slot.hidden = !space;
    if (!space) return;
    slot.style.top = `${space.top}px`;
    slot.style.height = `${space.height}px`;
    // Only a new spot opens a new space, not whatever else is drawn again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag]);

  /** The place under the pointer: the nearest list, then the row it is above. */
  const spotAt = (kind: Kind, clientY: number, middle: number): Spot | null => {
    const root = scrollRef.current;
    if (!root) return null;
    if (kind === 'verse') return spotIn(clientY, Infinity, middle);
    const y = motion.laidOutAt(middle);
    if (y === null) return drag?.spot ?? null;
    const row = [...root.querySelectorAll<HTMLElement>('[data-heading]')].find((r) => isAbove(y, r));
    return { heading: null, before: row?.dataset.heading ?? null };
  };
  const isAbove = (y: number, el: HTMLElement) => {
    const b = motion.boxOf(el);
    return y < (b.top + b.bottom) / 2;
  };

  /**
   * The place for a verse at this height, in a list no further away than `reach`.
   * The pointer says which list, the middle of a row in the hand where in it.
   */
  const spotIn = (clientY: number, reach: number, middle = clientY): Spot | null => {
    const seen = motion.seenAt(clientY);
    pointedAt.current = seen;
    if (heldAt.current !== null && Math.abs(seen - heldAt.current) <= HOLD) return drag?.spot ?? null;
    heldAt.current = null;
    const y = motion.laidOutAt(clientY);
    // In the open space: that is the place.
    const at = motion.laidOutAt(middle);
    if (y === null || at === null) return drag?.spot ?? null;
    // Past every list as they are now, but the space there closes as we leave it.
    return spotNear(y, reach, at) ?? spotNear(seen, reach, motion.seenAt(middle));
  };
  const spotNear = (y: number, reach: number, middle: number): Spot | null => {
    const root = scrollRef.current;
    if (!root) return null;
    let best: { el: HTMLElement; far: number } | null = null;
    for (const el of root.querySelectorAll<HTMLElement>('[data-list]')) {
      // Its title counts as part of a list.
      const b = motion.boxOf(el.closest<HTMLElement>('[data-heading], section') ?? el);
      const far = y < b.top ? b.top - y : y > b.bottom ? y - b.bottom : 0;
      if (!best || far < best.far) best = { el, far };
    }
    if (!best || best.far > reach) return null;
    const heading = best.el.dataset.list || null;
    // Verses without a place have no order of their own.
    const row =
      heading === null
        ? undefined
        : [...best.el.querySelectorAll<HTMLElement>('.study-verse')].find((r) => isAbove(middle, r));
    return { heading, before: row?.closest<HTMLElement>('[data-verse]')?.dataset.verse ?? null };
  };

  // A verse carried in from outside the panel: a card from the canvas, or a row
  // from the chapters. Unlike a row of the outline, it only lands on a list.
  const visitor = useRef<{ x: number; y: number; id: string } | null>(null);
  const visitorSpot = (): Spot | null => {
    const v = visitor.current;
    const box = scrollRef.current?.getBoundingClientRect();
    if (!v || !box || v.y < box.top || v.y > box.bottom) return null;
    return spotIn(v.y, 8);
  };
  const visit = (x: number, y: number, id: string): boolean => {
    const box = panelRef.current?.getBoundingClientRect();
    if (covered || isMobile || !box || x < box.left || x > box.right || y < box.top || y > box.bottom) {
      if (visitor.current) leave();
      return false;
    }
    visitor.current = { x, y, id };
    const look = () => show({ kind: 'verse', id }, visitorSpot(), true);
    holdAt(y, look);
    look();
    return true;
  };
  const leave = () => {
    visitor.current = null;
    release();
  };
  const land = (id: string): Spot | null => {
    const spot = visitorSpot();
    if (spot && visitor.current) motion.arriveFrom(`verse-${id}`, visitor.current.y);
    leave();
    if (spot) setSaid(`${id}: ${spot.heading === null ? 'not placed yet' : `under ${titleOf(spot.heading)}`}`);
    return spot;
  };
  useImperativeHandle(dropZone, () => ({
    over: visit,
    drop: () => (visitor.current ? land(visitor.current.id) : null),
  }));

  // Browsers keep what is being dragged secret until it is dropped, but not its kind.
  const fromChapters = (e: DragEvent) => e.dataTransfer.types.includes('verseid');
  const overFromChapters = (e: DragEvent) => {
    if (!fromChapters(e)) return;
    visit(e.clientX, e.clientY, '');
    if (!visitorSpot()) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const chapterDrag = {
    // Rows slide under a pointer that holds still, so what it is over changes.
    onDragEnter: overFromChapters,
    onDragOver: overFromChapters,
    onDragLeave: (e: DragEvent<HTMLElement>) => {
      if (visitor.current && !e.currentTarget.contains(e.relatedTarget as Node | null)) leave();
    },
    onDrop: (e: DragEvent) => {
      if (!fromChapters(e)) return;
      e.preventDefault();
      const id = e.dataTransfer.getData('verseId');
      const spot = land(id);
      if (spot && id) onDropVerse(id, spot);
    },
  };

  const grip = (row: Held, label: string) => ({
    type: 'button' as const,
    className: 'study-grip',
    'data-grip': `${row.kind}-${row.id}`,
    'aria-label': label,
    'aria-pressed': held?.kind === row.kind && held.id === row.id,
    title: 'Drag to move, or press Space and use the arrow keys',
    onKeyDown: onGripKey(row),
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const own = motion.find(`${row.kind}-${row.id}`)?.getBoundingClientRect();
      press.current = {
        row,
        y: e.clientY,
        from: motion.seenAt(e.clientY),
        // The grip is at the top of the row, but its middle decides where it lands.
        middle: own ? own.top + own.height / 2 - e.clientY : 0,
      };
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      const p = press.current;
      if (!p || (!drag && Math.abs(e.clientY - p.y) < 5)) return;
      const y = e.clientY;
      const look = () => {
        motion.lift(`${p.row.kind}-${p.row.id}`, motion.seenAt(y) - p.from);
        show(p.row, spotAt(p.row.kind, y, y + p.middle));
      };
      holdAt(y, look);
      look();
    },
    onPointerUp: () => {
      press.current = null;
      release();
      const spot = drag?.spot;
      if (!spot || isHome(row, spot)) return;
      if (row.kind === 'heading') {
        keepFocus(gripOf(row));
        onEdit((s) => moveHeading(s, row.id, spot.before));
      } else place(row.id, spot);
    },
    onPointerCancel: () => {
      press.current = null;
      release();
    },
  });

  const isDragged = (kind: Kind, id: string) => drag?.row.kind === kind && drag.row.id === id;
  const isMoving = (kind: Kind, id: string) =>
    (held?.kind === kind && held.id === id) || (isDragged(kind, id) && !drag?.guest);

  const verseRow = (id: string) => {
    const reason = reasonFor(study, id);
    const note = notes[id]?.text;
    return (
      <div
        data-slide={`verse-${id}`}
        className={`study-verse ${isMoving('verse', id) ? 'is-held' : ''} ${isDragged('verse', id) && drag?.guest ? 'is-away' : ''} ${shown === id ? 'is-shown' : ''}`}
        onKeyDown={onRowKey(id)}
      >
        <button {...grip({ kind: 'verse', id }, `Move ${id}`)}>
          <GripVertical size={14} aria-hidden="true" />
        </button>
        <div className="study-card">
          <button
            type="button"
            className="study-go"
            title="Show the card on the canvas"
            onClick={() => {
              setShown(id);
              if (snap === 'expanded') setSnap('peek');
              onShowVerse(id);
            }}
          >
            <b>{id}</b>
            <span>{themeOf(id)}</span>
          </button>
          <LiveField
            label={`Why ${id} belongs here`}
            placeholder="Why does this verse belong here?"
            value={reason}
            maxLength={VERSE_REASON_MAX}
            onChange={(text) => onEdit((s) => setReason(s, id, text), `reason:${id}`)}
          />
          {note && !reason && (
            <button type="button" className="study-link" onClick={() => onEdit((s) => setReason(s, id, note))}>
              Start from my note
            </button>
          )}
          {isMobile && view.loose.includes(id) && study.outline.length > 0 && (
            <span className="study-move">
              <span aria-hidden="true">
                Move to…
                <ChevronDown size={14} />
              </span>
              {/* The phone's own list of choices, under a small button */}
              <select
                aria-label={`Move ${id} to a topic`}
                value=""
                onChange={(e) => {
                  // On to the next verse without a place, or along with the last one.
                  const next = view.loose[view.loose.indexOf(id) + 1] ?? view.loose.find((v) => v !== id);
                  place(
                    id,
                    { heading: e.target.value, before: null },
                    next ? `[data-verse="${next}"] .study-move select` : undefined,
                  );
                }}
              >
                <option value="" disabled>Move to…</option>
                {study.outline.map((h) => (
                  <option key={h.id} value={h.id}>{h.title || 'Untitled topic'}</option>
                ))}
              </select>
            </span>
          )}
          <button
            type="button"
            className="study-remove"
            onClick={() => remove(id)}
            aria-label={`Remove ${id} from the study`}
            title="Remove from the study"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };

  const list = (heading: string | null, ids: readonly string[], empty: string) => (
    <ul className="study-list" data-list={heading ?? LOOSE}>
      {ids.length === 0 && (
        <li className="study-empty" data-slide={`empty-${heading ?? LOOSE}`}>{empty}</li>
      )}
      {ids.map((id, i) => (
        <li key={id} data-verse={id} className={drag && isDragged('verse', id) ? 'is-leaving' : undefined}>
          {verseRow(id)}
          {heading !== null &&
            linksAfter(ids, i).map((e) => (
              <div key={e.id} className="study-conn" data-slide={`link-${e.id}`}>
                <i style={{ background: getTypeColor(connectionTypes, typeOfEdge(e)) }} aria-hidden="true" />
                <strong>{getTypeLabel(connectionTypes, typeOfEdge(e))}</strong>
                <LiveField
                  label={`Why ${e.source} and ${e.target} are connected`}
                  placeholder="Why are these connected?"
                  value={reasonOf(e)}
                  maxLength={LINK_REASON_MAX}
                  onChange={(text) => onLinkReason(e.id, text)}
                />
              </div>
            ))}
        </li>
      ))}
    </ul>
  );

  const add = () => {
    const id = `h${Date.now().toString(36)}`;
    onEdit((s) => addHeading(s, id));
    keepFocus(`[data-heading="${id}"] textarea`);
  };

  const top = (
    <div className="study-top">
      <span className="vd-label">Study</span>
      <span className="study-status" role="status">{status}</span>
      <button
        type="button"
        className="vd-close"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onClose}
        aria-label="Close study"
      >
        <X size={18} />
      </button>
    </div>
  );

  return (
    <aside
      ref={panelRef}
      {...chapterDrag}
      className={`verse-detail study-panel ${isMobile ? `mobile-bottom-sheet ${sheetClassName}` : ''} ${covered ? 'is-covered' : ''}`}
      style={isMobile ? sheetStyle : undefined}
      aria-label="Study"
      inert={covered}
    >
      {isMobile ? (
        <div className="bottom-sheet-top" {...grabberProps}>
          <div className="bottom-sheet-handle" aria-hidden="true" />
          {top}
        </div>
      ) : (
        top
      )}

      <div className="study-scroll" ref={scrollRef}>
        <LiveField
          className="study-question"
          label="Question"
          placeholder="What do you want to find out?"
          value={study.question}
          maxLength={QUESTION_MAX}
          singleLine
          onChange={(text) => onEdit((s) => setQuestion(s, text), 'question')}
        />

        <section className="study-block" aria-labelledby="study-outline">
          <h3 id="study-outline" className="vd-label">Your answer</h3>
          {study.outline.length === 0 && (
            <p className="study-empty" data-slide="hint">Group your verses by topic. Each topic is one part of your answer.</p>
          )}
          {view.sections.map(({ heading, verses: ids }) => (
            <div
              key={heading.id}
              className={`study-section ${isMoving('heading', heading.id) ? 'is-held' : ''}`}
              data-heading={heading.id}
            >
              <div className="study-heading" data-slide={`heading-${heading.id}`}>
                <button {...grip({ kind: 'heading', id: heading.id }, `Move topic ${heading.title}`.trim())}>
                  <GripVertical size={14} aria-hidden="true" />
                </button>
                <LiveField
                  label="Topic"
                  placeholder="Name this topic, like: The self goes on"
                  value={heading.title}
                  maxLength={HEADING_MAX}
                  singleLine
                  onChange={(text) => onEdit((s) => renameHeading(s, heading.id, text), `heading:${heading.id}`)}
                />
                <button
                  type="button"
                  className="study-remove"
                  onClick={() => {
                    onEdit((s) => removeHeading(s, heading.id));
                    setSaid(`Topic removed. ${ids.length ? 'Its verses are under Not placed yet.' : ''}`);
                  }}
                  aria-label={`Remove topic ${heading.title}`.trim()}
                  title="Remove this topic. Its verses stay in the study."
                >
                  <X size={14} />
                </button>
              </div>
              {list(
                heading.id,
                ids,
                isMobile ? 'Move a verse here.' : 'Drag a verse here, from the canvas or the chapters.',
              )}
            </div>
          ))}
          <div data-slide="add">
            <button type="button" className="study-link study-add" onClick={add}>
              <Plus size={14} aria-hidden="true" />
              Add a topic
            </button>
          </div>
        </section>

        <section className="study-block" aria-labelledby="study-loose">
          <h3 id="study-loose" className="vd-label muted" data-slide="loose">Not placed yet ({view.loose.length})</h3>
          {list(
            null,
            view.loose,
            verses.length === 0
              ? 'Verses you add to the canvas land here.'
              : 'Every verse has a place. Verses you add to the canvas land here.',
          )}
        </section>

        <section className="study-block" aria-labelledby="study-conclusion" data-slide="conclusion">
          <h3 id="study-conclusion" className="vd-label">Conclusion</h3>
          <LiveField
            className="study-conclusion"
            label="Conclusion"
            placeholder="What did you find out?"
            value={study.conclusion.text}
            maxLength={CONCLUSION_MAX}
            onChange={(text) => onEdit((s) => setConclusion(s, text), 'conclusion')}
          />
        </section>
        <div className="study-slot" ref={slotRef} aria-hidden="true" hidden />
        <BeforeMove motion={motion} order={order} follow={() => (isMobile ? null : focused()?.closest<HTMLElement>('[data-slide]') ?? null)} />
      </div>

      <div className="study-foot">
        <button type="button" className="study-button" onClick={onCopy}>
          <Copy size={15} aria-hidden="true" />
          Copy outline
        </button>
        <button
          type="button"
          className="study-button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void onPdf().finally(() => setBusy(false));
          }}
        >
          <FileText size={15} aria-hidden="true" />
          PDF
        </button>
      </div>
      <div className="vd-visually-hidden" aria-live="assertive">{said}</div>
    </aside>
  );
}
