import { useBookCredit } from '../hooks/useVerseText.js';
import './CanvasCredit.css';

/**
 * The credit the Bhaktivedanta Book Trust's permission requires alongside its
 * text. Verse cards show the translation, so the canvas carries one credit line
 * for all of them, under the cards rather than over them. Plain text, no link.
 */
export default function CanvasCredit({ verseIds }: { verseIds: ReadonlySet<string> }) {
  const credit = useBookCredit(verseIds);
  if (!credit) return null;
  return <footer className="canvas-credit">{credit}</footer>;
}
