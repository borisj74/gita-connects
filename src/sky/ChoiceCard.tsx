import { useState } from 'react';
import type { Verse } from '../types.js';
import { useBookCredit, useVerseText, type VerseTextState } from '../hooks/useVerseText.js';
import type { SkyEngine, SkyUi } from './engine.js';
import { inOurWords } from './labels.js';
import { Pair, TypeDot } from './parts.js';
import type { SkyType } from './palette.js';
import { joining, type SkyWork } from './work.js';

type Choice = NonNullable<SkyUi['choice']>;

/**
 * One of the two verses being joined: its translation, or our summary where the
 * translation can't load. The words sit in a box of fixed height, so nothing
 * moves when they arrive.
 */
function JoinedVerse({ verse, text }: { verse: Verse; text: VerseTextState }) {
  const summary = verse.summary ? inOurWords(verse.summary) : null;
  return (
    <section className="sky-joined" aria-label={`Verse ${verse.id}`}>
      <div className="sky-joined-head">
        <b className="sky-id">{verse.id}</b> {verse.theme}
      </div>
      {/* Focusable, so the keyboard can scroll a long verse. */}
      <div className="sky-joined-words" tabIndex={0} role="group" aria-label={`Words of ${verse.id}`}>
        {text.status === 'ready' && <p>{text.text.translation}</p>}
        {text.status === 'loading' && <p className="sky-muted">Loading the translation…</p>}
        {text.status === 'unavailable' && (
          <>
            {/* First, so it is read before the summary and never scrolled out of sight. */}
            <p className="sky-muted">
              {!summary
                ? 'The translation could not be loaded.'
                : verse.summaryDraft
                  ? 'AI-drafted summary, not reviewed yet'
                  : 'Our summary. The translation could not be loaded.'}
            </p>
            {summary && <p>{summary}</p>}
          </>
        )}
      </div>
    </section>
  );
}

/** What the two verses say, what the chosen kind of line means, and the button that draws it. */
export function ChoiceCard({ from, to, type, custom, work, canDraw, onType, onSwap, onDraw, onCancel }: {
  from: Verse;
  to: Verse;
  /** The kind being looked at. */
  type: SkyType | null;
  /** The reader's own kinds. The ring has room for the ten built-in ones only. */
  custom: readonly SkyType[];
  work: SkyWork;
  canDraw: (type: string) => boolean;
  onType: (type: string) => void;
  onSwap: () => void;
  onDraw: () => void;
  onCancel: () => void;
}) {
  const first = useVerseText(from.id);
  const second = useVerseText(to.id);
  // Owed as soon as either translation is on the card.
  const credit = useBookCredit(new Set([from.id, to.id]));
  const merge = joining(work, from.id, to.id);
  return (
    <section className="sky-card sky-choice" role="group" aria-label="The line you are drawing">
      {custom.length > 0 && (
        <div className="sky-custom" role="group" aria-label="Your own kinds of line">
          {custom.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={type?.id === t.id}
              disabled={!canDraw(t.id)}
              onClick={() => onType(t.id)}
            >
              <TypeDot color={t.color} />
              {t.label}
            </button>
          ))}
        </div>
      )}
      <Pair from={from.id} to={to.id} directional={type?.directional ?? true}>
        <button
          type="button"
          className="sky-link-button"
          onClick={onSwap}
          aria-label={`Swap direction, from ${to.id} to ${from.id}`}
        >
          Swap
        </button>
      </Pair>
      <div className="sky-choice-kind">
        <h2>{type ? type.label : 'How do these two verses speak to each other?'}</h2>
        {type && <p>{type.meaning} {type.ask}</p>}
      </div>
      <div className="sky-joined-pair">
        <JoinedVerse key={from.id} verse={from} text={first} />
        <JoinedVerse key={to.id} verse={to} text={second} />
      </div>
      {merge && (
        <p className="sky-merge">
          This line joins <b>{merge.loses}</b> to <b>{merge.keeps}</b>. They become one constellation, named {merge.keeps}.
        </p>
      )}
      {/* Stays in view where the card scrolls: the credit is owed whenever a translation shows. */}
      <div className="sky-choice-foot">
        <p className="sky-credit">{credit}</p>
        <div className="sky-actions">
          <button type="button" className="sky-button" onClick={onCancel}>Cancel</button>
          <button type="button" className="sky-button is-primary" onClick={onDraw} disabled={!type}>
            {type ? 'Draw this line' : 'Pick from the ring'}
          </button>
        </div>
      </div>
    </section>
  );
}

const TICKS = Array.from({ length: 60 }, (_, q) => (q / 60) * Math.PI * 2);

/** The ten kinds of line, in a ring around the verse the line reached. */
export function KindRing({ engine, choice, width }: { engine: SkyEngine; choice: Choice; width: number }) {
  // What was being looked at when a finger came down: a first tap shows, a second draws.
  const [touch, setTouch] = useState<{ was: string | null } | null>(null);
  const narrow = width < 700;
  const r = narrow ? Math.min(118, Math.max(66, width / 2 - 104)) : 118;
  const inApp = new Set(
    engine.model.linksOf[choice.from]
      .map((n) => engine.model.links[n])
      .filter((k) => k.i === choice.to || k.j === choice.to)
      .map((k) => k.type),
  );
  return (
    <>
      <svg viewBox="-150 -150 300 300" aria-hidden="true">
        <circle r={r - 13} className="sky-ring-band" />
        <circle r={r + 3} className="sky-ring-edge" />
        <circle r={r - 30} className="sky-ring-edge" />
        {TICKS.map((w, q) => {
          const [a, b] = [r - 16, r - (q % 6 ? 20 : 25)];
          return (
            <path
              key={q}
              className="sky-ring-tick"
              d={`M${Math.cos(w) * a} ${Math.sin(w) * a}L${Math.cos(w) * b} ${Math.sin(w) * b}`}
            />
          );
        })}
      </svg>
      <div role="group" aria-label="Kinds of line">
        {engine.types.filter((t) => !t.isCustom).map((t, n) => {
          const w = ((-72 + 36 * n) * Math.PI) / 180;
          const x = Math.cos(w) * r;
          const y = Math.sin(w) * r;
          const left = x < 0;
          const free = engine.canDraw(t.id);
          return (
            <button
              key={t.id}
              type="button"
              className={left ? 'is-left' : ''}
              style={{ left: x + (left ? 15 : -15), top: y, animationDelay: `${n * 18}ms` }}
              aria-pressed={choice.type === t.id}
              disabled={!free}
              onPointerDown={(e) => setTouch(e.pointerType === 'touch' ? { was: choice.type } : null)}
              onPointerMove={(e) => {
                // Only a real movement: the ring may open right under a resting pointer.
                if (e.pointerType !== 'touch' && (e.movementX || e.movementY)) engine.preview(t.id);
              }}
              onFocus={(e) => e.currentTarget.matches(':focus-visible') && engine.preview(t.id)}
              onClick={() => {
                engine.preview(t.id);
                if (!touch || touch.was === t.id) engine.draw();
              }}
            >
              <i style={{ '--c': t.color } as React.CSSProperties} aria-hidden="true" />
              <span>
                {narrow ? t.label.replace('–', '–\n') : t.label}
                {!free ? <small>drawn</small> : inApp.has(t.id) && <small>in the app</small>}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
