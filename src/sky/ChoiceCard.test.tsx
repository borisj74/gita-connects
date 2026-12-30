import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getVerse, verses } from '../data/index.js';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { ChoiceCard } from './ChoiceCard.js';
import { skyTypes, type SkyType } from './palette.js';
import { EMPTY_WORK, type SkyLine, type SkyWork } from './work.js';
import './sky.css';

const CREDIT = 'Content used with permission of its publisher.';
const DRAFT = 'AI-drafted summary, not reviewed yet';
const nothing = () => {};

/** Verse text is kept for the whole session, so each test takes verses no other has asked for. */
const drafts = verses.filter((v) => v.summary && v.summaryDraft).map((v) => v.id);
let next = 0;
const pair = () => [drafts[next++], drafts[next++]];

/** Answer for the verses in `loads`; every other request fails. */
function serve(loads: string[]) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const q = new URL(url, 'http://localhost').searchParams;
    const id = `${q.get('chapter')}.${q.get('verse')}`;
    return loads.includes(id)
      ? Response.json({ translation: `Placeholder for ${id}.`, attribution: CREDIT })
      : new Response(null, { status: 503 });
  }));
}

const show = (from: string, to: string, work: SkyWork = EMPTY_WORK) =>
  render(
    <ChoiceCard
      from={getVerse(from)!} to={getVerse(to)!} type={null} custom={[]} work={work}
      canDraw={() => true} onType={nothing} onSwap={nothing} onDraw={nothing} onCancel={nothing}
    />,
  );
const summaryOf = (id: string) => getVerse(id)!.summary!.replace(/\*/g, '');

describe('the card for a new line', () => {
  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(nothing));
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows both translations and the credit when both load', async () => {
    const [a, b] = pair();
    serve([a, b]);
    show(a, b);
    expect(await screen.findByText(`Placeholder for ${a}.`)).toBeTruthy();
    expect(await screen.findByText(`Placeholder for ${b}.`)).toBeTruthy();
    expect(screen.getByText(CREDIT).closest('a')).toBeNull();
    expect(screen.queryByText(DRAFT)).toBeNull();
  });

  it('shows a labelled summary for the one that fails, and keeps the credit for the other', async () => {
    const [a, b] = pair();
    serve([a]);
    show(a, b);
    expect(await screen.findByText(`Placeholder for ${a}.`)).toBeTruthy();
    expect(await screen.findByText(summaryOf(b))).toBeTruthy();
    expect(screen.getAllByText(DRAFT)).toHaveLength(1);
    // Above the summary: the box scrolls, and the label must be the part that shows.
    expect(screen.getByText(DRAFT).nextElementSibling?.textContent).toBe(summaryOf(b));
    expect(screen.getByText(CREDIT)).toBeTruthy();
  });

  it('shows two labelled summaries and no credit when both fail', async () => {
    const [a, b] = pair();
    serve([]);
    show(a, b);
    await waitFor(() => expect(screen.getAllByText(DRAFT)).toHaveLength(2));
    expect(screen.getByText(summaryOf(a))).toBeTruthy();
    expect(screen.getByText(summaryOf(b))).toBeTruthy();
    expect(screen.queryByText(CREDIT)).toBeNull();
  });

  it('says so when the line would make two named constellations one', () => {
    serve([]);
    const line = (from: string, to: string, home: string): SkyLine =>
      ({ id: `${from}-${to}`, from, to, type: 'thematic', note: '', strength: 5, home });
    const name = (id: string, text: string) => ({ id, name: text, selectedVerseId: null, nodes: [], otherEdges: [] });
    show('2.47', '3.19', {
      ...EMPTY_WORK,
      lines: [line('2.47', '2.48', 'one'), line('2.48', '2.50', 'one'), line('3.19', '3.20', 'two')],
      names: [name('one', 'Work'), name('two', 'Duty')],
    });
    expect(screen.getByText(/This line joins/).textContent).toBe(
      'This line joins Duty to Work. They become one constellation, named Work.',
    );
  });
});

describe('which way the line runs', () => {
  const own = { id: 'custom-a', label: 'Reminds me of', color: '#3b82f6', isCustom: true };
  const kinds = skyTypes([...PREDEFINED_CONNECTION_TYPES, own]);
  const kindOf = (id: string) => kinds.find((t) => t.id === id)!;

  /** The card with a sky around it that swaps the two verses. */
  function Sky({ type }: { type: SkyType | null }) {
    const [[from, to], setPair] = useState(['2.34', '16.21']);
    return (
      <div className="sky">
        <ChoiceCard
          from={getVerse(from)!} to={getVerse(to)!} type={type} custom={[]} work={EMPTY_WORK}
          canDraw={() => true} onType={nothing} onSwap={() => setPair([to, from])} onDraw={nothing} onCancel={nothing}
        />
      </div>
    );
  }
  const swap = () => screen.queryByRole('button', { name: /^Swap direction/ });
  const heard = () => screen.getByRole('status').textContent;
  const line = () => document.querySelector('.sky-way svg')!;
  const question = () => document.querySelector('.sky-choice-kind p')!.textContent;
  /** The numbers above the boxes, and whose words each box holds. */
  const verses = () => [
    [...document.querySelectorAll('.sky-joined .sky-id')].map((b) => b.textContent),
    [...document.querySelectorAll('.sky-joined-words')].map((w) => w.textContent),
  ];

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(nothing);
    serve(['2.34', '16.21']);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['sequential', true], ['thematic', false], ['progression', true], ['contrast', false], ['goal', false],
    ['dependency', true], ['question-answer', true], ['definition', true], ['illustration', true], ['parallel', false],
    ['custom-a', false],
  ] as const)('%s: an arrow and Swap? %s', (id, arrow) => {
    render(<Sky type={kindOf(id)} />);
    expect(line().classList.contains('lucide-arrow-right')).toBe(arrow);
    expect(line().classList.contains('lucide-minus')).toBe(!arrow);
    expect(swap() !== null).toBe(arrow);
    expect(heard()).toBe(arrow ? 'from 2.34 to 16.21' : '2.34 and 16.21');
    expect(line().getAttribute('aria-hidden')).toBe('true');
  });

  it('goes by the direction of the kind, not by its name', () => {
    render(<Sky type={{ ...kindOf('thematic'), directional: true }} />);
    expect(swap()).toBeTruthy();
  });

  it('is a plain line without Swap until a kind is picked, in a place that stays', () => {
    const { rerender } = render(<Sky type={null} />);
    const place = line().parentElement!;
    expect(line().classList.contains('lucide-minus')).toBe(true);
    expect(swap()).toBeNull();
    // Between the two verses, for the eye and for a screen reader.
    expect(place.previousElementSibling!.getAttribute('aria-label')).toBe('Verse 2.34');
    expect(place.nextElementSibling!.getAttribute('aria-label')).toBe('Verse 16.21');
    rerender(<Sky type={kindOf('dependency')} />);
    expect(line().parentElement).toBe(place);
    // Out of the flow, so it takes no room when it comes.
    expect(getComputedStyle(swap()!).position).toBe('absolute');
  });

  it.each(['click', '{Enter}', ' '])('swaps the verses, their numbers and the question, and keeps the focus: %s', async (how) => {
    render(<Sky type={kindOf('dependency')} />);
    await screen.findByText('Placeholder for 2.34.');
    await screen.findByText('Placeholder for 16.21.');
    const button = swap()!;
    const left = vi.fn();
    button.addEventListener('blur', left);
    const press = async () => {
      if (how === 'click') await userEvent.click(button);
      else await userEvent.keyboard(how);
    };
    button.focus();
    expect(button.getAttribute('aria-label')).toBe('Swap direction, from 16.21 to 2.34');

    await press();
    expect(verses()).toEqual([['16.21', '2.34'], ['Placeholder for 16.21.', 'Placeholder for 2.34.']]);
    expect(question()).toContain('Would 16.21 make sense without 2.34?');
    expect(heard()).toBe('from 16.21 to 2.34');
    expect(button.getAttribute('aria-label')).toBe('Swap direction, from 2.34 to 16.21');
    expect(document.activeElement).toBe(button);
    expect(left).not.toHaveBeenCalled();

    await press();
    expect(verses()[0]).toEqual(['2.34', '16.21']);
    expect(document.activeElement).toBe(button);
  });

  it('hands its focus to the card when the next kind has no direction', () => {
    const { rerender } = render(<Sky type={kindOf('dependency')} />);
    swap()!.focus();
    rerender(<Sky type={kindOf('goal')} />);
    expect(document.activeElement).toBe(document.querySelector('.sky-choice'));
  });

  it('has a press area of 44 by 44', () => {
    const css = [...document.styleSheets].flatMap((s) => [...s.cssRules]) as CSSStyleRule[];
    render(<Sky type={kindOf('dependency')} />);
    const area = css.find((r) => r.selectorText === '.sky-swap::after')?.style;
    expect([area?.width, area?.height]).toEqual(['44px', '44px']);
  });
});

describe('the look of the card', () => {
  const kinds = skyTypes([
    ...PREDEFINED_CONNECTION_TYPES,
    { id: 'custom-a', label: 'Reminds me of', color: '#3b82f6', isCustom: true },
  ]);
  const cardOf = (type: SkyType | null) => (
    <div className="sky">
      <ChoiceCard
        from={getVerse('18.23')!} to={getVerse('18.14')!} type={type} custom={kinds.filter((t) => t.isCustom)}
        work={EMPTY_WORK} canDraw={() => true} onType={nothing} onSwap={nothing} onDraw={nothing} onCancel={nothing}
      />
    </div>
  );
  /** jsdom lays nothing out, so a test says how high an element is and how much it holds. */
  const sized = (sizes: (el: Element) => { holds: number; shows: number } | null) => {
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) { return sizes(this)?.holds ?? 0; });
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) { return sizes(this)?.shows ?? 0; });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return sizes(this)?.holds ?? 0; });
  };
  /** Verse boxes five lines high, around a text of this many lines. */
  const textOf = (lines: () => number) =>
    sized((el) => (el.matches('.sky-joined-words') ? { holds: 0, shows: 105 } : el.matches('.sky-joined-words > div') ? { holds: lines() * 21, shows: 0 } : null));
  const linesOf = (el: Element) => (el.closest('.sky-choice') as HTMLElement).style.getPropertyValue('--lines');

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(nothing);
    serve([]);
    // Like a browser's: it reports once as soon as it is told to watch.
    vi.stubGlobal('ResizeObserver', class {
      report: () => void;
      constructor(report: () => void) { this.report = report; }
      observe() { this.report(); }
      disconnect() {}
    });
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
      const style = real(el, pseudo);
      return el.classList.contains('sky-joined-words') ? new Proxy(style, { get: (t, k) => (k === 'lineHeight' ? '21px' : Reflect.get(t, k)) }) : style;
    });
  });

  it('asks for a kind first, then says what the kind means in the same place', () => {
    const { container, rerender } = render(cardOf(null));
    const place = () => container.querySelector('.sky-choice-kind p')!;
    const first = place();
    expect(first.textContent).toBe('Pick a kind from the ring.');
    expect(first.previousElementSibling!.textContent).toBe('How do these two verses speak to each other?');
    for (const kind of kinds) {
      rerender(cardOf(kind));
      expect(place()).toBe(first);
      expect(place().textContent).toBe(`${kind.meaning} ${kind.ask('18.23', '18.14')}`.trim());
    }
  });

  it('keeps one label on the main button, which waits for a kind', () => {
    const { rerender } = render(cardOf(null));
    const names = () => screen.getAllByRole('button').slice(-2).map((b) => b.textContent);
    const main = screen.getByRole<HTMLButtonElement>('button', { name: 'Draw this line' });
    expect(names()).toEqual(['Cancel', 'Draw this line']);
    expect(main.disabled).toBe(true);
    // Its own quiet colors, not the working button at 40%.
    expect(getComputedStyle(main).opacity).toBe('1');
    for (const kind of [kinds[0], kinds.at(-1)!]) {
      rerender(cardOf(kind));
      expect(names()).toEqual(['Cancel', 'Draw this line']);
      expect(main.disabled).toBe(false);
    }
  });

  it('puts both buttons on the right, no wider than their words', () => {
    const { container } = render(cardOf(null));
    expect(getComputedStyle(container.querySelector('.sky-actions')!).justifyContent).toBe('flex-end');
    for (const b of container.querySelectorAll('.sky-actions button')) {
      expect(['', '0']).toContain(getComputedStyle(b).flexGrow);
    }
  });

  it('shows five lines where they fit, and takes whole lines off where they do not', () => {
    const words = (container: HTMLElement) => container.querySelector('.sky-joined-words')!;
    // The two boxes are side by side here, so a line less in both makes the card one line lower.
    for (const [over, lines] of [[0, '5'], [1, '4'], [21, '4'], [22, '3'], [500, '1']] as const) {
      sized((el) => (el.matches('.sky-choice') ? { holds: 400 + over, shows: 400 } : null));
      const { container, unmount } = render(cardOf(null));
      expect([over, linesOf(words(container))]).toEqual([over, lines]);
      unmount();
    }
  });

  it('fades a longer text until its end, with a stop at every line', () => {
    let lines = 8;
    textOf(() => lines);
    const { container } = render(cardOf(null));
    const box = container.querySelector('.sky-joined-box')!;
    const words = box.querySelector('.sky-joined-words')!;
    const scrollTo = (top: number) => act(() => { words.scrollTop = top; fireEvent.scroll(words); });
    expect(box.classList.contains('has-more')).toBe(true);
    expect(words.querySelectorAll('i')).toHaveLength(8);
    // Chrome won't scroll at all between stops without a size.
    expect(parseFloat(getComputedStyle(words.querySelector('i')!).height)).toBeGreaterThan(0);
    scrollTo(21);
    expect(box.classList.contains('has-more')).toBe(true);
    scrollTo(63);
    expect(box.classList.contains('has-more')).toBe(false);
    // A wider window: fewer lines, and no stops left over from before.
    lines = 6;
    scrollTo(0);
    expect(words.querySelectorAll('i')).toHaveLength(6);
    expect(box.classList.contains('has-more')).toBe(true);
  });

  it('has no fade and no stops where the whole text shows', () => {
    textOf(() => 5);
    const { container } = render(cardOf(null));
    expect(container.querySelector('.has-more')).toBeNull();
    expect(container.querySelector('.sky-joined-words i')).toBeNull();
  });
});
