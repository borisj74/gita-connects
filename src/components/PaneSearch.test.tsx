import { createRef, useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PaneSearch from './PaneSearch.js';
import type { SearchFieldRef } from './SearchField.js';

function setup() {
  const onVerseSelect = vi.fn();
  const onAddVerse = vi.fn();
  const ref = createRef<SearchFieldRef>();
  function Host() {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    return (
      <PaneSearch
        ref={ref}
        query={query}
        onQueryChange={setQuery}
        onVerseSelect={onVerseSelect}
        onAddVerse={onAddVerse}
        networkVerses={new Set(['2.47'])}
      >
        <button type="button" onClick={() => setOpen(true)}>{open ? 'Chapter open' : 'Chapter closed'}</button>
      </PaneSearch>
    );
  }
  render(<Host />);
  return { user: userEvent.setup(), ref, onVerseSelect, onAddVerse, field: screen.getByRole<HTMLInputElement>('combobox') };
}

const results = () => screen.queryByRole('listbox', { name: 'Search results' });
const covered = () => document.querySelector('.pane-chapters')!.classList.contains('is-covered');

describe('search in the side pane', () => {
  it('shows the results in place of the chapters, with how many there are', async () => {
    const { user, field } = setup();
    expect(field).toHaveAttribute('placeholder', 'Search verses');
    expect(results()).toBeNull();
    await user.type(field, '2.47');
    expect(results()).toBeInTheDocument();
    expect(covered()).toBe(true);
    expect(screen.getByRole('status')).toHaveTextContent('1 verse');
    expect(screen.getByText('On canvas')).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, 'duty');
    expect(screen.getByRole('status')).toHaveTextContent(/^First 50 of \d+ verses$/);
    expect(screen.getAllByRole('option')).toHaveLength(50);
  });

  it('brings the same chapters back on Escape or when cleared', async () => {
    const { user, field } = setup();
    await user.click(screen.getByText('Chapter closed'));
    const chapter = screen.getByText('Chapter open');
    await user.type(field, 'duty{Escape}');
    expect(results()).toBeNull();
    expect(covered()).toBe(false);
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    // The very same element: never taken down, so it keeps its scroll too.
    expect(screen.getByText('Chapter open')).toBe(chapter);

    await user.type(field, 'duty');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(results()).toBeNull();
    expect(field).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(field).not.toHaveFocus();
  });

  it('clears on Escape from a result, without letting the app act on it too', async () => {
    const { user, field } = setup();
    const app = vi.fn();
    window.addEventListener('keydown', app);
    await user.type(field, 'duty');
    app.mockClear();
    screen.getAllByRole('button', { name: /without adding it/ })[0].focus();
    await user.keyboard('{Escape}');
    window.removeEventListener('keydown', app);
    expect(results()).toBeNull();
    expect(app).not.toHaveBeenCalled();
  });

  it('adds with Enter or a click, and opens to read from the book button', async () => {
    const { user, field, onAddVerse, onVerseSelect } = setup();
    await user.type(field, 'duty{ArrowDown}');
    const options = screen.getAllByRole('option');
    expect(options[1]).toHaveAttribute('aria-selected', 'true');
    expect(field.getAttribute('aria-activedescendant')).toBe(options[1].id);
    await user.keyboard('{Enter}');
    expect(onAddVerse).toHaveBeenLastCalledWith(options[1].id.replace('sf-opt-', ''));
    await user.click(options[0].querySelector('.sf-result-main')!);
    expect(onAddVerse).toHaveBeenCalledTimes(2);
    expect(onVerseSelect).not.toHaveBeenCalled();
    await user.click(screen.getAllByRole('button', { name: /without adding it/ })[2]);
    expect(onVerseSelect).toHaveBeenCalledExactlyOnceWith(options[2].id.replace('sf-opt-', ''));
    expect(results()).toBeInTheDocument();
  });

  it('says so when nothing is found', async () => {
    const { user, field } = setup();
    await user.type(field, 'zzzz');
    expect(screen.getByText('No verses found')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('0 verses');
  });

  it('takes the cursor when asked', async () => {
    const { ref, field } = setup();
    ref.current!.focus();
    await waitFor(() => expect(field).toHaveFocus());
  });
});
