import { createRef } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SearchField, { type SearchFieldRef } from './SearchField.js';

function setup() {
  const onVerseSelect = vi.fn();
  const onAddVerse = vi.fn();
  render(
    <SearchField
      isMobile
      asIcon
      onVerseSelect={onVerseSelect}
      onAddVerse={onAddVerse}
      networkVerses={new Set()}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Search verses' }));
  const input = screen.getByRole('combobox');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'duty' } });
  return { input, onVerseSelect, onAddVerse };
}

const dropdown = () => document.querySelector('#sf-results');

describe('SearchField dismissal, on a phone', () => {
  it('opens a dropdown once there is something to match on', () => {
    setup();
    expect(dropdown()).not.toBeNull();
  });

  it('closes on Escape but keeps the query, so it can be resumed', () => {
    const { input } = setup();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dropdown()).toBeNull();
    expect((input as HTMLInputElement).value).toBe('duty');
  });

  it('clears the query when Escape is pressed again with the panel down', () => {
    const { input } = setup();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect((input as HTMLInputElement).value).toBe('');
  });

  it('closes on a click anywhere outside the field', () => {
    setup();
    fireEvent.mouseDown(document.body);
    expect(dropdown()).toBeNull();
  });

  // React Flow's drag handling calls stopImmediatePropagation on mousedown, so
  // a listener on the way up never hears a click that landed on the canvas —
  // the largest target in the app. Listening on the way down is what fixes it,
  // and this is the test that fails if someone moves it back.
  it('closes even when something swallows the event on the way up', () => {
    setup();
    const canvas = document.createElement('div');
    canvas.addEventListener('mousedown', (e) => e.stopImmediatePropagation());
    document.body.appendChild(canvas);

    fireEvent.mouseDown(canvas);

    expect(dropdown()).toBeNull();
    canvas.remove();
  });

  it('leaves a click inside the field alone', () => {
    const { input } = setup();
    fireEvent.mouseDown(input);
    expect(dropdown()).not.toBeNull();
  });
});

describe('SearchField choosing a result, on a phone', () => {
  it('puts the highlighted verse on the canvas on Enter, without opening it', () => {
    const { input, onVerseSelect, onAddVerse } = setup();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onAddVerse).toHaveBeenCalledOnce();
    expect(onVerseSelect).not.toHaveBeenCalled();
    expect(dropdown()).toBeNull();
  });

  it('puts a clicked result on the canvas', () => {
    const { onVerseSelect, onAddVerse } = setup();
    const first = document.querySelector<HTMLButtonElement>('.sf-result-main')!;
    fireEvent.click(first);
    expect(onAddVerse).toHaveBeenCalledOnce();
    expect(onVerseSelect).not.toHaveBeenCalled();
  });

  it('opens a verse to read, without adding it, from the book button', () => {
    const { onVerseSelect, onAddVerse } = setup();
    fireEvent.click(screen.getAllByRole('button', { name: /without adding it/ })[0]);
    expect(onVerseSelect).toHaveBeenCalledOnce();
    expect(onAddVerse).not.toHaveBeenCalled();
  });
});

describe('SearchField on a wide screen', () => {
  function wide(asIcon = false) {
    const onVerseSelect = vi.fn();
    const onAddVerse = vi.fn();
    const ref = createRef<SearchFieldRef>();
    const ui = (icon: boolean) => (
      <>
        <SearchField
          ref={ref}
          isMobile={false}
          asIcon={icon}
          onVerseSelect={onVerseSelect}
          onAddVerse={onAddVerse}
          networkVerses={new Set(['2.47'])}
        />
        <button type="button">Link types</button>
      </>
    );
    const { rerender } = render(ui(asIcon));
    return { user: userEvent.setup(), ref, onVerseSelect, onAddVerse, setIcon: (icon: boolean) => rerender(ui(icon)) };
  }
  const field = () => screen.queryByRole<HTMLInputElement>('combobox');
  const icon = () => screen.queryByRole('button', { name: 'Search verses' });

  it('is a field from the start, and says how many verses it found', async () => {
    const { user } = wide();
    expect(icon()).toBeNull();
    await user.type(field()!, '2.47');
    expect(screen.getByRole('status')).toHaveTextContent('1 verse');
    expect(screen.getByText('On canvas')).toBeInTheDocument();
    await user.clear(field()!);
    await user.type(field()!, 'duty');
    expect(screen.getByRole('status')).toHaveTextContent(/^First 50 of \d+ verses$/);
    expect(screen.getAllByRole('option')).toHaveLength(50);
    await user.clear(field()!);
    await user.type(field()!, 'zzzz');
    expect(screen.getByText('No verses found')).toBeInTheDocument();
  });

  it('adds with Enter or a click and opens from the book button, with the results still there', async () => {
    const { user, onAddVerse, onVerseSelect } = wide();
    await user.type(field()!, 'duty{ArrowDown}');
    const options = screen.getAllByRole('option');
    const id = (i: number) => options[i].id.replace('sf-opt-', '');
    expect(field()!.getAttribute('aria-activedescendant')).toBe(options[1].id);
    await user.keyboard('{Enter}');
    expect(onAddVerse).toHaveBeenLastCalledWith(id(1));
    await user.click(options[0].querySelector('.sf-result-main')!);
    expect(onAddVerse).toHaveBeenLastCalledWith(id(0));
    expect(onVerseSelect).not.toHaveBeenCalled();
    await user.click(screen.getAllByRole('button', { name: /without adding it/ })[2]);
    expect(onVerseSelect).toHaveBeenCalledExactlyOnceWith(id(2));
    expect(dropdown()).not.toBeNull();
  });

  it('closes the results on Escape, from a result too, clears on the next and then lets go', async () => {
    const { user } = wide();
    const app = vi.fn();
    window.addEventListener('keydown', app);
    await user.type(field()!, 'duty');
    app.mockClear();
    screen.getAllByRole('button', { name: /without adding it/ })[0].focus();
    await user.keyboard('{Escape}');
    expect(dropdown()).toBeNull();
    expect(field()).toHaveValue('duty');
    expect(field()).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(field()).toHaveValue('');
    expect(field()).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(field()).not.toHaveFocus();
    // The app closes its own panels on Escape; none of these were for it.
    expect(app).not.toHaveBeenCalled();
    window.removeEventListener('keydown', app);
  });

  it('brings closed results back when asked for with the cursor already there', async () => {
    const { user, ref } = wide();
    await user.type(field()!, 'duty{Escape}');
    ref.current!.focus();
    await waitFor(() => expect(dropdown()).not.toBeNull());
  });

  it('opens from the icon over the row, and goes back to it', async () => {
    const { user } = wide(true);
    expect(field()).toBeNull();
    await user.click(icon()!);
    await waitFor(() => expect(field()).toHaveFocus());
    expect(document.querySelector('.sf-root')).toHaveClass('is-expanded');
    await user.keyboard('{Escape}{Escape}');
    await waitFor(() => expect(icon()).toHaveFocus());

    // Also with something typed: it would lie over the buttons of the row.
    await user.click(icon()!);
    await user.type(field()!, 'duty');
    fireEvent.mouseDown(document.body);
    expect(field()).toBeNull();
    await user.click(icon()!);
    expect(field()).toHaveValue('duty');
  });

  it('closes when the focus moves on to the rest of the row', async () => {
    const { user } = wide(true);
    await user.click(icon()!);
    await waitFor(() => expect(field()).toHaveFocus());
    await user.type(field()!, 'duty');
    act(() => screen.getByRole('button', { name: 'Link types' }).focus());
    expect(dropdown()).toBeNull();
    expect(icon()).toBeInTheDocument();
  });

  it('keeps the cursor and the text when the room for it goes while typing', async () => {
    const { user, setIcon } = wide();
    await user.type(field()!, 'duty');
    setIcon(true);
    expect(field()).toHaveValue('duty');
    expect(field()).toHaveFocus();
  });
});
