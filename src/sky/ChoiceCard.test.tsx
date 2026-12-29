import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getVerse, verses } from '../data/index.js';
import { ChoiceCard } from './ChoiceCard.js';
import { EMPTY_WORK, type SkyLine, type SkyWork } from './work.js';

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
