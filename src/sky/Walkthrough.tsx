import { X } from 'lucide-react';
import { LESSON_VERSE, type LessonStep, type SkyEngine } from './engine.js';

const STEPS: Record<LessonStep, readonly [title: string, help: string]> = {
  1: [`Pull a line from ${LESSON_VERSE}`, 'Verses that share its ideas light up.'],
  2: ["Drag a chapter's name", 'The whole constellation moves with it.'],
  3: ['It stays where you leave it', 'Use Move to shift a single star.'],
};

/** The short walkthrough: a card that stays put while the sky moves behind it. */
export function Walkthrough({ engine, step, lost, onClose }: {
  engine: SkyEngine;
  step: LessonStep;
  /** The verse to press is out of reach. */
  lost: boolean;
  onClose: () => void;
}) {
  const [title, help] = STEPS[step];
  return (
    <section className="sky-lesson" aria-label="Walkthrough" data-cover>
      <div className="sky-lesson-top">
        <small>{step} of 3</small>
        {lost && (
          <button type="button" className="sky-lesson-find" onClick={engine.showLesson}>
            Show {LESSON_VERSE}
          </button>
        )}
        <button type="button" className="sky-lesson-close" onClick={onClose} aria-label="Close the walkthrough">
          <X size={18} />
        </button>
      </div>
      <h2>{title}</h2>
      <p>{help}</p>
    </section>
  );
}
