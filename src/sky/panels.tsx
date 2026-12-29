import { LayoutGrid, Trash2 } from 'lucide-react';
import type { SkyEngine, SkyPanel } from './engine.js';
import { inOurWords } from './labels.js';
import { Pair, TypeDot } from './parts.js';
import type { SkyState } from './store.js';
import { hasMoves, NAME_MAX, NAMEABLE, NOTE_MAX, type Group } from './work.js';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Text that is kept when the reader presses Enter or moves on. */
export function KeptField({ label, placeholder, value, max, className = '', required = false, onKeep }: {
  label: string;
  placeholder: string;
  value: string;
  max: number;
  className?: string;
  /** Left empty, it goes back to what it said. */
  required?: boolean;
  onKeep: (text: string) => void;
}) {
  return (
    <input
      key={value}
      type="text"
      className={`sky-field ${className}`}
      defaultValue={value}
      maxLength={max}
      placeholder={placeholder}
      aria-label={label}
      autoComplete="off"
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          e.currentTarget.value = value;
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => {
        const text = e.currentTarget.value.trim();
        if (required && !text) e.currentTarget.value = value;
        else if (text !== value) onKeep(text);
      }}
    />
  );
}

/** Name a constellation. An emptied field goes back to the name it had. */
export function NameField({ engine, group, placeholder }: { engine: SkyEngine; group: Group; placeholder: string }) {
  return (
    <KeptField
      label="Constellation name"
      placeholder={placeholder}
      value={group.name ?? ''}
      max={NAME_MAX}
      className="is-name"
      required
      onKeep={(text) => engine.nameGroup(group.key, text)}
    />
  );
}

/** One line: which verses it joins, its kind, and its note or the app's reason for it. */
export function LinePanel({ engine, panel }: { engine: SkyEngine; panel: Extract<SkyPanel, { kind: 'line' }> }) {
  const { verses, links } = engine.model;
  const own = panel.own ? engine.own.find((k) => k.line.id === panel.own) : undefined;
  const app = panel.link === null ? undefined : links[panel.link];
  const ends = own ?? app;
  if (!ends) return null;
  const type = own ? own.type : engine.typeOf(app!.type);
  return (
    <>
      <Pair from={verses[ends.i].id} to={verses[ends.j].id} directional={type.directional} />
      <h2><TypeDot color={type.color} /> {type.label}</h2>
      <p className="sky-muted">{type.meaning}</p>
      {own ? (
        <>
          <KeptField
            label="Note on this line"
            placeholder="Add a note: what joins them?"
            value={own.line.note}
            max={NOTE_MAX}
            onKeep={(text) => engine.noteLine(own.line.id, text)}
          />
          <button type="button" className="sky-button" onClick={() => engine.deleteLine(own.line.id)}>
            <Trash2 size={16} /> Delete this line
          </button>
        </>
      ) : (
        <>
          <p>{inOurWords(app!.why)}</p>
          <p className="sky-muted">A line from Gita Connects</p>
        </>
      )}
      <ul className="sky-rows">
        {[ends.i, ends.j].map((i) => (
          <li key={i} className="sky-row">
            <button type="button" className="sky-row-main is-verse" onClick={() => engine.openVerse(i, true)}>
              <span className="sky-row-name"><b className="sky-id">{verses[i].id}</b> {verses[i].theme}</span>
              {verses[i].summary && <span className="sky-row-why">{inOurWords(verses[i].summary)}</span>}
              {verses[i].summary && verses[i].summaryDraft && (
                <span className="sky-row-why sky-muted">AI-drafted summary, not reviewed yet</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** A constellation's shape, as it stands in the sky. */
function Thumb({ engine, group }: { engine: SkyEngine; group: Group }) {
  const { at } = engine.model;
  const point = (id: string) => {
    const i = at.get(id)!;
    return [engine.x[i], engine.y[i]] as const;
  };
  const points = group.verses.map(point);
  const [left, right] = [Math.min(...points.map((p) => p[0])), Math.max(...points.map((p) => p[0]))];
  const [top, bottom] = [Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[1]))];
  const k = Math.min(55 / (right - left + 1), 39 / (bottom - top + 1));
  const place = ([x, y]: readonly [number, number]) =>
    [37 + (x - (left + right) / 2) * k, 29 + (y - (top + bottom) / 2) * k] as const;
  return (
    <svg className="sky-thumb" viewBox="0 0 74 58" aria-hidden="true">
      {group.lines.map((l) => {
        const [x1, y1] = place(point(l.from));
        const [x2, y2] = place(point(l.to));
        return <line key={l.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke={engine.typeOf(l.type, l).color} />;
      })}
      {points.map((p, n) => {
        const [cx, cy] = place(p);
        return <circle key={n} cx={cx} cy={cy} r={2} />;
      })}
    </svg>
  );
}

/** Everything the reader has drawn. */
export function MyConstellations({ engine, state, signedIn, onOpenOnCanvas }: {
  engine: SkyEngine;
  state: SkyState;
  signedIn: boolean;
  onOpenOnCanvas: (networkId: string) => void;
}) {
  const big = state.groups.filter((g) => g.name !== null || g.verses.length >= NAMEABLE);
  const single = state.groups.filter((g) => !big.includes(g)).flatMap((g) => g.lines);
  return (
    <>
      <h2>My constellations</h2>
      {big.length === 0 && (
        <p>Join three verses with your own lines and they become a constellation you can name.</p>
      )}
      <ul className="sky-rows">
        {big.map((g) => {
          const name = g.name ?? 'Unnamed';
          return (
            <li key={g.key} className="sky-mine">
              <button type="button" className="sky-mine-open" onClick={() => engine.openGroup(g.key)}>
                <Thumb engine={engine} group={g} />
                <span>
                  <strong>{name}</strong>
                  <small>{plural(g.verses.length, 'verse')}, {plural(g.lines.length, 'line')}</small>
                </span>
              </button>
              {g.name !== null && (
                <button
                  type="button"
                  className="sky-icon-button is-quiet"
                  onClick={() => onOpenOnCanvas(g.key)}
                  title="Open on the canvas"
                  aria-label={`Open ${name} on the canvas`}
                >
                  <LayoutGrid size={16} />
                </button>
              )}
              <button
                type="button"
                className="sky-icon-button is-quiet"
                onClick={() => engine.deleteGroup(g.key)}
                aria-label={`Delete ${g.name ?? 'this constellation'}`}
              >
                <Trash2 size={16} />
              </button>
            </li>
          );
        })}
      </ul>
      {single.length > 0 && (
        <>
          <h3>Single lines</h3>
          <ul className="sky-rows">
            {single.map((l) => {
              const type = engine.typeOf(l.type, l);
              return (
                <li key={l.id} className="sky-row has-delete">
                  <button type="button" className="sky-row-main" onClick={() => engine.goToLine(l.id)}>
                    <TypeDot color={type.color} />
                    <span className="sky-row-name">
                      <b className="sky-id">{l.from}</b> {type.directional ? 'to' : 'and'} <b className="sky-id">{l.to}</b>
                    </span>
                    <span className="sky-row-type">{type.label}</span>
                    {l.note && <span className="sky-row-why">{l.note}</span>}
                  </button>
                  <button
                    type="button"
                    className="sky-icon-button is-quiet"
                    onClick={() => engine.deleteLine(l.id)}
                    aria-label={`Delete your line from ${l.from} to ${l.to}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <footer className="sky-foot">
        {state.unsaved ? (
          <p role="alert">This browser is not keeping your changes. They last until you close the page.</p>
        ) : (
          <p>
            Naming a constellation saves it to your networks{signedIn ? ' and your account' : ''}, so it opens on the
            canvas too. Lines without a name, and stars you have moved, are kept in this browser only.
          </p>
        )}
        {hasMoves(state.work) && (
          <button type="button" className="sky-link-button" onClick={engine.putBack}>
            Put every star back in its place
          </button>
        )}
        <button type="button" className="sky-link-button" onClick={engine.startLesson}>
          Show me how to connect
        </button>
      </footer>
    </>
  );
}
