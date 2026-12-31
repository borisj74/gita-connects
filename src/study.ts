/**
 * A study: a saved network with a question, an outline and a conclusion.
 *
 * All of it is plain immutable data, saved as one `study` field on the network.
 * Every object here may carry keys this version does not know (a later one may
 * mark a text as an AI draft, say). They are kept through every edit, import,
 * sync and visit to the sky, so an older copy of the app never strips them.
 */

/** Something the reader wrote, with room for marks added later. */
export interface Written {
  text: string;
  [mark: string]: unknown;
}

export interface Heading {
  id: string;
  title: string;
  verses: string[];
  [mark: string]: unknown;
}

export interface Study {
  question: string;
  outline: Heading[];
  /** Why each verse is in this study, by verse id. Kept when a verse leaves, so it comes back with it. */
  reasons: Record<string, Written>;
  conclusion: Written;
  [mark: string]: unknown;
}

export const QUESTION_MAX = 200;
export const HEADING_MAX = 120;
export const VERSE_REASON_MAX = 2000;
export const CONCLUSION_MAX = 20000;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const written = (v: unknown): Written =>
  isObject(v) ? { ...v, text: typeof v.text === 'string' ? v.text : '' } : { text: typeof v === 'string' ? v : '' };

export const newStudy = (question: string): Study => ({
  question: question.trim(),
  outline: [],
  reasons: {},
  conclusion: { text: '' },
});

/** Read a study that came from a file, the account or storage. Undefined when there is none. */
export function parseStudy(v: unknown): Study | undefined {
  if (!isObject(v)) return undefined;
  const ids = new Set<string>();
  const placed = new Set<string>();
  const outline = (Array.isArray(v.outline) ? v.outline : []).filter(isObject).map((h, i): Heading => {
    let id = typeof h.id === 'string' && h.id ? h.id : `h${i}`;
    while (ids.has(id)) id += 'x';
    ids.add(id);
    const verses = (Array.isArray(h.verses) ? h.verses : []).filter((x): x is string => {
      if (typeof x !== 'string' || placed.has(x)) return false;
      placed.add(x);
      return true;
    });
    return { ...h, id, title: typeof h.title === 'string' ? h.title : '', verses };
  });
  return {
    ...v,
    question: typeof v.question === 'string' ? v.question : '',
    outline,
    reasons: Object.fromEntries(Object.entries(isObject(v.reasons) ? v.reasons : {}).map(([id, r]) => [id, written(r)])),
    conclusion: written(v.conclusion),
  };
}

export const setQuestion = (s: Study, question: string): Study => ({ ...s, question });

export const setConclusion = (s: Study, text: string): Study => ({ ...s, conclusion: { ...s.conclusion, text } });

export const setReason = (s: Study, verse: string, text: string): Study => ({
  ...s,
  reasons: { ...s.reasons, [verse]: { ...s.reasons[verse], text } },
});

export const reasonFor = (s: Study, verse: string): string => s.reasons[verse]?.text ?? '';

export const addHeading = (s: Study, id: string, title = ''): Study => ({
  ...s,
  outline: [...s.outline, { id, title, verses: [] }],
});

export const renameHeading = (s: Study, id: string, title: string): Study => ({
  ...s,
  outline: s.outline.map((h) => (h.id === id ? { ...h, title } : h)),
});

/** Its verses go back to "Not placed yet". */
export const removeHeading = (s: Study, id: string): Study => ({
  ...s,
  outline: s.outline.filter((h) => h.id !== id),
});

/** Move a heading, with its verses, in front of another one, or to the end. */
export function moveHeading(s: Study, id: string, before: string | null): Study {
  const moving = s.outline.find((h) => h.id === id);
  if (!moving || before === id) return s;
  const rest = s.outline.filter((h) => h.id !== id);
  const at = before === null ? -1 : rest.findIndex((h) => h.id === before);
  return { ...s, outline: at < 0 ? [...rest, moving] : [...rest.slice(0, at), moving, ...rest.slice(at)] };
}

/** Put a verse under a heading, in front of another verse or at the end. No heading: not placed. */
export function placeVerse(s: Study, verse: string, heading: string | null, before: string | null = null): Study {
  return placeVerses(s, [verse], heading, before);
}

/** Several at once, in the order given. The same study comes back when nothing moves. */
export function placeVerses(
  s: Study,
  moving: readonly string[],
  heading: string | null,
  before: string | null = null,
): Study {
  const target = s.outline.find((h) => h.id === heading)?.verses ?? [];
  // Dropped in front of one that is moving too: in front of the next that stays.
  const from = before === null ? -1 : target.indexOf(before);
  const stop = from < 0 ? undefined : target.slice(from).find((v) => !moving.includes(v));
  const outline = s.outline.map((h) => {
    const verses = h.verses.filter((v) => !moving.includes(v));
    if (h.id === heading) {
      const at = stop === undefined ? verses.length : verses.indexOf(stop);
      verses.splice(at, 0, ...moving);
    }
    const same = verses.length === h.verses.length && verses.every((v, i) => v === h.verses[i]);
    return same ? h : { ...h, verses };
  });
  return outline.every((h, i) => h === s.outline[i]) ? s : { ...s, outline };
}

/** Take verses out of the outline. What was written about them stays, in case they return. */
export function withoutVerses(s: Study, gone: ReadonlySet<string>): Study {
  if (!s.outline.some((h) => h.verses.some((v) => gone.has(v)))) return s;
  return { ...s, outline: s.outline.map((h) => ({ ...h, verses: h.verses.filter((v) => !gone.has(v)) })) };
}

/** Forget why a verse was here, for when the reader removes it from the study. */
export function withoutReason(s: Study, verse: string): Study {
  if (!(verse in s.reasons)) return s;
  const { [verse]: _gone, ...reasons } = s.reasons;
  return { ...s, reasons };
}

export interface OutlineView {
  sections: { heading: Heading; verses: string[] }[];
  /** On the canvas, but under no heading. */
  loose: string[];
}

/** The outline with only the verses that are on the canvas, and the ones still without a place. */
export function viewOf(s: Study, onCanvas: readonly string[]): OutlineView {
  const here = new Set(onCanvas);
  const sections = s.outline.map((heading) => ({ heading, verses: heading.verses.filter((v) => here.has(v)) }));
  const placed = new Set(sections.flatMap((x) => x.verses));
  return { sections, loose: onCanvas.filter((v) => !placed.has(v)) };
}

const joined = (...texts: string[]) => [...new Set(texts.map((t) => t.trim()).filter(Boolean))].join('\n\n');

/**
 * Two networks became one. The one that stays keeps its question; the other's
 * question and conclusion are added to the end of its conclusion.
 */
export function mergeStudies(keep: Study | undefined, gone: Study | undefined): Study | undefined {
  if (!keep || !gone) return keep ?? gone;
  const placed = new Set(keep.outline.flatMap((h) => h.verses));
  const ids = new Set(keep.outline.map((h) => h.id));
  const reasons = { ...gone.reasons, ...keep.reasons };
  for (const v of Object.keys(gone.reasons)) {
    if (!keep.reasons[v]) continue;
    const text = joined(keep.reasons[v].text, gone.reasons[v].text);
    reasons[v] = { ...gone.reasons[v], ...keep.reasons[v], text };
  }
  return {
    ...gone,
    ...keep,
    outline: [
      ...keep.outline,
      ...gone.outline.map((h) => {
        let id = h.id;
        while (ids.has(id)) id += 'x';
        ids.add(id);
        return { ...h, id, verses: h.verses.filter((v) => !placed.has(v)) };
      }),
    ],
    reasons,
    conclusion: {
      ...gone.conclusion,
      ...keep.conclusion,
      text: joined(keep.conclusion.text, gone.question, gone.conclusion.text),
    },
  };
}

/** A name for the saved network, from its question. */
export function nameFromQuestion(question: string): string {
  const q = question.replace(/\s+/g, ' ').trim();
  if (q.length <= 48) return q || 'New study';
  const cut = q.slice(0, 47);
  const space = cut.lastIndexOf(' ');
  return `${cut.slice(0, space > 24 ? space : 47)}…`;
}
