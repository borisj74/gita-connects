import CanvasCredit from './CanvasCredit.js';
import './PaneFooter.css';

/** Stays at the bottom of the side pane, whatever scrolls or is searched above it. */
export default function PaneFooter({ verseIds }: { verseIds: ReadonlySet<string> }) {
  return (
    <footer className="sidebar-legal">
      <a href="/privacy">Privacy</a>
      <a href="/terms">Terms</a>
      <a href="/cookies">Cookies</a>
      <a href="mailto:hello@gitaconnects.com">Contact</a>
      <CanvasCredit verseIds={verseIds} />
    </footer>
  );
}
