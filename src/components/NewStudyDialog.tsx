import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { QUESTION_MAX } from '../study.js';
import LiveField from './LiveField.js';
import ScrimHint from './ScrimHint.js';
import './SavedNetworksDialog.css';
import './SaveLoadControls.css';
import './ExportDialog.css';
import './StudyPanel.css';

interface NewStudyDialogProps {
  verseCount: number;
  /** Starting empty first saves the canvas under this name. Null when nothing would be lost. */
  keepAs: string | null;
  onCancel: () => void;
  /** Returns false when the browser has no room to save it. */
  onStart: (question: string, useCanvas: boolean) => boolean;
}

/** One question, and what to do with the verses already on the canvas. */
export default function NewStudyDialog({ verseCount, keepAs, onCancel, onStart }: NewStudyDialogProps) {
  const [question, setQuestion] = useState('');
  const [useCanvas, setUseCanvas] = useState(true);
  const [full, setFull] = useState(false);
  const dialogRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector('textarea')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const stops = [
        ...dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), textarea, input:checked'),
      ];
      const [first, last] = [stops[0], stops[stops.length - 1]];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      opener?.focus?.();
    };
  }, [onCancel]);

  const start = () => {
    if (!question.trim()) return;
    if (!onStart(question, verseCount > 0 && useCanvas)) setFull(true);
  };

  const choice = (use: boolean, title: string, detail: string | null) => (
    <label className={`export-option ${useCanvas === use ? 'is-selected' : ''}`}>
      <input type="radio" name="study-verses" checked={useCanvas === use} onChange={() => setUseCanvas(use)} />
      <span className="export-option-text">
        <span className="export-option-title">{title}</span>
        {detail && <span className="export-option-desc">{detail}</span>}
      </span>
    </label>
  );

  return createPortal(
    <div className="modal-overlay saved-dialog-overlay" onClick={onCancel}>
      <ScrimHint />
      <form
        ref={dialogRef}
        className="saved-dialog save-dialog study-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-study-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          start();
        }}
      >
        <div className="saved-dialog-header">
          <h2 id="new-study-title" className="saved-dialog-title">New study</h2>
          <button type="button" className="saved-dialog-close" onClick={onCancel} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div
          className="save-dialog-body"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              start();
            }
          }}
        >
          <label className="save-dialog-label" htmlFor="study-question">What do you want to find out?</label>
          <LiveField
            id="study-question"
            label="What do you want to find out?"
            value={question}
            onChange={setQuestion}
            maxLength={QUESTION_MAX}
            singleLine
          />
          {verseCount > 0 && (
            <fieldset className="study-choice">
              <legend>
                {verseCount === 1 ? 'There is 1 verse on the canvas.' : `There are ${verseCount} verses on the canvas.`}
              </legend>
              {choice(true, verseCount === 1 ? 'Use this verse' : 'Use these verses', null)}
              {choice(false, 'Start empty', keepAs ? `We save this canvas first, as “${keepAs}”.` : null)}
            </fieldset>
          )}
          {full && (
            <div className="save-dialog-error" role="alert">
              Could not start: this browser's storage is full. Delete a network you no longer need and try again.
            </div>
          )}
        </div>
        <div className="saved-dialog-footer">
          <p className="saved-dialog-note">Only you can see it. It saves by itself.</p>
          <div className="saved-footer-actions">
            <button type="button" className="saved-btn-secondary" onClick={onCancel}>Cancel</button>
            <button type="submit" className="saved-btn-primary" disabled={!question.trim()}>Start</button>
          </div>
        </div>
      </form>
    </div>,
    document.body,
  );
}
