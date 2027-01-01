import {
  useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref,
} from 'react';
import { Search, X } from 'lucide-react';
import { verses } from '../data/index.js';
import { matchesVerse } from '../verseSearch.js';
import type { SearchFieldRef } from './SearchField.js';
import SearchResults from './SearchResults.js';
import './SearchField.css';
import './PaneSearch.css';

interface PaneSearchProps {
  ref?: Ref<SearchFieldRef>;
  query: string;
  onQueryChange: (query: string) => void;
  /** Open the verse in the reading panel, without touching the canvas. */
  onVerseSelect: (verseId: string) => void;
  /** Put the verse on the canvas (or bring it into view if it is already there). */
  onAddVerse: (verseId: string) => void;
  networkVerses: Set<string>;
  /** The chapters, which the results take the place of. */
  children: ReactNode;
}

/** More rows than this help nobody, and would slow down typing. */
const SHOWN = 50;

/**
 * Search in the side pane. The results cover the chapters rather than replace
 * them: the chapters stay laid out underneath, so they come back with the same
 * ones open and the same scroll position.
 */
export default function PaneSearch({
  ref, query, onQueryChange, onVerseSelect, onAddVerse, networkVerses, children,
}: PaneSearchProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useImperativeHandle(ref, () => ({
    // The pane may only now be opening, so focus after it has.
    focus: () => void requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }),
  }), []);

  const q = query.trim().toLowerCase();
  const found = useMemo(() => (q ? verses.filter((v) => matchesVerse(q, v)) : []), [q]);
  const results = useMemo(() => found.slice(0, SHOWN), [found]);

  const search = (text: string) => {
    onQueryChange(text);
    setActiveIndex(0);
  };
  const clear = () => {
    search('');
    inputRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, Math.min(i + 1, results.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      onAddVerse(results[activeIndex].id);
    } else if (e.key === 'Escape' && !query) {
      e.stopPropagation();
      inputRef.current?.blur();
    }
  };
  // From the field and from the results alike. The app listens for Escape too;
  // while there is a search here, it is ours.
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !query) return;
    e.stopPropagation();
    clear();
  };

  const count = `${found.length} ${found.length === 1 ? 'verse' : 'verses'}`;

  return (
    <div className="pane-search" onKeyDown={onEscape}>
      <div className="pane-search-field">
        <div className="sf-field">
          <Search size={16} className="sf-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="sf-input"
            placeholder="Search verses"
            value={query}
            role="combobox"
            aria-expanded={q !== ''}
            aria-controls="pane-results"
            aria-activedescendant={results[activeIndex] ? `sf-opt-${results[activeIndex].id}` : undefined}
            aria-autocomplete="list"
            aria-label="Search verses"
            onChange={(e) => search(e.target.value)}
            onKeyDown={onKeyDown}
          />
          {query ? (
            <button type="button" className="sf-clear" onClick={clear} aria-label="Clear search">
              <X size={14} />
            </button>
          ) : (
            <kbd className="sf-kbd">⌘K</kbd>
          )}
        </div>
      </div>
      <div className="pane-body">
        <div className={`pane-chapters ${q ? 'is-covered' : ''}`}>{children}</div>
        {q && (
          <div className="pane-results">
            <div className="section-header">
              <div className="section-info">
                <h2 className="section-title">Search results</h2>
                <p className="section-subtitle" role="status">
                  {found.length > SHOWN ? `First ${SHOWN} of ${count}` : count}
                </p>
              </div>
            </div>
            <SearchResults
              // A new search starts at the top of its list.
              key={q}
              id="pane-results"
              className="pane-results-list"
              results={results}
              query={query}
              activeIndex={activeIndex}
              onActive={setActiveIndex}
              networkVerses={networkVerses}
              onAdd={onAddVerse}
              onRead={onVerseSelect}
            />
          </div>
        )}
      </div>
    </div>
  );
}
