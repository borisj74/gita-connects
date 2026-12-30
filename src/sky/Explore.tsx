import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Sparkle, Telescope, X } from 'lucide-react';
import { litOf, sameLens, type ExploreTab, type Lens, type SkyEngine } from './engine.js';
import { skyThemes } from './themes.js';
import { enough, matchingKeys, runs, skyWords, startsWith, typedOf, wordOf, type SkyWord } from './words.js';

const PANEL = 'sky-explore-panel';
const TABS: readonly (readonly [tab: ExploreTab, label: string])[] = [
  ['kinds', 'Connections'], ['themes', 'Themes'], ['words', 'Words'],
];
const tabId = (tab: ExploreTab) => `${PANEL}-${tab}`;

/** One thing that can be lit alone. */
interface Row {
  lens: Lens;
  label: string;
  count: number;
  /** What it means, shown under the list while the row is pointed at. */
  about: string;
  /** A word has its meaning in its row, and under the list how it runs through the chapters. */
  runs?: string;
  /** What the count is of, for screen readers. */
  of?: string;
  sample: ReactNode;
}

/** A short line between two stars, in the color the kind has on the sky. */
function Sample({ id, color }: { id: string; color: string }) {
  return <i className={`sky-kind-line ${id === 'own' ? 'is-own' : ''}`} style={{ '--c': color } as CSSProperties} aria-hidden="true" />;
}

/** All themes and words share one star, because on the sky a color says the kind of a line. */
const themeStar = <Sparkle className="sky-theme-star" size={16} aria-hidden="true" />;

const themeRows: Row[] = skyThemes.map((t) => ({
  lens: { of: 'theme', id: t.id }, label: t.label, count: t.count, about: t.about, of: 'verses', sample: themeStar,
}));

const wordRow = (w: SkyWord): Row => ({
  lens: { of: 'word', id: w.id }, label: w.title, count: w.count, about: w.about, runs: runs(w), of: 'verses', sample: themeStar,
});

/** The key words that fit what was typed, and then every word that starts with it. */
function wordRows(typed: string): Row[] {
  if (!enough(typed)) return skyWords().map(wordRow);
  const other = startsWith(typed);
  return [...matchingKeys(typed), ...(other ? [other] : [])].map(wordRow);
}

/**
 * What can be lit alone on the sky, behind one button: the kinds of line, the
 * themes and the words. Only one of them all is on at a time.
 */
export function Explore({ engine, open, tab, lens, own, button, backToSky }: {
  engine: SkyEngine;
  open: boolean;
  tab: ExploreTab;
  lens: Lens | null;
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
  const kindRows: Row[] = [
    // The reader's own kinds have no lines of the app's; theirs are counted under Yours.
    ...engine.types.filter((t) => !t.isCustom).map((t): Row => ({
      lens: { of: 'kind', id: t.id }, label: t.label, count: counts.get(t.id) ?? 0, about: t.meaning, sample: <Sample id={t.id} color={t.color} />,
    })),
    {
      lens: { of: 'kind', id: 'own' }, label: 'Yours', count: own, sample: <Sample id="own" color="" />,
      about: own ? 'Only the lines you drew.' : 'You have not drawn a line yet.',
    },
  ];
  const lit = lens && litBy(lens);
  /** A theme or a word is on: it lights verses, and a kind lights lines. */
  const byVerse = litOf(lens) !== null;
  function litBy(on: Lens): { label: string; title?: string; sample: ReactNode } {
    if (on.of === 'word') return { ...wordOf(on.id), sample: themeStar };
    if (on.of === 'theme') return { label: litOf(on)!.label, sample: themeStar };
    const { id } = on;
    // A kind of the reader's own can be lit too, though it has no row.
    const type = engine.typeOf(id);
    return kindRows.find((r) => r.lens.id === id) ?? { label: type.label, sample: <Sample id={id} color={type.color} /> };
  }
  /** Opened from the keyboard, the panel takes the focus. */
  const [byKey, setByKey] = useState(false);
  /** Where the keyboard goes when a click has closed the panel or cleared what was lit. */
  const leave = (clicks: number) => (clicks ? backToSky() : button.current?.focus());

  return (
    <div className={`sky-explore ${byVerse ? 'is-theme' : ''}`} data-cover>
      <button
        ref={button}
        type="button"
        className={`sky-explore-button ${lit ? 'is-lit' : ''}`}
        aria-expanded={open}
        aria-controls={open ? PANEL : undefined}
        aria-label={lit ? `Explore: ${lit.title ?? lit.label}` : 'Explore'}
        title={lit ? (lit.title ?? lit.label) : 'Explore connections, themes and words'}
        onClick={(e) => {
          setByKey(e.detail === 0);
          engine.showExplore(!open);
        }}
      >
        {lit ? lit.sample : <Telescope size={18} aria-hidden="true" />}
        <span>{lit ? lit.label : 'Explore'}</span>
      </button>
      {open && (
        <ExplorePanel
          engine={engine}
          tab={tab}
          rows={tab === 'kinds' ? kindRows : themeRows}
          lens={lens}
          takeFocus={byKey}
          onPick={(picked, clicks) => {
            engine.setLens(sameLens(picked, lens) ? null : picked);
            leave(clicks);
          }}
          onClose={() => {
            engine.showExplore(false);
            button.current?.focus();
          }}
        />
      )}
      {lit && (
        <button
          type="button"
          className="sky-explore-clear"
          aria-label={`Clear ${lit.title ?? lit.label} and show all ${byVerse ? 'verses' : 'lines'}`}
          title={byVerse ? 'Show all verses' : 'Show all lines'}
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

interface PanelProps {
  engine: SkyEngine;
  rows: Row[];
  lens: Lens | null;
  takeFocus: boolean;
  onPick: (lens: Lens, clicks: number) => void;
}

function ExplorePanel({ tab, onClose, ...list }: PanelProps & { tab: ExploreTab; onClose: () => void }) {
  const { engine } = list;
  /** The panel has just opened. After that the keyboard stays on the tabs while they turn. */
  const [turned, setTurned] = useState(false);
  const turnTo = (to: ExploreTab) => {
    setTurned(true);
    engine.showTab(to);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const now = TABS.findIndex(([t]) => t === tab);
    const to = { ArrowRight: now + 1, ArrowLeft: now - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const at = (to + TABS.length) % TABS.length;
    turnTo(TABS[at][0]);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[at].focus();
  };

  return (
    <section id={PANEL} className="sky-explore-panel" aria-label="Explore">
      <div className="sky-explore-card">
        <header>
          <div role="tablist" aria-label="Explore" className="sky-explore-tabs" onKeyDown={onKeyDown}>
            {TABS.map(([t, label]) => (
              <button
                key={t}
                id={tabId(t)}
                type="button"
                role="tab"
                aria-selected={t === tab}
                aria-controls={`${PANEL}-body`}
                tabIndex={t === tab ? 0 : -1}
                onClick={() => turnTo(t)}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="sky-icon-button is-quiet" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div id={`${PANEL}-body`} role="tabpanel" aria-labelledby={tabId(tab)} className="sky-explore-body">
          {tab === 'words' ? (
            <Words {...list} takeFocus={list.takeFocus && !turned} onClose={onClose} />
          ) : (
            <Rows
              key={tab}
              {...list}
              takeFocus={list.takeFocus && !turned}
              hint={tab === 'themes' ? 'Choose a theme to see where it runs through the chapters.' : 'Choose a kind to see only its lines.'}
            />
          )}
          {tab === 'themes' && (
            <p className="sky-explore-note">Most themes are proposed by machine and not reviewed yet.</p>
          )}
        </div>
      </div>
    </section>
  );
}

/** The words, and a field to find one or to look for any other. Typing changes the list and not the sky. */
function Words({ takeFocus, onClose, ...list }: Omit<PanelProps, 'rows'> & { onClose: () => void }) {
  const { lens, onPick } = list;
  const [typed, setTyped] = useState(() => (lens?.of === 'word' ? typedOf(lens.id) : ''));
  const rows = useMemo(() => wordRows(typed), [typed]);
  const field = useRef<HTMLInputElement>(null);
  const none = rows.length === 0 ? `No word in the text starts with ${typed.trim()}.` : '';
  useEffect(() => {
    if (takeFocus) field.current!.focus();
    // Only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <div className="sky-word-field">
        <input
          ref={field}
          type="text"
          className="sky-field"
          value={typed}
          placeholder="Type a Sanskrit word"
          aria-label="Type a Sanskrit word"
          maxLength={40}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              e.currentTarget.closest('.sky-explore-body')!.querySelector<HTMLElement>('.sky-explore-list button')?.focus();
            } else if (e.key === 'Enter' && enough(typed) && rows[0]) {
              e.preventDefault();
              onPick(rows[0].lens, 0);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              if (typed) setTyped('');
              else onClose();
            }
          }}
        />
      </div>
      {/* A new list for other text, so that no row stays pointed at after it has gone. */}
      <Rows
        key={enough(typed) ? typed : ''}
        {...list}
        rows={rows}
        takeFocus={false}
        hint={none || 'Choose a word to see every verse that uses it.'}
      />
      <p className="sky-heard" role="status">
        {none || (enough(typed) ? `${rows.length} ${rows.length === 1 ? 'result' : 'results'}` : '')}
      </p>
    </>
  );
}

/** A list in which one row at a time can be lit: for a moment by pointing at it, or kept with a click. */
function Rows({ engine, rows, lens, takeFocus, onPick, hint }: PanelProps & { hint: string }) {
  const list = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<Lens | null>(null);
  /** The row under the pointer and the one the keyboard is on. Whichever came last shows, and the other when it goes. */
  const rowsAt = useRef<{ over: Lens | null; on: Lens | null }>({ over: null, on: null });
  const point = (change: { over?: Lens | null; on?: Lens | null }) => {
    const { over, on } = Object.assign(rowsAt.current, change);
    setAt(over ?? on);
    engine.peekLens(over ?? on);
  };

  useEffect(() => {
    const el = list.current!;
    const start = el.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (takeFocus) (start ?? el.querySelector<HTMLElement>('button')!).focus();
    else start?.scrollIntoView?.({ block: 'nearest' });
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

  const shown = rows.find((r) => sameLens(r.lens, at ?? lens));
  return (
    <>
      <div
        ref={list}
        className="sky-explore-list"
        onKeyDown={onKeyDown}
        onPointerLeave={() => point({ over: null })}
        onBlur={() => point({ on: null })}
      >
        {rows.map((r) => (
          <button
            key={r.lens.id}
            type="button"
            className={r.lens.id === 'own' ? 'is-own' : ''}
            aria-pressed={sameLens(lens, r.lens)}
            aria-label={r.of && `${r.label}, ${r.count} ${r.of}`}
            aria-description={r.runs ? `${r.about}. ${r.runs}` : r.about}
            onClick={(e) => onPick(r.lens, e.detail)}
            onPointerEnter={(e) => e.pointerType !== 'touch' && point({ over: r.lens })}
            onFocus={() => point({ over: null, on: r.lens })}
          >
            {r.sample}
            {r.runs ? <span className="sky-word">{r.label}<em>{r.about}</em></span> : r.label}
            <small>{r.count}</small>
          </button>
        ))}
      </div>
      <p className="sky-explore-about" aria-hidden="true">{shown?.runs ?? shown?.about ?? hint}</p>
    </>
  );
}
