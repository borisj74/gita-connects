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
  /** Open the verse in the reading panel, without touching the canvas. */
  onVerseSelect: (verseId: string) => void;
  /** Put the verse on the canvas (or bring it into view if it is already there). */
  onAddVerse: (verseId: string) => void;
  networkVerses: Set<string>;
}

/**
 * Search on a phone. On a wide screen it is in the side pane (PaneSearch).
 *
 * There is no room here for a field that reads as a field: it competes with
 * Chapters and the actions menu and ends up too narrow to type in. So it
 * collapses to an icon and takes the full width of the toolbar once tapped,
 * with the results in a dropdown under it.
 */
const SearchField = forwardRef<SearchFieldRef, SearchFieldProps>(
  ({ onVerseSelect, onAddVerse, networkVerses }, ref) => {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const rootRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    useImperativeHandle(ref, () => ({
      focus: () => {
        setExpanded(true);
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
          if (!query) setExpanded(false);
        }
      };
      // Capture, not bubble: React Flow's drag handling stops mousedown from
      // propagating, so a listener on the way up never hears a click that
      // landed on the canvas — the largest target in the app.
      const onEsc = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !open) return;
        // The canvas listens for Escape too; while the panel is up it is ours.
        e.stopPropagation();
        setOpen(false);
      };
      document.addEventListener('mousedown', onDown, true);
      document.addEventListener('keydown', onEsc, true);
      return () => {
        document.removeEventListener('mousedown', onDown, true);
        document.removeEventListener('keydown', onEsc, true);
      };
    }, [open, expanded, query]);

    const results = useMemo(() => {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      return verses
        .filter((verse) => matchesVerse(q, verse))
        .slice(0, 8);
    }, [query]);

    // Choosing a result (click or Enter) puts it on the canvas; the book
    // button beside it only opens it to read.
    const done = () => {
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

    const onKeyDown = (e: React.KeyboardEvent) => {
      // The canvas listens for these too; while typing here they are ours.
      if (e.key === 'Escape') {
        // An open panel is dismissed by the document listener above, which
        // leaves the query alone so it can be resumed. Escape again, with the
        // panel already down, is the one that clears and steps out.
        e.stopPropagation();
        if (query) clear();
        else {
          setExpanded(false);
          inputRef.current?.blur();
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setOpen(true);
        setActiveIndex((i) => Math.min(i + 1, results.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        select(results[activeIndex].id);
      }
    };

    const hasQuery = query.trim().length > 0;
    const showDropdown = open && hasQuery;
    // Focused but empty: say what the field matches on rather than showing a
    // blank panel or nothing at all.
    const showHint = open && !hasQuery;

    if (!expanded) {
      return (
        <div className="sf-root is-collapsed" ref={rootRef}>
          <button
            type="button"
            className="sf-toggle"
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
      <div className="sf-root is-expanded" ref={rootRef}>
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
            onFocus={() => setOpen(true)}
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
          ) : (
            <button
              type="button"
              className="sf-clear"
              onClick={() => setExpanded(false)}
              aria-label="Close search"
            >
              <X size={14} />
            </button>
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
          <SearchResults
            id="sf-results"
            className="sf-dropdown"
            results={results}
            query={query}
            activeIndex={activeIndex}
            onActive={setActiveIndex}
            networkVerses={networkVerses}
            onAdd={select}
            onRead={read}
          />
        )}
      </div>
    );
  },
);

SearchField.displayName = 'SearchField';
export default SearchField;
