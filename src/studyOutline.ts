import type { Edge } from 'reactflow';
import { getTypeLabel, type ConnectionTypeDef } from './connectionTypes.js';
import { getVerse } from './data/index.js';
import { reasonOf, typeOfEdge } from './reasons.js';
import { reasonFor, viewOf, type Study } from './study.js';

/**
 * A study as it is read from start to finish, for "Copy outline" and the PDF.
 * Only our own words and the reader's: never the book's translation.
 */

export interface OutlineLink {
  from: string;
  to: string;
  type: string;
  kind: string;
  reason: string;
}

export interface OutlineVerse {
  id: string;
  theme: string;
  reason: string;
  /** Connections to the next verse under the same heading. */
  toNext: OutlineLink[];
}

export interface Outline {
  question: string;
  sections: { title: string; verses: OutlineVerse[] }[];
  conclusion: string;
  /** Connections between verses that are not next to each other. */
  others: OutlineLink[];
  /** How many verses were left out because they have no place yet. */
  leftOut: number;
}

export const linksBetween = (edges: readonly Edge[], a: string, b: string): Edge[] =>
  edges.filter((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a));

export function outlineOf(
  study: Study,
  onCanvas: readonly string[],
  edges: readonly Edge[],
  types: ConnectionTypeDef[],
): Outline {
  const view = viewOf(study, onCanvas);
  const link = (e: Edge): OutlineLink => {
    const type = typeOfEdge(e);
    return { from: e.source, to: e.target, type, kind: getTypeLabel(types, type) || type, reason: reasonOf(e).trim() };
  };
  const shown = new Set<string>();
  // A topic without a name or verses, such as the one a study starts with, says nothing yet.
  const sections = view.sections.map(({ heading, verses }) => ({
    title: heading.title.trim(),
    verses: verses.map((id, i): OutlineVerse => {
      const next = verses[i + 1] ? linksBetween(edges, id, verses[i + 1]) : [];
      next.forEach((e) => shown.add(e.id));
      return { id, theme: getVerse(id)?.theme ?? '', reason: reasonFor(study, id).trim(), toNext: next.map(link) };
    }),
  })).filter((s) => s.title || s.verses.length > 0);

  const order = new Map(view.sections.flatMap((s) => s.verses).map((v, i) => [v, i]));
  const first = (e: Edge) => Math.min(order.get(e.source) ?? Infinity, order.get(e.target) ?? Infinity);
  const others = edges
    .filter((e) => !shown.has(e.id))
    // A connection to a verse without a place is only here to keep the reader's reason.
    .filter((e) => (order.has(e.source) && order.has(e.target)) || reasonOf(e).trim() !== '')
    .map((e, i) => ({ e, i }))
    .sort((a, b) => first(a.e) - first(b.e) || a.i - b.i)
    .map(({ e }) => link(e));

  return {
    question: study.question.trim(),
    sections,
    conclusion: study.conclusion.text.trim(),
    others,
    leftOut: view.loose.length,
  };
}

const indent = (text: string) => text.split('\n').map((l) => (l ? `  ${l}` : l)).join('\n');
const linkLine = (l: OutlineLink) => `${l.from} → ${l.to}  ${l.kind}${l.reason ? `: ${l.reason}` : ''}`;

/** The outline as plain text, to paste anywhere. */
export function outlineAsText(o: Outline): string {
  const blocks: string[] = [o.question];
  for (const s of o.sections) {
    const lines = [s.title || 'Untitled topic'];
    for (const v of s.verses) {
      lines.push(`${v.id}  ${v.theme}`.trim());
      if (v.reason) lines.push(indent(v.reason));
      v.toNext.forEach((l) => lines.push(indent(linkLine(l))));
    }
    blocks.push(lines.join('\n'));
  }
  if (o.conclusion) blocks.push(`Conclusion\n${o.conclusion}`);
  if (o.others.length) blocks.push(['Other connections', ...o.others.map(linkLine)].join('\n'));
  return `${blocks.filter(Boolean).join('\n\n')}\n`;
}

/** "2 verses without a place were left out.", or '' when none were. */
export const leftOutNote = (n: number) =>
  n === 0 ? '' : `${n} ${n === 1 ? 'verse' : 'verses'} without a place ${n === 1 ? 'was' : 'were'} left out.`;
