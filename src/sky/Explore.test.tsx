import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLUSTERS } from '../clusters.js';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { verses } from '../data/index.js';
import type { SkyEngine } from './engine.js';
import { SKY_LESSON_KEY } from './keys.js';
import SkyView from './SkyView.js';

const nothing = () => {};
const engineOf = () => {
  // The engine is the first thing SkyView keeps.
  const canvas = document.querySelector('canvas')!;
  const key = Object.keys(canvas).find((k) => k.startsWith('__reactFiber'))!;
  let f = (canvas as unknown as Record<string, { return: never; memoizedState: { memoizedState: SkyEngine } }>)[key];
  while (!f.memoizedState?.memoizedState?.cam) f = f.return;
  return f.memoizedState.memoizedState;
};

describe('the Explore button', () => {
  let engine: SkyEngine;
  const button = () => screen.getByRole('button', { name: /^Explore/ });
  const panel = () => screen.queryByRole('region', { name: 'Explore' });
  const row = (name: string) => within(panel()!).getByRole('button', { name: new RegExp(`^${name}`) });
  const meaning = () => panel()!.querySelector('.sky-explore-about')!.textContent;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(SKY_LESSON_KEY, '1');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal('ResizeObserver', class { observe = nothing; disconnect = nothing; unobserve = nothing; });
    render(<SkyView connectionTypes={PREDEFINED_CONNECTION_TYPES} signedIn={false} onLeave={nothing} onOpenOnCanvas={nothing} />);
    engine = engineOf();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('starts closed, and opens and closes with a click', async () => {
    const user = userEvent.setup();
    expect(panel()).toBeNull();
    expect(button().getAttribute('aria-expanded')).toBe('false');
    await user.click(button());
    expect(button().getAttribute('aria-expanded')).toBe('true');
    const rows = [...panel()!.querySelectorAll('.sky-explore-list button')].map((b) => b.textContent);
    expect(rows).toHaveLength(PREDEFINED_CONNECTION_TYPES.length + 1);
    expect(rows[0]).toMatch(/^Sequential\d+$/);
    expect(rows.at(-1)).toBe('Yours0');
    await user.click(button());
    expect(panel()).toBeNull();
  });

  it('lights a kind while the pointer is on its row, and says what it means', async () => {
    const user = userEvent.setup();
    await user.click(button());
    const before = meaning();
    await user.hover(row('Goal'));
    expect(engine.kind).toBe('goal');
    expect(meaning()).toMatch(/same final aim/);
    await user.unhover(row('Goal'));
    expect(engine.lensShown).toBeNull();
    expect(meaning()).toBe(before);
  });

  it('keeps the kind that is clicked, and clears it with the x or its row', async () => {
    const user = userEvent.setup();
    await user.click(button());
    await user.click(row('Goal'));
    expect([panel(), engine.ui.lens?.id, engine.kind]).toEqual([null, 'goal', 'goal']);
    expect(button().textContent).toBe('Goal');
    expect(button().querySelector('i')).not.toBeNull();
    // Another row is seen alone while the pointer is on it.
    await user.click(button());
    expect(row('Goal').getAttribute('aria-pressed')).toBe('true');
    await user.hover(row('Contrast'));
    expect(engine.kind).toBe('contrast');
    await user.click(row('Goal'));
    expect([panel(), engine.lensShown]).toEqual([null, null]);

    await user.click(button());
    await user.click(row('Goal'));
    await user.click(screen.getByRole('button', { name: 'Clear Goal and show all lines' }));
    expect(engine.lensShown).toBeNull();
    expect(button().textContent).toBe('Explore');
    expect(document.activeElement).toBe(document.querySelector('canvas'));
  });

  it('works from the keyboard, and gives the focus back', async () => {
    const user = userEvent.setup();
    act(() => button().focus());
    await user.keyboard('{Enter}');
    expect(document.activeElement).toBe(row('Sequential'));
    expect(engine.kind).toBe('sequential');
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(row('Thematic'));
    expect([engine.kind, meaning()]).toEqual(['thematic', expect.stringMatching(/share a concept/)]);
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(document.activeElement).toBe(row('Yours'));

    await user.keyboard('{Escape}');
    expect([panel(), engine.lensShown]).toEqual([null, null]);
    expect(document.activeElement).toBe(button());

    await user.keyboard('{Enter}{ArrowDown}{Enter}');
    expect([panel(), engine.ui.lens?.id]).toEqual([null, 'thematic']);
    expect(document.activeElement).toBe(button());
  });

  it('goes back to the row the keyboard is on when the pointer leaves', async () => {
    const user = userEvent.setup();
    act(() => button().focus());
    await user.keyboard('{Enter}');
    await user.hover(row('Goal'));
    expect(engine.kind).toBe('goal');
    await user.unhover(row('Goal'));
    expect([engine.kind, meaning()]).toEqual(['sequential', expect.stringMatching(/next verse/)]);
    // The keyboard moves on while the pointer rests on a row.
    await user.hover(row('Goal'));
    await user.keyboard('{ArrowDown}');
    expect(engine.kind).toBe('thematic');
  });

  it('closes on Escape from the sky too', async () => {
    const user = userEvent.setup();
    await user.click(button());
    act(() => document.querySelector('canvas')!.focus());
    await user.keyboard('{Escape}');
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it('closes on a press on the sky', async () => {
    const user = userEvent.setup();
    await user.click(button());
    fireEvent.pointerDown(document.querySelector('canvas')!, { pointerId: 1, pointerType: 'mouse', clientX: 500, clientY: 300 });
    expect(panel()).toBeNull();
    expect(engine.ui.panel).toBeNull();
  });

  it('leaves an open verse open when the lit kind is cleared', async () => {
    const user = userEvent.setup();
    act(() => {
      engine.setLens({ of: 'kind', id: 'goal' });
      engine.openVerse(3);
    });
    await user.click(screen.getByRole('button', { name: /^Clear Goal/ }));
    expect(engine.selected).toBe(3);
  });

  describe('with themes', () => {
    const tab = (name: string) => within(panel()!).getByRole('tab', { name });
    const said = () => document.querySelector('.sky-say')!.textContent;
    const openThemes = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(button());
      await user.click(tab('Themes'));
    };

    it('lists the eleven themes in order, each with its number of verses', async () => {
      await openThemes(userEvent.setup());
      const rows = [...panel()!.querySelectorAll('.sky-explore-list button')].map((b) => b.textContent);
      expect(rows).toEqual(CLUSTERS.map((c) => `${c.label}${verses.filter((v) => v.cluster === c.id).length}`));
      expect(panel()!.textContent).toContain('Most themes are proposed by machine and not reviewed yet.');
    });

    it('shows a theme while the pointer is on its row, and says what it is about', async () => {
      const user = userEvent.setup();
      await openThemes(user);
      const before = meaning();
      await user.hover(row('Modes of nature'));
      expect(engine.theme?.id).toBe('modes-of-nature');
      expect(meaning()).toBe('Goodness, passion and ignorance: three forces in nature that shape and bind us all.');
      await user.unhover(row('Modes of nature'));
      expect([engine.theme, meaning()]).toEqual([null, before]);
    });

    it('keeps the theme that is clicked, announces it, and clears it with the x or its row', async () => {
      const user = userEvent.setup();
      await openThemes(user);
      await user.click(row('Duty and action'));
      expect([panel(), engine.theme?.id]).toEqual([null, 'duty-and-action']);
      expect(button().textContent).toBe('Duty and action');
      expect(said()).toBe('Duty and action, 134 verses in 12 chapters');

      await user.click(screen.getByRole('button', { name: 'Clear Duty and action and show all verses' }));
      expect([engine.ui.lens, engine.theme]).toEqual([null, null]);
      expect(button().textContent).toBe('Explore');
      expect(document.activeElement).toBe(document.querySelector('canvas'));

      await user.click(button());
      await user.click(row('Cosmic vision'));
      expect(said()).toBe('Cosmic vision, 24 verses in 1 chapter');
      await user.click(button());
      await user.click(row('Cosmic vision'));
      expect(engine.ui.lens).toBeNull();
    });

    it('never has a theme and a kind on together', async () => {
      const user = userEvent.setup();
      await user.click(button());
      await user.click(row('Goal'));
      expect([engine.kind, engine.theme]).toEqual(['goal', null]);
      await openThemes(user);
      await user.click(row('Soul and self'));
      expect([engine.kind, engine.theme?.id]).toEqual([null, 'soul-and-self']);
      expect(screen.getAllByRole('button', { name: /^Clear/ })).toHaveLength(1);
      await user.click(button());
      expect(panel()!.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
      await user.click(tab('Connections'));
      expect(panel()!.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
      await user.hover(row('Contrast'));
      expect([engine.kind, engine.theme]).toEqual(['contrast', null]);
      await user.click(row('Contrast'));
      expect([engine.kind, engine.theme]).toEqual(['contrast', null]);
    });

    it('turns its tabs from the keyboard, and says which is chosen', async () => {
      const user = userEvent.setup();
      act(() => button().focus());
      await user.keyboard('{Enter}');
      const chosen = () => within(panel()!).getAllByRole('tab').map((t) => [t.textContent, t.getAttribute('aria-selected'), t.tabIndex]);
      expect(chosen()).toEqual([['Connections', 'true', 0], ['Themes', 'false', -1], ['Words', 'false', -1]]);
      await user.tab({ shift: true });
      expect(document.activeElement).toBe(tab('Connections'));
      expect(engine.lensShown).toBeNull();

      await user.keyboard('{ArrowRight}');
      expect(document.activeElement).toBe(tab('Themes'));
      expect(chosen()).toEqual([['Connections', 'false', -1], ['Themes', 'true', 0], ['Words', 'false', -1]]);
      expect(within(panel()!).getByRole('tabpanel', { name: 'Themes' })).toBeTruthy();
      await user.keyboard('{ArrowRight}{ArrowRight}');
      expect(document.activeElement).toBe(tab('Connections'));
      await user.keyboard('{End}');
      expect(document.activeElement).toBe(tab('Words'));
      await user.keyboard('{Home}{ArrowLeft}{ArrowLeft}');
      expect(document.activeElement).toBe(tab('Themes'));

      await user.tab();
      expect(document.activeElement).toBe(row("Arjuna's dilemma"));
      await user.keyboard('{ArrowDown}');
      expect(engine.theme?.id).toBe('soul-and-self');
      await user.keyboard('{Enter}');
      expect([panel(), engine.theme?.id]).toEqual([null, 'soul-and-self']);
      expect(document.activeElement).toBe(button());
    });

    it('opens on the tab used last, also in a new sky', async () => {
      const user = userEvent.setup();
      await openThemes(user);
      await user.click(button());
      await user.click(button());
      expect(tab('Themes').getAttribute('aria-selected')).toBe('true');
      cleanup();
      render(<SkyView connectionTypes={PREDEFINED_CONNECTION_TYPES} signedIn={false} onLeave={nothing} onOpenOnCanvas={nothing} />);
      await user.click(button());
      expect(tab('Themes').getAttribute('aria-selected')).toBe('true');
    });

    it.each([
      ['4.20', 'Duty and action', 'duty-and-action'],
      // This verse has a theme name of its own, so its theme stands under it.
      ['2.62', 'Meditation and mind', 'meditation-and-mind'],
    ])("turns on a verse's theme from its panel: %s", async (id, label, cluster) => {
      const user = userEvent.setup();
      const star = engine.model.at.get(id)!;
      act(() => engine.openVerse(star));
      await user.click(screen.getByRole('button', { name: label }));
      expect([engine.theme?.id, engine.ui.panel, engine.centre]).toEqual([cluster, null, star]);
      expect(document.activeElement).toBe(document.querySelector('canvas'));
    });
  });

  describe('with words', () => {
    const tab = (name: string) => within(panel()!).getByRole('tab', { name });
    const said = () => document.querySelector('.sky-say')!.textContent;
    const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Type a Sanskrit word' });
    const rows = () => [...panel()!.querySelectorAll('.sky-explore-list button')].map((b) => b.getAttribute('aria-label'));
    const search = () => screen.getByRole<HTMLInputElement>('combobox');
    const options = () => screen.queryAllByRole('option').map((o) => o.textContent);
    const openWords = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(button());
      await user.click(tab('Words'));
    };

    it('lists the key words, each with its meaning and number of verses', async () => {
      await openWords(userEvent.setup());
      expect(rows()).toHaveLength(43);
      expect(row('buddhi').textContent).toBe('buddhithe understanding that decides48');
      expect(rows()).toContain('mokṣa, 12 verses');
    });

    it('lights a word while its row is pointed at, says how it runs, and keeps it with a click', async () => {
      const user = userEvent.setup();
      await openWords(user);
      await user.hover(row('buddhi'));
      expect(engine.word?.id).toBe('buddhi');
      expect(meaning()).toBe('buddhi, 48 verses in 14 chapters, most in chapter 2');
      await user.click(row('buddhi'));
      expect([panel(), button().textContent, said()]).toEqual([null, 'buddhi', 'buddhi, 48 verses in 14 chapters, most in chapter 2']);
      await user.click(screen.getByRole('button', { name: 'Clear buddhi and show all verses' }));
      expect(engine.ui.lens).toBeNull();
    });

    it('changes only the list while typing, and takes any spelling', async () => {
      const user = userEvent.setup();
      await openWords(user);
      await user.type(field(), 'sh');
      expect(rows()).toHaveLength(43);
      await user.type(field(), 'raddha');
      expect(rows()[0]).toBe('śraddhā, 15 verses');
      expect(engine.lensShown).toBeNull();
      await user.keyboard('{Enter}');
      expect([panel(), engine.word?.id]).toEqual([null, 'śraddhā']);
    });

    it('offers the words that start with other text, and opens on them again', async () => {
      const user = userEvent.setup();
      await openWords(user);
      await user.type(field(), 'arjuna');
      expect(rows()).toEqual([expect.stringMatching(/^Words that start with arjuna, \d+ verses$/)]);
      await user.click(row('Words that start'));
      expect(said()).toMatch(/^Words that start with arjuna, \d+ verses/);
      await user.click(button());
      expect(field().value).toBe('arjuna');
      expect(row('Words that start').getAttribute('aria-pressed')).toBe('true');
    });

    it('says so when no word matches, and leaves the sky as it is', async () => {
      const user = userEvent.setup();
      await openWords(user);
      await user.type(field(), 'xyz');
      expect([rows(), meaning(), engine.lensShown]).toEqual([[], 'No word in the text starts with xyz.', null]);
      expect(within(panel()!).getByRole('status').textContent).toBe('No word in the text starts with xyz.');
      await user.keyboard('{Enter}');
      expect(panel()).not.toBeNull();
      await user.keyboard('{Escape}');
      expect(field().value).toBe('');
      await user.keyboard('{Escape}');
      expect(panel()).toBeNull();
      expect(document.activeElement).toBe(button());
    });

    it('works from the keyboard, starting in the field', async () => {
      const user = userEvent.setup();
      await openWords(user);
      await user.click(button());
      act(() => button().focus());
      await user.keyboard('{Enter}');
      expect(document.activeElement).toBe(field());
      await user.keyboard('{ArrowDown}');
      expect(engine.word?.id).toBe('abhyāsa');
      await user.keyboard('{ArrowDown}{Enter}');
      expect([panel(), engine.word?.id]).toEqual([null, 'adharma']);
    });

    it('is offered first by the search, with the verses below as before', async () => {
      const user = userEvent.setup();
      await user.type(search(), 'karma');
      const shown = options();
      expect(shown[0]).toBe('Follow karma114 verses');
      expect(shown).toHaveLength(13);
      expect(shown.slice(1).every((o) => /^\d+\.\d+/.test(o!))).toBe(true);
      await user.keyboard('{Enter}');
      expect([engine.word?.id, document.activeElement]).toEqual(['karma', document.querySelector('canvas')]);
      await user.type(search(), '2.47');
      expect(options()[0]).toMatch(/^2\.47/);
    });

    it('is not offered by the search while a line is joined', async () => {
      const user = userEvent.setup();
      act(() => engine.startLink(3));
      await user.type(search(), 'karma');
      expect(options()[0]).toMatch(/^\d/);
    });

    it('marks the word in its verse, only while it is on', async () => {
      const user = userEvent.setup();
      const marks = () => [...document.querySelectorAll('.vd-transliteration mark')].map((m) => m.textContent);
      const fold = () => screen.getByRole('button', { name: /^Transliteration/ });
      act(() => {
        engine.setLens({ of: 'word', id: 'buddhi' });
        engine.openVerse(engine.model.at.get('2.39')!);
      });
      expect(marks()).toEqual(['buddhir', 'buddhyā']);
      await user.click(fold());
      expect(marks()).toEqual([]);
      await user.click(fold());
      act(() => engine.setLens(null));
      // The panel is as the reader left it: closed there.
      expect(document.querySelector('.vd-transliteration')).toBeNull();
      expect(localStorage.getItem('gita-connects-detail-sections')).toBeNull();
    });

    it('leads from a verse to the one that repeats its words', async () => {
      const user = userEvent.setup();
      act(() => engine.openVerse(engine.model.at.get('2.58')!));
      await user.click(screen.getByRole('button', { name: 'Same words as 2.68' }));
      expect(engine.selected).toBe(engine.model.at.get('2.68'));
      expect(screen.getByRole('button', { name: 'Same words as 2.58' })).toBeTruthy();
      act(() => engine.openVerse(3));
      expect(screen.queryByRole('button', { name: /^Same words/ })).toBeNull();
    });
  });
});
