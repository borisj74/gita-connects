import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Edge } from 'reactflow';
import { Copy, FileText, GripVertical, Plus, X } from 'lucide-react';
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
import LiveField from './LiveField.js';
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
  onCopy: () => void;
  onPdf: () => Promise<void>;
  onClose: () => void;
}

type Kind = 'verse' | 'heading';
interface Held {
  kind: Kind;
  id: string;
}
/** Where a dragged row would land: under a heading (null: not placed), before a row (null: last). */
interface Spot {
  heading: string | null;
  before: string | null;
}

const LOOSE = '';
const themeOf = (id: string) => getVerse(id)?.theme ?? '';

export default function StudyPanel({
  study, verses, edges, connectionTypes, notes, status, isMobile, covered,
  onEdit, onLinkReason, onShowVerse, onCopy, onPdf, onClose,
}: StudyPanelProps) {
  const { sheetClassName, sheetStyle, grabberProps, snap, setSnap } = useBottomSheet({ enabled: isMobile, onClose });
  const view = viewOf(study, verses);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [said, setSaid] = useState('');
  const [shown, setShown] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ row: Held; spot: Spot | null } | null>(null);
  const press = useRef<{ row: Held; y: number } | null>(null);
  const [busy, setBusy] = useState(false);

  // A row that moves to another list is drawn anew there; keep the focus on it.
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (!refocus.current) return;
    scrollRef.current?.querySelector<HTMLElement>(refocus.current)?.focus();
    refocus.current = null;
  });

  const titleOf = (id: string | null) =>
    id === null ? 'Not placed yet' : study.outline.find((h) => h.id === id)?.title || 'untitled heading';
  const gripOf = (row: Held) => `[data-grip="${row.kind}-${CSS.escape(row.id)}"]`;

  const place = (verse: string, to: Spot) => {
    onEdit((s) => placeVerse(s, verse, to.heading, to.before));
    setSaid(`${verse}: ${to.heading === null ? 'not placed yet' : `under ${titleOf(to.heading)}`}`);
  };

  const step = (row: Held, up: boolean) => {
    refocus.current = gripOf(row);
    if (row.kind === 'heading') {
      const order = study.outline.map((h) => h.id);
      const at = order.indexOf(row.id);
      if (up ? at === 0 : at === order.length - 1) return;
      const before = up ? order[at - 1] : order[at + 2] ?? null;
      onEdit((s) => moveHeading(s, row.id, before));
      setSaid(`${titleOf(row.id)}: heading ${up ? at : at + 2} of ${order.length}`);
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

  /** The place under the pointer: the nearest list, then the row it is above. */
  const spotAt = (kind: Kind, y: number): Spot | null => {
    const root = scrollRef.current;
    if (!root) return null;
    const above = (rows: Element[]) =>
      rows.find((r) => {
        const b = r.getBoundingClientRect();
        return y < b.top + b.height / 2;
      });
    if (kind === 'heading') {
      const row = above([...root.querySelectorAll('[data-heading]')]);
      return { heading: null, before: row?.getAttribute('data-heading') ?? null };
    }
    let best: { el: Element; far: number } | null = null;
    for (const el of root.querySelectorAll('[data-list]')) {
      const b = el.getBoundingClientRect();
      const far = y < b.top ? b.top - y : y > b.bottom ? y - b.bottom : 0;
      if (!best || far < best.far) best = { el, far };
    }
    if (!best) return null;
    const heading = best.el.getAttribute('data-list') || null;
    // Verses without a place have no order of their own.
    const row = heading === null ? undefined : above([...best.el.querySelectorAll('[data-verse]')]);
    return { heading, before: row?.getAttribute('data-verse') ?? null };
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
      press.current = { row, y: e.clientY };
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      const p = press.current;
      if (!p || (!drag && Math.abs(e.clientY - p.y) < 5)) return;
      const box = scrollRef.current?.getBoundingClientRect();
      if (box && e.clientY < box.top + 40) scrollRef.current!.scrollTop -= 12;
      if (box && e.clientY > box.bottom - 40) scrollRef.current!.scrollTop += 12;
      setDrag({ row: p.row, spot: spotAt(p.row.kind, e.clientY) });
    },
    onPointerUp: () => {
      press.current = null;
      setDrag(null);
      const spot = drag?.spot;
      if (!spot || spot.before === row.id) return;
      refocus.current = gripOf(row);
      if (row.kind === 'heading') onEdit((s) => moveHeading(s, row.id, spot.before));
      else place(row.id, spot);
    },
    onPointerCancel: () => {
      press.current = null;
      setDrag(null);
    },
  });

  const isMoving = (kind: Kind, id: string) =>
    (held?.kind === kind && held.id === id) || (drag?.row.kind === kind && drag.row.id === id);
  const dropsAt = (heading: string | null, before: string | null) =>
    drag?.row.kind === 'verse' && drag.spot?.heading === heading && drag.spot.before === before;
  const dropLine = <li className="study-drop" aria-hidden="true" />;

  const verseRow = (id: string) => {
    const reason = reasonFor(study, id);
    const note = notes[id]?.text;
    return (
      <div className={`study-verse ${isMoving('verse', id) ? 'is-held' : ''} ${shown === id ? 'is-shown' : ''}`}>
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
        </div>
      </div>
    );
  };

  const list = (heading: string | null, ids: readonly string[], empty: string) => (
    <ul className="study-list" data-list={heading ?? LOOSE}>
      {ids.length === 0 && !dropsAt(heading, null) && <li className="study-empty">{empty}</li>}
      {ids.map((id, i) => (
        <li key={id} data-verse={id}>
          {dropsAt(heading, id) && <div className="study-drop" aria-hidden="true" />}
          {verseRow(id)}
          {heading !== null &&
            ids[i + 1] &&
            linksBetween(edges, id, ids[i + 1]).map((e) => (
              <div key={e.id} className="study-conn">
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
      {dropsAt(heading, null) && dropLine}
    </ul>
  );

  const add = () => {
    const id = `h${Date.now().toString(36)}`;
    onEdit((s) => addHeading(s, id));
    refocus.current = `[data-heading="${id}"] textarea`;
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
          <h3 id="study-outline" className="vd-label">Outline</h3>
          {study.outline.length === 0 && (
            <p className="study-empty">Add a heading for each part of your answer, then put verses under it.</p>
          )}
          {view.sections.map(({ heading, verses: ids }) => (
            <div
              key={heading.id}
              className={`study-section ${isMoving('heading', heading.id) ? 'is-held' : ''}`}
              data-heading={heading.id}
            >
              {drag?.row.kind === 'heading' && drag.spot?.before === heading.id && (
                <div className="study-drop" aria-hidden="true" />
              )}
              <div className="study-heading">
                <button {...grip({ kind: 'heading', id: heading.id }, `Move heading ${heading.title}`)}>
                  <GripVertical size={14} aria-hidden="true" />
                </button>
                <LiveField
                  label="Heading"
                  placeholder="Name this heading"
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
                    setSaid(`Heading removed. ${ids.length ? 'Its verses are under Not placed yet.' : ''}`);
                  }}
                  aria-label={`Remove heading ${heading.title}`}
                  title="Remove heading. Its verses stay in the study."
                >
                  <X size={14} />
                </button>
              </div>
              {list(heading.id, ids, 'Drag a verse here.')}
            </div>
          ))}
          {drag?.row.kind === 'heading' && drag.spot?.before === null && <div className="study-drop" aria-hidden="true" />}
          <div>
            <button type="button" className="study-link" onClick={add}>
              <Plus size={14} aria-hidden="true" />
              Add a heading
            </button>
          </div>
        </section>

        <section className="study-block" aria-labelledby="study-loose">
          <h3 id="study-loose" className="vd-label muted">Not placed yet ({view.loose.length})</h3>
          {list(
            null,
            view.loose,
            verses.length === 0
              ? 'Verses you add to the canvas land here.'
              : 'Every verse has a place. Verses you add to the canvas land here.',
          )}
        </section>

        <section className="study-block" aria-labelledby="study-conclusion">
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
