import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ChevronLeft, LayoutGrid, Maximize, Minus, Move, Plus, Redo2, Spline, Undo2, Waypoints,
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo.js';
import VerseDetail from '../components/VerseDetail.js';
import type { ConnectionTypeDef } from '../connectionTypes.js';
import { MOBILE_BREAKPOINT, useMediaQuery } from '../hooks/useMediaQuery.js';
import { ChoiceCard, KindRing } from './ChoiceCard.js';
import { COMPACT, litOf, SkyEngine } from './engine.js';
import { makeClouds } from './clouds.js';
import './fonts.js';
import { Explore } from './Explore.js';
import { loadingText } from './loadingText.js';
import { nextOpening, rememberOpening } from './opening.js';
import { KeptField, LinePanel, MyConstellations, NameField } from './panels.js';
import { Pair, SidePanel, TypeDot, VerseLines } from './parts.js';
import { repeatsOf } from './repeats.js';
import { SkySearch, type SkySearchRef } from './SkySearch.js';
import { skyStore } from './store.js';
import { markIn, wordOf } from './words.js';
import { NAMEABLE, NOTE_MAX } from './work.js';
import { Walkthrough } from './Walkthrough.js';
import './sky.css';

const NO_VERSES = new Set<string>();
const nothing = () => {};
/** Any of these shows the whole sky at once, and then does what it always does. `gesturestart` is a pinch in Safari. */
const CUTS_SHORT = ['pointerdown', 'touchstart', 'wheel', 'gesturestart', 'keydown'];

/** Open the sky from behind clouds. Returns a function that clears what is left of it. */
function openSky(engine: SkyEngine, root: HTMLElement, veil: HTMLElement): () => void {
  if (engine.opensAtOnce) {
    engine.greet();
    return nothing;
  }
  const kind = nextOpening();
  const clouds = kind === 'full' ? makeClouds(veil) : null;
  root.dataset.opening = 'waits';
  root.classList.toggle('was-loading', loadingText.shown);
  const clear = () => {
    delete root.dataset.opening;
    root.classList.remove('was-loading');
    clouds?.clear();
    CUTS_SHORT.forEach((name) => window.removeEventListener(name, engine.endOpening, true));
  };
  CUTS_SHORT.forEach((name) => window.addEventListener(name, engine.endOpening, { capture: true, passive: true }));
  engine.startOpening(kind, {
    begin: () => {
      rememberOpening();
      loadingText.shown = false;
      root.dataset.opening = kind;
      clouds?.part();
    },
    end: (cutShort) => {
      clear();
      // Give what the reader began some time.
      engine.greet(cutShort ? undefined : 600);
    },
  });
  return clear;
}

/** What the page's own parts cover, so the sky can keep clear of them. */
function layoutOf(root: HTMLElement) {
  const box = root.getBoundingClientRect();
  const heightOf = (selector: string) => root.querySelector(selector)?.getBoundingClientRect().height ?? 0;
  const panel = root.querySelector('.verse-detail, .sky-side');
  const sheet = panel?.matches('.mobile-bottom-sheet, .is-sheet') ?? false;
  const size = panel?.getBoundingClientRect();
  const rectsOf = (selector: string) =>
    [...root.querySelectorAll(selector)].map((el) => {
      const r = el.getBoundingClientRect();
      return [r.left - box.left, r.top - box.top, r.width, r.height] as const;
    });
  const panels = rectsOf('.verse-detail, .sky-side, .sky-choice, .sky-made, .sky-explore-panel');
  const beside = root.classList.contains('is-beside');
  const card = root.querySelector('.sky-choice')?.getBoundingClientRect();
  return {
    panelWidth: size && !sheet ? size.width : 0,
    sheetHeight: size && sheet ? size.height : 0,
    cardHeight: heightOf('.sky-choice'),
    cardSide: beside && card ? box.right - card.left : 0,
    madeHeight: heightOf('.sky-made'),
    covers: [...rectsOf('[data-cover], .sky-search'), ...panels],
    panels,
    lesson: rectsOf('.sky-lesson')[0] ?? null,
  };
}

export interface SkyViewProps {
  /** The kinds of line a reader can draw: the ten built-in, then their own. */
  connectionTypes: ConnectionTypeDef[];
  signedIn: boolean;
  /** Back to the canvas. */
  onLeave: () => void;
  /** Open one of the saved networks on the canvas. */
  onOpenOnCanvas: (networkId: string) => void;
}

/**
 * All 701 verses as one night sky. This draws the page around it; everything
 * on the sky itself is SkyEngine, on a single canvas.
 */
export default function SkyView({ connectionTypes, signedIn, onLeave, onOpenOnCanvas }: SkyViewProps) {
  const [engine] = useState(() => {
    const made = new SkyEngine(skyStore());
    made.setTypes(connectionTypes);
    return made;
  });
  const ui = useSyncExternalStore(engine.subscribe, engine.getUi);
  const state = useSyncExternalStore(engine.store.subscribe, engine.store.getState);
  const isMobile = useMediaQuery(MOBILE_BREAKPOINT);
  const compact = useMediaQuery(`(max-width: ${COMPACT - 1}px)`);
  const touch = useMediaQuery('(pointer: coarse)');
  // Too short for the ring above the card: they stand side by side.
  const beside = useMediaQuery('(max-height: 740px) and (min-width: 700px)');
  const [width, setWidth] = useState(() => window.innerWidth);

  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const say = useRef<HTMLParagraphElement>(null);
  const search = useRef<SkySearchRef>(null);
  const exploreButton = useRef<HTMLButtonElement>(null);
  const sizes = useRef<ResizeObserver | null>(null);

  // The reader's own kinds can change under it, from another device.
  useEffect(() => engine.setTypes(connectionTypes), [engine, connectionTypes]);

  useLayoutEffect(() => {
    const el = root.current!;
    const unmount = engine.mount(canvas.current!, {
      tip: tip.current, ring: ring.current, say: say.current,
    });
    const clear = openSky(engine, el, veil.current!);
    const measure = () => {
      engine.setLayout(layoutOf(el));
      engine.resize(el.clientWidth, el.clientHeight);
      setWidth(el.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    sizes.current = observer;
    canvas.current!.focus({ preventScroll: true });
    return () => {
      observer.disconnect();
      sizes.current = null;
      clear();
      unmount();
    };
  }, [engine]);

  // Panels and cards come and go. Follow each while it is there.
  useLayoutEffect(() => {
    const el = root.current!;
    engine.setLayout(layoutOf(el));
    el.querySelectorAll('.verse-detail, .sky-side, .sky-choice, .sky-made, .sky-explore-panel, [data-cover]').forEach((part) =>
      sizes.current?.observe(part),
    );
  }, [engine, ui, state, isMobile, compact, beside]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        search.current?.focus();
        return;
      }
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if ((e.metaKey || e.ctrlKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) engine.redo();
        else engine.undo();
        return;
      }
      if (e.key === 'Control') engine.holdCtrl(true);
      if (e.metaKey || e.ctrlKey) return;
      if (e.key === ' ') {
        // A focused button keeps Space, and a panel too, to page through it, unless the pointer is on the sky.
        if (target?.closest('button, a, summary, [role="button"], [role="radio"], [role="option"]')) return;
        if (target?.closest('.verse-detail, .sky-side, .sky-joined-words') && !canvas.current?.matches(':hover')) return;
        e.preventDefault();
        engine.holdSpace(true);
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        search.current?.focus();
        return;
      }
      if (e.key === 'Escape' && engine.ui.explore) {
        e.preventDefault();
        engine.showExplore(false);
        exploreButton.current?.focus();
        return;
      }
      // A focused button keeps Enter; a panel, a list or a verse in the card keeps the arrows, to page and scroll.
      if (e.key === 'Enter' && target?.closest('button')) return;
      if (e.key.startsWith('Arrow') && target?.closest('.verse-detail, .sky-side, .sky-joined-words, .sky-explore-panel')) return;
      if (engine.key(e)) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => engine.keyUp(e);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [engine]);

  const { verses } = engine.model;
  const { choice, panel, made, open } = ui;
  const backToSky = () => canvas.current?.focus({ preventScroll: true });
  /** Clicked with a pointer, a tool button hands the keyboard back to the sky, so that Space is ready to use. */
  const take = (tool: 'connect' | 'move', clicks: number) => {
    engine.setTool(tool);
    if (clicks) backToSky();
  };
  const closePanel = () => {
    engine.closePanel();
    backToSky();
  };

  const madeLine = made ? engine.own.find((k) => k.line.id === made) : undefined;
  const madeGroup = madeLine && state.groups.find((g) => g.lines.some((l) => l.id === made));
  const opened = open ? state.groups.find((g) => g.key === open) : undefined;
  /** The word that is on, if the open verse has it. */
  const word = ui.lens?.of === 'word' && panel?.kind === 'verse' ? wordOf(ui.lens.id) : null;
  const linkFrom = ui.linkFrom === null ? null : verses[ui.linkFrom].id;

  return (
    <div
      ref={root}
      className={`sky ${panel ? 'has-panel' : ''} ${choice ? 'is-choosing' : ''} ${beside ? 'is-beside' : ''} ${litOf(ui.lens) ? 'has-theme' : ''}`}
      data-theme="dark"
    >
      <canvas
        ref={canvas}
        className="sky-canvas"
        tabIndex={0}
        role="application"
        aria-label="Night sky of the Bhagavad Gita. Arrow keys move between verses, Enter opens one, C connects, M moves, slash searches. Scroll, or hold Space and drag, to move the sky."
      />

      <div ref={veil} className="sky-veil" aria-hidden="true" />
      <p className="sky-opened" aria-hidden="true">{loadingText.words}</p>

      <header className="sky-top">
        <div className="sky-brand" data-cover>
          <BrandLogo />
        </div>
        <SkySearch
          ref={search}
          placeholder={linkFrom ? `Connect ${linkFrom} to a verse` : compact ? 'Find a verse' : 'Verse, theme or Sanskrit'}
          except={linkFrom}
          onPick={engine.take}
          onFollow={(id) => {
            engine.setLens({ of: 'word', id });
            backToSky();
          }}
          onLeave={backToSky}
        />
        <div className="sky-tools" data-cover>
          <button type="button" className="sky-icon-button" onClick={engine.undo} disabled={!state.canUndo} aria-label="Undo" title="Undo (⌘Z)">
            <Undo2 size={18} />
          </button>
          <button type="button" className="sky-icon-button sky-redo" onClick={engine.redo} disabled={!state.canRedo} aria-label="Redo" title="Redo (⇧⌘Z)">
            <Redo2 size={18} />
          </button>
          <button
            type="button"
            className="sky-tool-button"
            aria-expanded={panel?.kind === 'mine'}
            aria-label="My constellations"
            title="My constellations"
            onClick={() => (panel?.kind === 'mine' ? closePanel() : engine.openMine())}
          >
            <Waypoints size={18} /> <span>My constellations</span>
          </button>
          <button type="button" className="sky-tool-button" onClick={onLeave} aria-label="Go to the canvas" title="Go to the canvas">
            <LayoutGrid size={18} /> <span>Canvas</span>
          </button>
        </div>
      </header>

      {opened && !choice && (
        <div className="sky-bar" data-cover>
          <button type="button" className="sky-bar-back" onClick={engine.leaveGroup}>
            <ChevronLeft size={18} /> Whole sky
          </button>
          {opened.name !== null || opened.verses.length >= NAMEABLE ? (
            <NameField key={opened.key} engine={engine} group={opened} placeholder="Name it" />
          ) : null}
          <span className="sky-bar-count">{opened.verses.length} verses</span>
          {opened.name !== null && (
            <button type="button" className="sky-icon-button" onClick={() => onOpenOnCanvas(opened.key)} aria-label="Open on the canvas" title="Open on the canvas">
              <LayoutGrid size={16} />
            </button>
          )}
        </div>
      )}
      {linkFrom && !choice && (
        <div className="sky-bar is-linking" data-cover>
          <span>{touch ? 'Tap' : 'Click'} the verse to join with {linkFrom}, or search for it</span>
          <button type="button" className="sky-link-button" onClick={engine.stopLink}>Cancel</button>
        </div>
      )}

      <div className="sky-controls">
        <Explore
          engine={engine}
          open={ui.explore}
          tab={ui.tab}
          lens={ui.lens}
          own={state.work.lines.length}
          button={exploreButton}
          backToSky={backToSky}
        />
        <div className="sky-modes" role="radiogroup" aria-label="What dragging a star does" data-cover>
          <button type="button" role="radio" aria-checked={ui.tool === 'connect'} onClick={(e) => take('connect', e.detail)} title="Connect (C)">
            <Spline size={18} /> Connect
          </button>
          <button type="button" role="radio" aria-checked={ui.tool === 'move'} onClick={(e) => take('move', e.detail)} title="Move (M)">
            <Move size={18} /> Move
          </button>
        </div>
        <div className="sky-zoom" data-cover>
          <button type="button" className="sky-icon-button sky-zoom-step" onClick={() => engine.zoomBy(1 / 1.5)} aria-label="Zoom out">
            <Minus size={18} />
          </button>
          <button type="button" className="sky-icon-button sky-zoom-step" onClick={() => engine.zoomBy(1.5)} aria-label="Zoom in">
            <Plus size={18} />
          </button>
          <button
            type="button"
            className="sky-icon-button"
            onClick={() => (open ? engine.leaveGroup() : engine.whole())}
            aria-label="Show the whole sky"
            title="Whole sky (0)"
          >
            <Maximize size={18} />
          </button>
        </div>
      </div>

      {ui.lesson !== null && engine.lessonShown && (
        <Walkthrough
          engine={engine}
          step={ui.lesson}
          lost={ui.lessonLost}
          onClose={() => {
            engine.closeLesson();
            backToSky();
          }}
        />
      )}

      {/* These two ride on the sky: the engine places them. */}
      <div ref={tip} className="sky-tip" aria-hidden="true" hidden>
        <b className="sky-id" />
        <span />
      </div>
      <div ref={ring} className="sky-ring">
        {choice && <KindRing engine={engine} choice={choice} width={beside ? width / 2 : width} />}
      </div>

      {choice && (
        <ChoiceCard
          from={verses[choice.from]}
          to={verses[choice.to]}
          type={choice.type ? engine.typeOf(choice.type) : null}
          custom={engine.types.filter((t) => t.isCustom)}
          work={state.work}
          canDraw={engine.canDraw}
          onType={engine.preview}
          onSwap={engine.swap}
          onDraw={engine.draw}
          onCancel={engine.closeChoice}
        />
      )}

      {madeLine && !choice && !panel && !(ui.explore && compact) && (
        <section className="sky-card sky-made" aria-label="The line you drew">
          <Pair from={madeLine.line.from} to={madeLine.line.to} directional={madeLine.type.directional}>
            <TypeDot color={madeLine.type.color} />
            <span>{madeLine.type.label}</span>
            <button type="button" className="sky-link-button" onClick={engine.undo}>Undo</button>
          </Pair>
          {madeGroup && madeGroup.name === null && madeGroup.verses.length >= NAMEABLE && (
            <>
              <NameField
                key={madeGroup.key}
                engine={engine}
                group={madeGroup}
                placeholder={`Name your constellation of ${madeGroup.verses.length}`}
              />
              <p className="sky-muted">A name saves it to your networks.</p>
            </>
          )}
          <KeptField
            key={madeLine.line.id}
            label="Note on this line"
            placeholder="Add a note: what joins them?"
            value={madeLine.line.note}
            max={NOTE_MAX}
            onKeep={(text) => {
              engine.noteLine(madeLine.line.id, text);
              engine.hideMade();
            }}
          />
        </section>
      )}

      {panel?.kind === 'verse' && (
        <VerseDetail
          key={panel.star}
          verseId={verses[panel.star].id}
          onClose={closePanel}
          networkVerses={NO_VERSES}
          connectedNeighbors={NO_VERSES}
          onAddToNetwork={nothing}
          onAddSuggestion={nothing}
          onNavigate={(id) => engine.openVerse(engine.model.at.get(id)!, true)}
          isMobile={isMobile}
          sky={{
            onConnect: () => {
              engine.startLink(panel.star);
              backToSky();
            },
            onTheme: () => {
              const { cluster } = verses[panel.star];
              if (cluster) engine.setLens({ of: 'theme', id: cluster });
              backToSky();
            },
            word: word?.stars[panel.star]
              ? (text, ours) => markIn(word, verses[panel.star].id, text, ours).map(([part, on], n) => (on ? <mark key={n}>{part}</mark> : part))
              : undefined,
            repeats: repeatsOf(verses[panel.star].id),
            lines: <VerseLines engine={engine} star={panel.star} own={engine.ownAt(panel.star)} />,
          }}
        />
      )}
      {panel?.kind === 'line' && (
        <SidePanel key={`${panel.link}-${panel.own}`} label="Line" isMobile={isMobile} onClose={closePanel}>
          <LinePanel engine={engine} panel={panel} />
        </SidePanel>
      )}
      {panel?.kind === 'mine' && (
        <SidePanel label="My constellations" isMobile={isMobile} onClose={closePanel}>
          <MyConstellations engine={engine} state={state} signedIn={signedIn} onOpenOnCanvas={onOpenOnCanvas} />
        </SidePanel>
      )}

      {state.unsaved && (
        <p className="sky-unsaved" role="alert">This browser is not keeping your changes.</p>
      )}
      <p ref={say} className="sky-say" aria-live="polite" />
    </div>
  );
}
