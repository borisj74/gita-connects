import type { Edge } from 'reactflow';
import { connections } from './data/index.js';

/**
 * The reader's own reason for a connection.
 *
 * On a line they drew it is the line's description. A link that came from the
 * app already has our description, so there the reader's reason sits beside it
 * in `data.reason`, and the two are never mixed up.
 */

export const LINK_REASON_MAX = 500;

type EdgeLike = Pick<Edge, 'id' | 'label' | 'data'>;

const appLinks = new Set(connections.map((c) => `${c.from}-${c.to}-${c.type}`));
/** A link the canvas added from the app's own data. */
export const isAppLink = (e: { id: string }) => appLinks.has(e.id);

const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Words an accepted suggestion came with. */
const isSuggestionText = (e: EdgeLike, said: string) =>
  e.id.includes('-suggested-') && /^(Shared concepts: .+|Similar theme)$/.test(said);

/** Words the app once filled in when the reader wrote none. */
const isFiller = (e: EdgeLike, said: string) =>
  said === 'User-created connection' || said === `${text(e.label)} connection`;

/** What the reader wrote about this connection, or '' if nothing. */
export function reasonOf(e: EdgeLike): string {
  if (isAppLink(e)) return text(e.data?.reason);
  const said = text(e.data?.description);
  return isFiller(e, said) || isSuggestionText(e, said) ? '' : said;
}

/** What the app says about this connection, or ''. */
export function ourWordsOn(e: EdgeLike): string {
  const said = text(e.data?.description);
  return isAppLink(e) || isSuggestionText(e, said) ? said : '';
}

export function withReason(e: Edge, reason: string): Edge {
  return { ...e, data: { ...e.data, [isAppLink(e) ? 'reason' : 'description']: reason } };
}

export const typeOfEdge = (e: EdgeLike): string => text(e.data?.typeId) || text(e.label);
