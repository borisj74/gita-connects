import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import CanvasCredit from './CanvasCredit.js';
import { fetchVerseText } from '../hooks/useVerseText.js';

const CREDIT = 'Content used with permission of the book’s publisher.';

describe('CanvasCredit', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('appears once a verse on the canvas has its translation, as text with no link', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ translation: 'Placeholder.', attribution: CREDIT })));
    render(<CanvasCredit verseIds={new Set(['9.1', '9.2'])} />);
    expect(screen.queryByText(CREDIT)).not.toBeInTheDocument();

    await act(() => fetchVerseText('9.2'));
    expect(screen.getByText(CREDIT)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('stays away while no verse on the canvas shows one', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ translation: 'Placeholder.', attribution: CREDIT })));
    render(<CanvasCredit verseIds={new Set(['9.3'])} />);
    await act(() => fetchVerseText('9.4'));
    expect(screen.queryByText(CREDIT)).not.toBeInTheDocument();
  });
});
