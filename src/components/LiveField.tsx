import { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface LiveFieldProps {
  value: string;
  onChange: (text: string) => void;
  label: string;
  placeholder?: string;
  maxLength?: number;
  className?: string;
  /** One paragraph: Enter finishes instead of starting a new line. */
  singleLine?: boolean;
  id?: string;
  autoFocus?: boolean;
}

/**
 * A text box that grows with its text and hands on every change as it is
 * typed. Its value may come back a moment later, through the canvas, so it
 * shows what was typed until then; anything else that arrives (undo, a newer
 * copy of the network) replaces it.
 */
export default function LiveField({
  value, onChange, label, placeholder, maxLength, className, singleLine = false, id, autoFocus,
}: LiveFieldProps) {
  const [draft, setDraft] = useState(value);
  const sent = useRef<string[]>([]);
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const at = sent.current.indexOf(value);
    if (at >= 0) {
      sent.current.splice(0, at + 1);
      return;
    }
    sent.current = [];
    // The text changed somewhere else, which only the new value tells us.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(value);
  }, [value]);

  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight + 2}px`;
  };
  useLayoutEffect(fit, [draft]);
  useEffect(() => {
    // Again once the fonts are in, and whenever the box gets wider or narrower.
    void document.fonts?.ready.then(fit);
    let width = 0;
    const watch = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === width) return;
      width = entry.contentRect.width;
      fit();
    });
    if (ref.current) watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);

  return (
    <textarea
      ref={ref}
      id={id}
      rows={1}
      className={`live-field ${className ?? ''}`}
      value={draft}
      aria-label={id ? undefined : label}
      placeholder={placeholder}
      maxLength={maxLength}
      autoFocus={autoFocus}
      onChange={(e) => {
        const text = singleLine ? e.target.value.replace(/[\r\n]+/g, ' ') : e.target.value;
        if (text === draft) return;
        sent.current.push(text);
        setDraft(text);
        onChange(text);
      }}
      onKeyDown={(e) => {
        if (singleLine && e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}
