import {
  forwardRef, useImperativeHandle, useEffect, useMemo, useRef, useState,
} from 'react';
import { Search, X } from 'lucide-react';
import { verses } from '../data/index.js';
import { matchesVerse } from '../verseSearch.js';
import SearchResults from './SearchResults.js';
import './SearchField.css';

export interface SearchFieldRef {
  /** Put the cursor in the field, from ⌘K or "/". */
  focus: () => void;
}

interface SearchFieldProps {
  isMobile: boolean;
  /** No room for the field: show an icon that opens it over the row. */
  asIcon: boolean;
  /** Open the verse in the reading panel, without touching the canvas. */
  onVerseSelect: (verseId: string) => void;
  /** Put the verse on the canvas (or bring it into view if it is already there). */
  onAddVerse: (verseId: string) => void;
  networkVerses: Set<string>;
}

/** More rows than this help nobody, and would slow down typing. */
const SHOWN = 50;
const SHOWN_ON_PHONE = 8;

/**
 * Search in the row over the canvas, with the results in a dropdown under it.
 *
 * Where the row has no room for a field that can be typed in, always so on a
 * phone, it is an icon that opens the field over the row. On a wide screen the
 * results stay open while verses are added or read, until Escape or a click
 * elsewhere; on a phone they cover the canvas, so they make way.
 */
const SearchField = forwardRef<SearchFieldRef, SearchFieldProps>(
  ({ isMobile, asIcon, onVerseSelect, onAddVerse, networkVerses }, ref) => {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const rootRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const toggleRef = useRef<HTMLButtonElement>(null);

    useImperativeHandle(ref, () => ({
      focus: () => {
        setExpanded(true);
        // Also when the cursor is there already and the results were closed.
        setOpen(true);
        // The field may only now be rendering, so focus after it exists.
        requestAnimationFrame(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        });
      },
    }));

    useEffect(() => {
      if (!open && !expanded) return;
      const onDown = (e: MouseEvent) => {
        if (rootRef.current && !rootRef.current.contains(e.target as globalThis.Node)) {
          setOpen(false);
          // Left open on a wide screen it would cover the buttons of the row.
          if (!query || !isMobile) setExpanded(false);
        }
      };
      // Capture, not bubble: React Flow's drag handling stops mousedown from
      // propagating, so a listener on the way up never hears a click that
      // landed on the canvas — the largest target in the app.
      const onEsc = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !open) return;
        // The canvas listens for Escape too; while the panel is up it is ours.
        e.stopPropagation();
        // From a result too, so that Escape again reaches the field.
        inputRef.current?.focus();
        setOpen(false);
      };
      document.addEventListener('mousedown', onDown, true);
      document.addEventListener('keydown', onEsc, true);
      return () => {
        document.removeEventListener('mousedown', onDown, true);
        document.removeEventListener('keydown', onEsc, true);
      };
    }, [open, expanded, query, isMobile]);

    const q = query.trim().toLowerCase();
    const found = useMemo(() => (q ? verses.filter((verse) => matchesVerse(q, verse)) : []), [q]);
    const results = useMemo(
      () => found.slice(0, isMobile ? SHOWN_ON_PHONE : SHOWN),
      [found, isMobile],
    );

    // Choosing a result (click or Enter) puts it on the canvas; the book
    // button beside it only opens it to read.
    const done = () => {
      if (!isMobile) return;
      setOpen(false);
      setExpanded(false);
      inputRef.current?.blur();
    };
    const read = (verseId: string) => {
      onVerseSelect(verseId);
      done();
    };
    const select = (verseId: string) => {
      onAddVerse(verseId);
      done();
    };

    const clear = () => {
      setQuery('');
      setActiveIndex(0);
      inputRef.current?.focus();
    };

    const close = () => {
      setOpen(false);
      setExpanded(false);
      inputRef.current?.blur();
      if (asIcon && !isMobile) requestAnimationFrame(() => toggleRef.current?.focus());
    };

    // Tabbing on from the field or its results. A phone keeps them.
    const onBlur = (e: React.FocusEvent) => {
      if (isMobile || !e.relatedTarget || rootRef.current?.contains(e.relatedTarget)) return;
      setOpen(false);
      setExpanded(false);
    };

    const onKeyDown = (e: React.KeyboardEvent) => {
      // The canvas listens for these too; while typing here they are ours.
      if (e.key === 'Escape') {
        // An open panel is dismissed by the document listener above, which
        // leaves the query alone so it can be resumed. Escape again, with the
        // panel already down, is the one that clears and steps out.
        e.stopPropagation();
        if (query) clear();
        else close();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setOpen(true);
        setActiveIndex((i) => Math.max(0, Math.min(i + 1, results.length - 1)));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        select(results[activeIndex].id);
      }
    };

    const hasQuery = q !== '';
    const showDropdown = open && hasQuery;
    // Focused but empty: say what the field matches on rather than showing a
    // blank panel or nothing at all.
    const showHint = open && !hasQuery;

    const count = `${found.length} ${found.length === 1 ? 'verse' : 'verses'}`;

    if (asIcon && !expanded) {
      return (
        <div className="sf-root is-collapsed" ref={rootRef}>
          <button
            ref={toggleRef}
            type="button"
            className="sf-toggle"
            title={isMobile ? undefined : 'Search verses (/)'}
            onClick={() => {
              setExpanded(true);
              requestAnimationFrame(() => inputRef.current?.focus());
            }}
            aria-label="Search verses"
            aria-expanded={false}
          >
            <Search size={18} />
          </button>
        </div>
      );
    }

    return (
      <div className={`sf-root ${asIcon ? 'is-expanded' : ''}`} ref={rootRef} onBlur={onBlur}>
        <div className={`sf-field ${showDropdown ? 'is-open' : ''}`}>
          <Search size={16} className="sf-icon" />
          <input
            ref={inputRef}
            type="text"
            className="sf-input"
            placeholder="Search verses"
            value={query}
            role="combobox"
            aria-expanded={showDropdown || showHint}
            aria-controls="sf-results"
            aria-activedescendant={showDropdown && results[activeIndex] ? `sf-opt-${results[activeIndex].id}` : undefined}
            aria-autocomplete="list"
            aria-label="Search verses"
            onFocus={() => { setOpen(true); setExpanded(true); }}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
              setOpen(true);
            }}
            onKeyDown={onKeyDown}
          />
          {query ? (
            <button type="button" className="sf-clear" onClick={clear} aria-label="Clear search">
              <X size={14} />
            </button>
          ) : asIcon ? (
            <button type="button" className="sf-clear" onClick={close} aria-label="Close search">
              <X size={14} />
            </button>
          ) : (
            <kbd className="sf-kbd">⌘K</kbd>
          )}
        </div>

        {showHint && (
          <div className="sf-dropdown">
            <span className="sf-hint">
              Search all <strong>{verses.length}</strong> verses by number like{' '}
              <strong>2.47</strong>, concept like <strong>karma</strong>, theme, or Sanskrit.
            </span>
          </div>
        )}

        {showDropdown && (
          <div className="sf-dropdown">
            {!isMobile && (
              <p className="sf-count" role="status">
                {found.length > SHOWN ? `First ${SHOWN} of ${count}` : count}
              </p>
            )}
            <SearchResults
              // A new search starts at the top of its list.
              key={q}
              id="sf-results"
              results={results}
              query={query}
              activeIndex={activeIndex}
              onActive={setActiveIndex}
              networkVerses={networkVerses}
              onAdd={select}
              onRead={read}
            />
          </div>
        )}
      </div>
    );
  },
);

SearchField.displayName = 'SearchField';
export default SearchField;
