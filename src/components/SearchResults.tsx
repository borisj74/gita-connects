import { useEffect, useRef } from 'react';
import { BookOpen, Check, SearchX } from 'lucide-react';
import type { Verse } from '../types.js';

interface SearchResultsProps {
  /** The list's id, which the search field points at. */
  id: string;
  className?: string;
  results: readonly Verse[];
  query: string;
  activeIndex: number;
  onActive: (index: number) => void;
  networkVerses: Set<string>;
  /** Put the verse on the canvas. */
  onAdd: (verseId: string) => void;
  /** Open the verse to read, without touching the canvas. */
  onRead: (verseId: string) => void;
}

/** Bold the matched run inside a result, so it is obvious why it matched. */
function highlight(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="sf-highlight">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

/** The verses a search found: in the side pane, and under the field on a phone. */
export default function SearchResults({
  id, className = '', results, query, activeIndex, onActive, networkVerses, onAdd, onRead,
}: SearchResultsProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.querySelector('.is-active')?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, query]);

  return (
    <div className={className} id={id} ref={listRef} role="listbox" aria-label="Search results">
      {results.length > 0 ? (
        results.map((verse, index) => (
          <div
            key={verse.id}
            id={`sf-opt-${verse.id}`}
            role="option"
            aria-selected={index === activeIndex}
            className={`sf-result ${index === activeIndex ? 'is-active' : ''}`}
            // Moving, not entering: rows that scroll under a still pointer stay as they are.
            onMouseMove={() => { if (index !== activeIndex) onActive(index); }}
          >
            <button type="button" className="sf-result-main" onClick={() => onAdd(verse.id)}>
              <span className="sf-result-head">
                <span className="sf-result-id">{highlight(verse.id, query)}</span>
                <span className="sf-result-chapter">Ch. {verse.chapter}</span>
                {networkVerses.has(verse.id) && (
                  <span className="sf-result-on-canvas">
                    <Check size={12} strokeWidth={2.6} aria-hidden="true" /> On canvas
                  </span>
                )}
              </span>
              <span className="sf-result-theme">
                {highlight(verse.theme ?? verse.transliteration, query)}
              </span>
              <span className="sf-result-concepts">
                {verse.concepts.slice(0, 3).map((c) => (
                  <span key={c} className="sf-result-concept">{highlight(c, query)}</span>
                ))}
              </span>
            </button>
            <button
              type="button"
              className="sf-result-add"
              onClick={() => onRead(verse.id)}
              title="Read without adding"
              aria-label={`Read ${verse.id} without adding it`}
            >
              <BookOpen size={16} />
            </button>
          </div>
        ))
      ) : (
        <div className="sf-empty">
          <SearchX size={22} />
          <span className="sf-empty-title">No verses found</span>
          <span className="sf-empty-hint">
            Try a verse number like 2.47, a concept like karma, or a theme
          </span>
        </div>
      )}
    </div>
  );
}
