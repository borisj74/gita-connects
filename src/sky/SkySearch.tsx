import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Search, Sparkle } from 'lucide-react';
import { verses } from '../data/index.js';
import { matchesVerse } from '../verseSearch.js';
import { matchingKeys, startsWith, type SkyWord } from './words.js';

export interface SkySearchRef {
  focus: () => void;
}

const MOST = 12;
/** How many key words are offered at once. */
const MOST_WORDS = 3;

/** Find a verse and fly to it, follow a word, or choose the second verse of a line. */
export const SkySearch = forwardRef<SkySearchRef, {
  placeholder: string;
  /** The verse the line starts from, which can't be its own partner. */
  except: string | null;
  onPick: (verseId: string) => void;
  onFollow: (word: string) => void;
  onLeave: () => void;
}>(function SkySearch({ placeholder, except, onPick, onFollow, onLeave }, ref) {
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

  /** A key word comes first. Any other text comes last, because it is most often a search for a verse. */
  const rows = useMemo(() => {
    const found = hits.map((verse) => ({ id: verse.id, verse, word: null }));
    if (except) return found;
    const row = (word: SkyWord) => ({ id: `word-${word.id.replace(/\s+/g, '-')}`, verse: null, word });
    const keys = matchingKeys(query);
    const other = keys.length ? null : startsWith(query);
    return [...keys.slice(0, MOST_WORDS).map(row), ...found, ...(other ? [row(other)] : [])];
  }, [hits, query, except]);

  const pick = ({ verse, word }: (typeof rows)[number]) => {
    setQuery('');
    setOpen(false);
    input.current?.blur();
    if (verse) onPick(verse.id);
    else onFollow(word!.id);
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
        aria-activedescendant={shown && rows[active] ? `sky-hit-${rows[active].id}` : undefined}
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
            setActive(Math.min(Math.max(next, 0), Math.max(rows.length - 1, 0)));
          } else if (e.key === 'Enter' && rows[active]) {
            e.preventDefault();
            pick(rows[active]);
          } else if (e.key === 'Escape') {
            setQuery('');
            onLeave();
          }
        }}
      />
      {shown && (
        <ul id="sky-hits" role="listbox" aria-label={except ? 'Verses' : 'Words and verses'}>
          {rows.map((r, n) => (
            <li
              key={r.id}
              id={`sky-hit-${r.id}`}
              className={r.word ? 'is-word' : undefined}
              role="option"
              aria-selected={n === active}
              ref={n === active ? (el) => el?.scrollIntoView?.({ block: 'nearest' }) : undefined}
              // Keep the field focused, so leaving it doesn't close the list before the click lands.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => pick(r)}
            >
              {r.word ? (
                <>
                  <Sparkle className="sky-theme-star" size={16} aria-hidden="true" />
                  <span>{r.word.key ? `Follow ${r.word.title}` : r.word.title}</span>
                  <small>{r.word.count} {r.word.count === 1 ? 'verse' : 'verses'}</small>
                </>
              ) : (
                <>
                  <b className="sky-id">{r.verse!.id}</b>
                  <span>{r.verse!.theme ?? r.verse!.transliteration}</span>
                </>
              )}
            </li>
          ))}
          {rows.length === 0 && (
            <li className="sky-muted">No verse matches. Try a number like 2.47 or a word like devotion.</li>
          )}
        </ul>
      )}
    </div>
  );
});
