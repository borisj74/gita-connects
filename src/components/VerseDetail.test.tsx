import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import VerseDetail from './VerseDetail.js';

vi.mock('../hooks/useVerseText.js', () => ({
  useVerseText: () => ({
    status: 'ready',
    text: {
      sanskrit: '', transliteration: '', synonyms: 'word — meaning', translation: 'Translation.',
      purport: ['First paragraph.', 'Second paragraph.'], attribution: 'Credit', source: '',
    },
  }),
}));

const px = (el: Element, property: string) => parseFloat(getComputedStyle(el).getPropertyValue(property)) || 0;

describe('the spacing of the verse panel', () => {
  const open = (sections: boolean) => {
    localStorage.setItem('gita-connects-detail-sections', JSON.stringify({
      sanskrit: sections, transliteration: sections, translation: sections, commentary: sections,
    }));
    return render(
      <VerseDetail verseId="7.19" onClose={vi.fn()} networkVerses={new Set()} onAddToNetwork={vi.fn()}
        onAddSuggestion={vi.fn()} connectedNeighbors={new Set()} />,
    ).container;
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.theme;
  });

  it.each(['light', 'dark'])('puts no box around the texts in %s mode', (theme) => {
    document.documentElement.dataset.theme = theme;
    const panel = open(true);
    for (const name of ['sanskrit', 'transliteration', 'translation']) {
      const text = panel.querySelector(`.vd-${name}`)!;
      expect([name, px(text, 'padding-top'), px(text, 'padding-left'), px(text, 'border-top-left-radius')]).toEqual([name, 0, 0, 0]);
      expect(getComputedStyle(text).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    }
    expect(getComputedStyle(panel.querySelector('.vd-transliteration')!).fontStyle).toBe('italic');
  });

  it("starts every text under its title's letters, not under the arrow", () => {
    const panel = open(true);
    const bodies = [...panel.querySelectorAll('.vd-disclosure-body')];
    expect(bodies).toHaveLength(4);
    for (const body of bodies) {
      const header = body.previousElementSibling!;
      const arrow = Number(header.querySelector('svg')!.getAttribute('width'));
      expect(px(body, 'padding-left')).toBe(arrow + px(header, 'gap'));
      for (const text of body.children) expect(px(text, 'padding-left') + px(text, 'margin-left')).toBe(0);
    }
  });

  it('keeps 8px under every title, 16px above Word by word and 24px between sections', () => {
    const panel = open(true);
    expect(px(panel.querySelector('.vd-body')!, 'gap')).toBe(24);
    for (const section of panel.querySelectorAll('.vd-section:not(.vd-note)')) expect(px(section, 'gap')).toBe(8);
    for (const body of panel.querySelectorAll('.vd-disclosure-body')) {
      expect([px(body, 'gap'), px(body, 'padding-top'), px(body.firstElementChild!, 'margin-top')]).toEqual([8, 0, 0]);
    }
    const word = panel.querySelector('.vd-disclosure-body .vd-sublabel')!;
    expect(px(word.parentElement!, 'gap') + px(word, 'margin-top')).toBe(16);
  });

  it('leaves nothing behind where a section is closed', () => {
    const panel = open(false);
    const closed = [...panel.querySelectorAll('.vd-disclosure')];
    expect(closed).toHaveLength(4);
    for (const section of closed) {
      expect(section.children).toHaveLength(1);
      expect(px(section, 'padding-bottom') + px(section, 'margin-bottom')).toBe(0);
    }
  });
});

describe('the header of the verse panel', () => {
  const show = (props: Partial<Parameters<typeof VerseDetail>[0]> = {}) => render(
    <VerseDetail verseId="18.66" onClose={vi.fn()} networkVerses={new Set()} onAddToNetwork={vi.fn()}
      onAddSuggestion={vi.fn()} connectedNeighbors={new Set()} onConnectTo={vi.fn()} {...props} />,
  ).container;

  afterEach(cleanup);

  it.each([false, true])('never shrinks or wraps the verse number, and keeps 12px beside it (phone: %s)', (isMobile) => {
    const number = show({ isMobile }).querySelector('.vd-id')!;
    expect(getComputedStyle(number).whiteSpace).toBe('nowrap');
    expect(getComputedStyle(number.parentElement!).flexShrink).toBe('0');
    if (!isMobile) expect(px(number.parentElement!.parentElement!, 'gap')).toBeGreaterThanOrEqual(12);
  });

  it('names the buttons for screen readers when only their icons show', () => {
    const panel = show();
    for (const text of panel.querySelectorAll<HTMLElement>('.vd-btn-text')) text.style.display = 'none';
    expect(screen.getByRole('button', { name: 'Add to network' }).title).toBe('Add to network');
    expect(screen.getByRole('button', { name: 'Connect 18.66 to another verse' }).title).toBe('Connect to…');
    cleanup();
    show({ networkVerses: new Set(['18.66']) });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'In network' }).disabled).toBe(true);
  });

  it('gives the close button its own place in the row on a phone', () => {
    const panel = show({ isMobile: true });
    const close = screen.getByRole('button', { name: 'Close panel' });
    expect(close.parentElement).toBe(panel.querySelector('.mobile-sheet-title-row'));
    expect(close.previousElementSibling!.className).toBe('vd-actions');
  });

  it('starts the draft summary label where the titles start', () => {
    const badge = show({ verseId: '7.19' }).querySelector('.vd-about-badge')!;
    expect(badge.textContent).toBe('draft summary');
    expect(px(badge, 'margin-left') + px(badge, 'padding-left')).toBe(0);
  });
});
