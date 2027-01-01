import { useBookCredit } from '../hooks/useVerseText.js';
import './CanvasCredit.css';

/**
 * The credit the Bhaktivedanta Book Trust's permission requires alongside its
 * text. Verse cards show the translation, so one line credits all of them: in
 * the side pane's footer, or on the canvas while the pane is closed. Plain
 * text, no link.
 */
export default function CanvasCredit({ verseIds, onCanvas = false }: {
  verseIds: ReadonlySet<string>;
  onCanvas?: boolean;
}) {
  const credit = useBookCredit(verseIds);
  if (!credit) return null;
  return <p className={`book-note ${onCanvas ? 'on-canvas' : ''}`}>{credit}</p>;
}
