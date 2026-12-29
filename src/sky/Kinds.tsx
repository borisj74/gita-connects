import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { ListFilter, X } from 'lucide-react';
import type { SkyEngine } from './engine.js';

const PANEL = 'sky-kinds-panel';

/** A short line between two stars, in the color the kind has on the sky. */
function Sample({ id, color }: { id: string; color: string }) {
  return <i className={`sky-kind-line ${id === 'own' ? 'is-own' : ''}`} style={{ '--c': color } as CSSProperties} aria-hidden="true" />;
}

/**
 * The kinds of line, behind one button: how many there are of each, what each
 * means, and a way to see one kind alone.
 */
export function Kinds({ engine, open, lens, own, button, backToSky }: {
  engine: SkyEngine;
  open: boolean;
  lens: string | null;
  own: number;
  /** The button, which takes the keyboard back when the panel closes. */
  button: RefObject<HTMLButtonElement | null>;
  backToSky: () => void;
}) {
  const counts = useMemo(() => {
    const n = new Map<string, number>();
    for (const k of engine.model.links) n.set(k.type, (n.get(k.type) ?? 0) + 1);
    return n;
  }, [engine]);
  const rows = [
    // The reader's own kinds have no lines of the app's; theirs are counted under Yours.
    ...engine.types.filter((t) => !t.isCustom).map((t) => ({ ...t, count: counts.get(t.id) ?? 0 })),
    { id: 'own', label: 'Yours', color: '', count: own, meaning: own ? 'Only the lines you drew.' : 'You have not drawn a line yet.' },
  ];
  // A kind of the reader's own can be lit too, though it has no row.
  const lit = lens === null ? undefined : (rows.find((t) => t.id === lens) ?? engine.typeOf(lens));
  /** Opened from the keyboard, the panel takes the focus. */
  const [byKey, setByKey] = useState(false);
  /** Where the keyboard goes when a click has closed the panel or cleared the kind. */
  const leave = (clicks: number) => (clicks ? backToSky() : button.current?.focus());

  return (
    <div className="sky-kinds" data-cover>
      <button
        ref={button}
        type="button"
        className={`sky-kinds-button ${lit ? 'is-lit' : ''}`}
        aria-expanded={open}
        aria-controls={open ? PANEL : undefined}
        aria-label={lit ? `Connections: ${lit.label}` : 'Connections'}
        title={lit ? lit.label : 'Connections'}
        onClick={(e) => {
          setByKey(e.detail === 0);
          engine.showKinds(!open);
        }}
      >
        {lit ? <Sample id={lit.id} color={lit.color} /> : <ListFilter size={18} aria-hidden="true" />}
        <span>{lit ? lit.label : 'Connections'}</span>
      </button>
      {open && (
        <KindsPanel
          engine={engine}
          rows={rows}
          lens={lens}
          takeFocus={byKey}
          onPick={(id, clicks) => {
            engine.setLens(id === lens ? null : id);
            leave(clicks);
          }}
          onClose={() => {
            engine.showKinds(false);
            button.current?.focus();
          }}
        />
      )}
      {lit && (
        <button
          type="button"
          className="sky-kinds-clear"
          aria-label={`Clear ${lit.label} and show all lines`}
          title="Show all lines"
          onClick={(e) => {
            engine.setLens(null);
            leave(e.detail);
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

interface Row {
  id: string;
  label: string;
  color: string;
  count: number;
  meaning: string;
}

function KindsPanel({ engine, rows, lens, takeFocus, onPick, onClose }: {
  engine: SkyEngine;
  rows: Row[];
  lens: string | null;
  takeFocus: boolean;
  onPick: (id: string, clicks: number) => void;
  onClose: () => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<string | null>(null);
  /** The row under the pointer and the one the keyboard is on. Whichever came last shows, and the other when it goes. */
  const rowsAt = useRef<{ over: string | null; on: string | null }>({ over: null, on: null });
  const point = (change: { over?: string | null; on?: string | null }) => {
    const { over, on } = Object.assign(rowsAt.current, change);
    setAt(over ?? on);
    engine.peekLens(over ?? on);
  };

  useEffect(() => {
    const el = list.current!;
    const start = el.querySelector<HTMLElement>('[aria-pressed="true"]') ?? el.querySelector<HTMLElement>('button')!;
    if (takeFocus) start.focus();
    else if (lens !== null) start.scrollIntoView?.({ block: 'nearest' });
    return () => engine.peekLens(null);
    // Only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    const all = [...list.current!.querySelectorAll('button')];
    const now = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined || now < 0) return;
    e.preventDefault();
    all[(to + all.length) % all.length].focus();
  };

  const shown = rows.find((t) => t.id === (at ?? lens));
  return (
    <section id={PANEL} className="sky-kinds-panel" aria-label="Connections">
      <div className="sky-kinds-card">
        <header>
          <h2>Connections</h2>
          <button type="button" className="sky-icon-button is-quiet" onClick={onClose} aria-label="Close connections">
            <X size={18} />
          </button>
        </header>
        <div
          ref={list}
          className="sky-kinds-list"
          onKeyDown={onKeyDown}
          onPointerLeave={() => point({ over: null })}
          onBlur={() => point({ on: null })}
        >
          {rows.map((t) => (
            <button
              key={t.id}
              type="button"
              className={t.id === 'own' ? 'is-own' : ''}
              aria-pressed={lens === t.id}
              aria-description={t.meaning}
              onClick={(e) => onPick(t.id, e.detail)}
              onPointerEnter={(e) => e.pointerType !== 'touch' && point({ over: t.id })}
              onFocus={() => point({ over: null, on: t.id })}
            >
              <Sample id={t.id} color={t.color} />
              {t.label}
              <small>{t.count}</small>
            </button>
          ))}
        </div>
        <p aria-hidden="true">{shown?.meaning ?? 'Choose a kind to see only its lines.'}</p>
      </div>
    </section>
  );
}
