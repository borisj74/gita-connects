import { createRef } from 'react';
import { describe, it, expect } from 'vitest';
import { act, render } from '@testing-library/react';
import { ReactFlowProvider } from 'reactflow';
import VerseNetwork, { type VerseNetworkRef } from './VerseNetwork.js';
import { PREDEFINED_CONNECTION_TYPES as TYPES } from '../connectionTypes.js';
import { connections } from '../data/index.js';
import { addHeading, newStudy, placeVerse, setReason } from '../study.js';

const { from, to } = connections[0];

async function setup() {
  const ref = createRef<VerseNetworkRef>();
  render(
    <ReactFlowProvider>
      <VerseNetwork
        ref={ref}
        onVerseSelect={() => {}}
        selectedVerseId={null}
        activeFilters={new Set(TYPES.map((t) => t.id))}
        onToggleFilter={() => {}}
        onNetworkVersesChange={() => {}}
        connectionTypes={TYPES}
        onAddCustomType={() => {}}
      />
    </ReactFlowProvider>,
  );
  let study = addHeading(addHeading(newStudy('Q'), 'a', 'A'), 'b', 'B');
  study = setReason(placeVerse(study, from, 'a'), from, 'mine');
  const node = { id: from, type: 'verseNode', position: { x: 10, y: 20 }, data: {} };
  act(() => ref.current!.loadNetwork([node], [], study));
  // A network lands on the canvas a moment after it is asked for.
  await act(() => new Promise((r) => setTimeout(r, 100)));
  expect(ref.current!.getNetworkState().study).toBe(study);
  const state = () => ref.current!.getNetworkState();
  return { net: ref, state, lists: () => state().study!.outline.map((h) => h.verses.join(' ')) };
}

describe('dropping a verse in the study', () => {
  it('gives a new verse a card, its connections and a place, and one undo takes it all back', async () => {
    const { net, state, lists } = await setup();
    act(() => net.current!.dropVerse(to, { heading: 'a', before: from }));
    expect(lists()).toEqual([`${to} ${from}`, '']);
    expect(state().nodes.map((n) => n.id)).toEqual([from, to]);
    expect(state().edges.length).toBeGreaterThan(0);
    act(() => net.current!.undo());
    expect(lists()).toEqual([from, '']);
    expect(state().nodes.map((n) => n.id)).toEqual([from]);
    expect(state().edges).toEqual([]);
  });

  it('moves a verse that has a place, with its reason, and leaves its card alone', async () => {
    const { net, state, lists } = await setup();
    act(() => net.current!.dropVerse(from, { heading: 'b', before: null }));
    expect(lists()).toEqual(['', from]);
    expect(state().study!.reasons[from].text).toBe('mine');
    expect(state().nodes).toMatchObject([{ id: from, position: { x: 10, y: 20 } }]);
  });

  it('adds nothing to undo when the verse lands where it was', async () => {
    const { net, lists } = await setup();
    act(() => net.current!.dropVerse(from, { heading: 'b', before: null }));
    act(() => net.current!.dropVerse(from, { heading: 'b', before: null }));
    act(() => net.current!.undo());
    expect(lists()).toEqual([from, '']);
  });
});
