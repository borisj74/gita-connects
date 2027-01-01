import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Node, Edge } from 'reactflow';
import SaveLoadControls from './SaveLoadControls.js';
import { _reloadNetworksForTests } from '../networksStore.js';

const STORAGE_KEY = 'gita-connects-saved-networks';

const nodes = [{ id: '2.47', position: { x: 0, y: 0 }, data: {} }] as unknown as Node[];
const edges = [{ id: 'e1', source: '2.47', target: '3.30' }] as unknown as Edge[];

function setup(state: { nodes: Node[]; edges: Edge[] } = { nodes, edges }) {
  const onLoadNetwork = vi.fn();
  const user = userEvent.setup();
  render(
    <SaveLoadControls
      getNetworkState={() => state}
      selectedVerseId="2.47"
      onLoadNetwork={onLoadNetwork}
    />,
  );
  return { onLoadNetwork, user };
}

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');


describe('SaveLoadControls — saving', () => {
  it('writes the network to localStorage under the given name', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'Save as new…' }));
    await user.type(screen.getByPlaceholderText('e.g., Karma Yoga Study'), 'Karma study');
    await user.click(screen.getByRole('button', { name: 'Save network' }));

    const saved = stored();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      name: 'Karma study',
      selectedVerseId: '2.47',
    });
    expect(saved[0].nodes).toHaveLength(1);
    expect(saved[0].edges).toHaveLength(1);
  });

  it('trims whitespace from the name', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'Save as new…' }));
    await user.type(screen.getByPlaceholderText('e.g., Karma Yoga Study'), '   Padded   ');
    await user.click(screen.getByRole('button', { name: 'Save network' }));
    expect(stored()[0].name).toBe('Padded');
  });

  it('confirms the save to the user', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'Save as new…' }));
    await user.type(screen.getByPlaceholderText('e.g., Karma Yoga Study'), 'Mine');
    await user.click(screen.getByRole('button', { name: 'Save network' }));
    expect(screen.getByText('Network "Mine" saved!')).toBeInTheDocument();
  });

  it('disables the save button until a name is typed', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'Save as new…' }));
    expect(screen.getByRole('button', { name: 'Save network' })).toBeDisabled();

    await user.type(screen.getByPlaceholderText('e.g., Karma Yoga Study'), 'X');
    expect(screen.getByRole('button', { name: 'Save network' })).toBeEnabled();
  });

  it('refuses to save an empty network', async () => {
    const { user } = setup({ nodes: [], edges: [] });
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'Save as new…' }));
    expect(screen.getByText('No verses in network')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('e.g., Karma Yoga Study')).not.toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('saves on Enter', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'Save as new…' }));
    await user.type(screen.getByPlaceholderText('e.g., Karma Yoga Study'), 'Enter save{Enter}');
    expect(stored()[0].name).toBe('Enter save');
  });

  it('surfaces a helpful error when storage is full', async () => {
    const { user } = setup();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'Save as new…' }));
    await user.type(screen.getByPlaceholderText('e.g., Karma Yoga Study'), 'Too big');
    await user.click(screen.getByRole('button', { name: 'Save network' }));

    expect(
      screen.getByText(/browser storage is full/i),
    ).toBeInTheDocument();
  });

  it('shows the node and edge counts being saved', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'Save as new…' }));
    expect(screen.getByText('1 verse · 1 link on the canvas')).toBeInTheDocument();
  });
});

describe('SaveLoadControls — loading', () => {
  const seed = (over: Record<string, unknown> = {}) => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          id: '1',
          name: 'Saved one',
          timestamp: 1_700_000_000_000,
          nodes,
          edges,
          selectedVerseId: '2.47',
          ...over,
        },
      ]),
    );
    _reloadNetworksForTests();
  };

  it('shows an empty state when nothing is saved', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'All networks…' }));
    expect(screen.getByText('No saved networks yet')).toBeInTheDocument();
  });

  it('lists saved networks', async () => {
    seed();
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'All networks…' }));
    expect(screen.getByText('Saved one')).toBeInTheDocument();
  });

  it('hands the saved nodes, edges, and selection back on click', async () => {
    seed();
    const { user, onLoadNetwork } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'All networks…' }));
    await user.click(screen.getByText('Saved one'));

    expect(onLoadNetwork).toHaveBeenCalledOnce();
    const [loadedNodes, loadedEdges, loadedSelection] = onLoadNetwork.mock.calls[0];
    expect(loadedNodes).toHaveLength(1);
    expect(loadedEdges).toHaveLength(1);
    expect(loadedSelection).toBe('2.47');
  });

  it('survives a corrupt storage payload', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    _reloadNetworksForTests();
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'All networks…' }));
    expect(screen.getByText('No saved networks yet')).toBeInTheDocument();
  });

  it('survives a non-array storage payload', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ id: 'nope' }));
    _reloadNetworksForTests();
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'All networks…' }));
    expect(screen.getByText('No saved networks yet')).toBeInTheDocument();
  });
});

describe('SaveLoadControls — deleting', () => {
  const seed = () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        { id: '1', name: 'Doomed', timestamp: 1, nodes, edges, selectedVerseId: null },
      ]),
    );
    _reloadNetworksForTests();
  };

  it('asks for confirmation before deleting', async () => {
    seed();
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'All networks…' }));
    await user.click(screen.getByRole('button', { name: 'Delete network' }));

    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/cannot be undone/i)).toBeInTheDocument();
    expect(stored()).toHaveLength(1);
  });

  it('keeps the network when the delete is cancelled', async () => {
    seed();
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'All networks…' }));
    await user.click(screen.getByRole('button', { name: 'Delete network' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));

    expect(stored()).toHaveLength(1);
    expect(screen.getByText('Doomed')).toBeInTheDocument();
  });

  it('removes the network from storage once confirmed', async () => {
    seed();
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'All networks…' }));
    await user.click(screen.getByRole('button', { name: 'Delete network' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(stored()).toEqual([]);
    expect(screen.getByText('No saved networks yet')).toBeInTheDocument();
  });

  it('does not load the network when its delete button is clicked', async () => {
    seed();
    const { user, onLoadNetwork } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'All networks…' }));
    await user.click(screen.getByRole('button', { name: 'Delete network' }));
    expect(onLoadNetwork).not.toHaveBeenCalled();
  });
});

describe('SaveLoadControls — studies', () => {
  const study = {
    question: 'What happens after death?',
    outline: [{ id: 'a', title: 'First', verses: ['2.47'], mark: 'AI draft' }],
    reasons: { '2.47': { text: 'Start here.' } },
    conclusion: { text: 'We go on.', mark: 'AI draft' },
    later: 1,
  };
  const network = { id: 's', name: 'After death', timestamp: 5, nodes, edges, selectedVerseId: null, study };

  it('keeps the study when a file is imported', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'All networks…' }));
    const file = new File([JSON.stringify([network])], 'n.json', { type: 'application/json' });
    await user.upload(document.querySelector<HTMLInputElement>('input[type=file]')!, file);
    await vi.waitFor(() => expect(stored()).toHaveLength(1));
    expect(stored()[0]).toMatchObject({ name: 'After death', study });
    expect(stored()[0].id).not.toBe('s');
  });

  it('keeps it in a duplicate and through a rename', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([network]));
    _reloadNetworksForTests();
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'All networks…' }));
    await user.click(screen.getByRole('button', { name: 'Duplicate After death' }));
    await user.click(screen.getByRole('button', { name: 'Rename After death' }));
    await user.keyboard('Renamed{Enter}');
    expect(stored().map((n: { name: string }) => n.name).sort()).toEqual(['After death (copy)', 'Renamed']);
    for (const n of stored()) expect(n.study).toEqual(study);
  });

  it('opens its dialogs outside the toolbar, which a phone hides', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Networks' }));
    await user.click(screen.getByRole('menuitem', { name: 'Save as new…' }));
    expect(screen.getByRole('dialog').closest('.modal-overlay')!.parentElement).toBe(document.body);
  });
});
