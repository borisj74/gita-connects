import type { ReactNode } from 'react';
import { ArrowRight, Minus, Trash2, X } from 'lucide-react';
import type { Verse } from '../types.js';
import { useBottomSheet } from '../hooks/useBottomSheet.js';
import type { OwnLine, SkyEngine } from './engine.js';
import { inOurWords } from './labels.js';
import type { SkyType } from './palette.js';

/** Small pieces the sky's panels and cards share. */

export function TypeDot({ color }: { color: string }) {
  return <i className="sky-dot" style={{ background: color }} aria-hidden="true" />;
}

/** "2.47 → 3.19", with a plain dash where the line has no direction. */
export function Pair({ from, to, directional, children }: {
  from: string;
  to: string;
  directional: boolean;
  children?: ReactNode;
}) {
  const Between = directional ? ArrowRight : Minus;
  return (
    <div className="sky-pair">
      <b className="sky-id">{from}</b>
      <Between size={16} aria-label={directional ? 'to' : 'and'} />
      <b className="sky-id">{to}</b>
      {children}
    </div>
  );
}

/** One line in a list: where it goes, its kind, and why. */
export function LineRow({ engine, verse, type, way, why, link, own, onOpen, onDelete, deleteLabel }: {
  engine: SkyEngine;
  verse: Verse;
  type: SkyType;
  /** "to" or "from" for a line with a direction. */
  way?: 'to' | 'from';
  why: string;
  link: number | null;
  own: string | null;
  onOpen: () => void;
  onDelete?: () => void;
  deleteLabel?: string;
}) {
  return (
    <li className={`sky-row ${onDelete ? 'has-delete' : ''}`}>
      <button
        type="button"
        className="sky-row-main"
        onClick={onOpen}
        onPointerEnter={(e) => e.pointerType !== 'touch' && engine.highlight(link, own)}
        onPointerLeave={() => engine.highlight(null, null)}
      >
        <TypeDot color={type.color} />
        <span className="sky-row-name">
          <b className="sky-id">{verse.id}</b> {verse.theme}
        </span>
        <span className="sky-row-type">{type.label}{way && ` ${way}`}</span>
        {why && <span className="sky-row-why">{inOurWords(why)}</span>}
      </button>
      {onDelete && (
        <button type="button" className="sky-icon-button is-quiet" onClick={onDelete} aria-label={deleteLabel}>
          <Trash2 size={16} />
        </button>
      )}
    </li>
  );
}

/** The lines at a verse, for the verse panel. */
export function VerseLines({ engine, star, own }: { engine: SkyEngine; star: number; own: readonly OwnLine[] }) {
  const { verses, links, linksOf } = engine.model;
  const order = new Map(engine.types.map((t, n) => [t.id, n]));
  const app = [...linksOf[star]].sort((a, b) => (order.get(links[a].type) ?? 99) - (order.get(links[b].type) ?? 99));
  const wayOf = (from: number, type: SkyType) => (type.directional ? (from === star ? 'to' : 'from') : undefined);
  return (
    <>
      {own.length > 0 && (
        <section className="vd-section">
          <div className="vd-label">Your lines ({own.length})</div>
          <ul className="sky-rows">
            {own.map((k) => (
              <LineRow
                key={k.line.id}
                engine={engine}
                verse={verses[k.i === star ? k.j : k.i]}
                type={k.type}
                way={wayOf(k.i, k.type)}
                why={k.line.note}
                link={null}
                own={k.line.id}
                onOpen={() => engine.openVerse(k.i === star ? k.j : k.i, true)}
                onDelete={() => engine.deleteLine(k.line.id)}
                deleteLabel={`Delete your line from ${k.line.from} to ${k.line.to}`}
              />
            ))}
          </ul>
        </section>
      )}
      {app.length > 0 && (
        <section className="vd-section">
          <div className="vd-label">Lines in Gita Connects ({app.length})</div>
          <ul className="sky-rows">
            {app.map((n) => {
              const k = links[n];
              const other = k.i === star ? k.j : k.i;
              const type = engine.typeOf(k.type);
              return (
                <LineRow
                  key={n}
                  engine={engine}
                  verse={verses[other]}
                  type={type}
                  way={wayOf(k.i, type)}
                  why={k.why}
                  link={n}
                  own={null}
                  onOpen={() => engine.openVerse(other, true)}
                />
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}

/** The sky's own panels: at the right of a wide window, a sheet on a phone. */
export function SidePanel({ label, isMobile, onClose, children }: {
  label: string;
  isMobile: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { sheetClassName, sheetStyle, grabberProps } = useBottomSheet({ enabled: isMobile, onClose });
  return (
    <aside
      className={`sky-side ${isMobile ? `is-sheet ${sheetClassName}` : ''}`}
      style={isMobile ? sheetStyle : undefined}
      aria-label={label}
    >
      {isMobile && (
        <div className="sky-side-grip" {...grabberProps} aria-hidden="true">
          <span />
        </div>
      )}
      <button type="button" className="sky-icon-button sky-side-close" onClick={onClose} aria-label="Close panel">
        <X size={18} />
      </button>
      <div className="sky-side-body">{children}</div>
    </aside>
  );
}
