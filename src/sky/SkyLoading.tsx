import { useLayoutEffect } from 'react';
import { loadingText } from './loadingText.js';

/** While the night sky's code loads. The sky's opening takes over from it. */
export function SkyLoading() {
  useLayoutEffect(() => {
    loadingText.shown = true;
  }, []);
  return <div className="sky-opening" role="status">{loadingText.words}</div>;
}
