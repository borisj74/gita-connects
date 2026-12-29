import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { verses } from '../data/index.js';
import { matchesVerse } from '../verseSearch.js';

export interface SkySearchRef {
  focus: () => void;
}

const MOST = 12;

/** Find a verse and fly to it, or choose the second verse of a line. */
export const SkySearch = forwardRef<SkySearchRef, {
  placeholder: string;
  /** The verse the line starts from, which can't be its own partner. */
  except: string | null;
  onPick: (verseId: string) => void;
  onLeave: () => void;
}>(function SkySearch({ placeholder, except, onPick, onLeave }, ref) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus() }));

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    // The verse with this very number first, then those whose number starts with it.
    const rank = (id: string) => (id === q ? 0 : id.startsWith(q) ? 1 : 2);
    return verses
      .filter((v) => v.id !== except && matchesVerse(q, v))
      .sort((a, b) => rank(a.id) - rank(b.id))
      .slice(0, MOST);
  }, [query, except]);

  const pick = (id: string) => {
    setQuery('');
    setOpen(false);
    input.current?.blur();
    onPick(id);
  };
  const shown = open && query.trim() !== '';
  return (
    <div className="sky-search" data-cover>
      <Search size={16} aria-hidden="true" />
      <input
        ref={input}
        type="text"
        value={query}
        placeholder={placeholder}
        role="combobox"
        aria-label={placeholder}
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls="sky-hits"
        aria-activedescendant={shown && hits[active] ? `sky-hit-${hits[active].id}` : undefined}
        autoComplete="off"
        spellCheck={false}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const next = active + (e.key === 'ArrowDown' ? 1 : -1);
            setActive(Math.min(Math.max(next, 0), Math.max(hits.length - 1, 0)));
          } else if (e.key === 'Enter' && hits[active]) {
            e.preventDefault();
            pick(hits[active].id);
          } else if (e.key === 'Escape') {
            setQuery('');
            onLeave();
          }
        }}
      />
      {shown && (
        <ul id="sky-hits" role="listbox" aria-label="Verses">
          {hits.map((v, n) => (
            <li
              key={v.id}
              id={`sky-hit-${v.id}`}
              role="option"
              aria-selected={n === active}
              ref={n === active ? (el) => el?.scrollIntoView?.({ block: 'nearest' }) : undefined}
              // Keep the field focused, so leaving it doesn't close the list before the click lands.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => pick(v.id)}
            >
              <b className="sky-id">{v.id}</b>
              <span>{v.theme ?? v.transliteration}</span>
            </li>
          ))}
          {hits.length === 0 && (
            <li className="sky-muted">No verse matches. Try a number like 2.47 or a word like devotion.</li>
          )}
        </ul>
      )}
    </div>
  );
});
