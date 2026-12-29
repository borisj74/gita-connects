import { useCallback, useEffect, useState } from 'react';

export type AppView = 'canvas' | 'sky';

const viewIn = (search: string): AppView => (new URLSearchParams(search).get('view') === 'sky' ? 'sky' : 'canvas');

/** Canvas or night sky, kept in the address (/app?view=sky) so it can be linked to and Back works. */
export function useAppView(): [AppView, (view: AppView) => void] {
  const [view, setView] = useState<AppView>(() => viewIn(window.location.search));

  useEffect(() => {
    const onBack = () => setView(viewIn(window.location.search));
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);

  const show = useCallback((next: AppView) => {
    const url = new URL(window.location.href);
    if (next === 'sky') url.searchParams.set('view', 'sky');
    else url.searchParams.delete('view');
    if (url.href !== window.location.href) window.history.pushState(null, '', url);
    setView(next);
  }, []);

  return [view, show];
}
