import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App.js';
import { setNetworks } from './networksStore.js';

beforeEach(() => {
  localStorage.setItem('gita-connects-tour', 'done');
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })));
  window.history.replaceState(null, '', '/app');
});

// By its label: getByRole works out the name of every verse's button first, which is slow.
const button = (label: string) => document.querySelector<HTMLElement>(`button[aria-label="${label}"]`)!;
const field = () => document.querySelector<HTMLInputElement>('.canvas-toolbar .sf-input')!;
const pane = () => document.querySelector<HTMLElement>('.sidebar-wrapper')!;
const isOpen = () => !pane().classList.contains('collapsed') && !pane().hasAttribute('inert');

describe('the side pane on a wide screen', () => {
  it('has the logo, the close button and the chapters, and search is at the left of the top row', () => {
    render(<App />);
    expect(isOpen()).toBe(true);
    expect(pane().querySelector('.sidebar-brand .brand-logo')).not.toBeNull();
    expect(pane().querySelector('.sidebar-brand')).toContainElement(button('Close side pane'));
    expect(pane().querySelector('input')).toBeNull();
    expect(document.querySelector('.canvas-toolbar')!.firstElementChild).toContainElement(field());
    expect([...document.querySelectorAll('.canvas-toolbar .tb-label')].map((e) => e.textContent)).toEqual(['Auto Arrange']);
  });

  it('opens the night sky from the ⋯ menu', () => {
    render(<App />);
    fireEvent.click(button('More actions'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Night sky' }));
    expect(window.location.search).toBe('?view=sky');
  });

  it('closes to one named button, and searching does not open it', async () => {
    render(<App />);
    fireEvent.click(button('Close side pane'));
    expect(isOpen()).toBe(false);
    const open = button('Open side pane');
    await waitFor(() => expect(open).toHaveFocus());
    expect(open).toHaveAttribute('title');
    expect(document.querySelectorAll('.pane-tools button')).toHaveLength(1);

    for (const keys of [{ key: 'k', metaKey: true }, { key: '/' }]) {
      fireEvent.keyDown(window, keys);
      await waitFor(() => expect(field()).toHaveFocus());
      expect(isOpen()).toBe(false);
      field().blur();
    }
    fireEvent.click(open);
    expect(isOpen()).toBe(true);
  });

  it('keeps the chapters as they were while searching and while closed', async () => {
    const user = userEvent.setup();
    render(<App />);
    const four = () => [...document.querySelectorAll('.chapter-header')].find((e) => e.textContent?.startsWith('Chapter 4'))!;
    await user.click(four());
    expect(four()).toHaveClass('expanded');
    await user.type(field(), '2.47');
    expect(document.querySelector('#sf-results')).not.toBeNull();
    fireEvent.click(button('Close side pane'));
    fireEvent.click(button('Open side pane'));
    expect(four()).toHaveClass('expanded');
  });

  it('scrolls the heading and the chapters as one', () => {
    render(<App />);
    const scroller = pane().querySelector('.pane-scroll')!;
    expect(scroller).toContainElement(screen.getByText('Chapters & Verses'));
    expect(scroller).toContainElement(document.querySelector<HTMLElement>('.chapters-list'));
    expect(scroller).not.toContainElement(screen.getByText('Privacy'));
  });

  it('marks Link types with a dot while some are hidden, and tells screen readers how many', () => {
    render(<App />);
    const types = () => document.querySelector<HTMLElement>('.filters-button')!;
    const all = types().getAttribute('aria-label')!.match(/^Link types, (\d+) of \1 shown$/)!;
    expect(types()).toHaveTextContent(/^Link types$/);
    expect(types().querySelector('.filters-dot')).toBeNull();
    fireEvent.click(types());
    fireEvent.click(document.querySelector('.filter-checkbox-input')!);
    expect(types().querySelector('.filters-dot')).not.toBeNull();
    expect(types()).toHaveTextContent(/^Link types$/);
    expect(types()).toHaveAttribute('aria-label', `Link types, ${Number(all[1]) - 1} of ${all[1]} shown`);
  });
});

describe('the top row by the width of the canvas', () => {
  const rowOf = (width: number) =>
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('canvas-toolbar') ? width : 0;
    });

  it('has a field where there is room, and an icon where there is not', () => {
    const wide = rowOf(624);
    const { unmount } = render(<App />);
    expect(field()).toBeInTheDocument();
    unmount();
    wide.mockRestore();
    const narrow = rowOf(500);
    render(<App />);
    expect(field()).toBeNull();
    expect(button('Search verses')).toBeInTheDocument();
    narrow.mockRestore();
  });

  it('gives search the icon when a verse lies over the row', () => {
    const row = rowOf(624);
    render(<App />);
    fireEvent.click(document.querySelector('.verse-item')!);
    expect(document.querySelector('.verse-detail')).not.toBeNull();
    expect(field()).toBeNull();
    row.mockRestore();
  });
});

describe('opening a study', () => {
  const study = { question: 'What happens after death?', outline: [], reasons: {}, conclusion: { text: '' } };
  const openStudy = async (windowWidth: number, over = {}) => {
    vi.stubGlobal('innerWidth', windowWidth);
    setNetworks([{ id: 'n', name: 'Mine', timestamp: 1, nodes: [], edges: [], selectedVerseId: null, study, ...over }]);
    render(<App />);
    expect(isOpen()).toBe(true);
    fireEvent.click(button('Networks'));
    fireEvent.click(document.querySelector('.tb-recent-open')!);
  };
  const toggleStudy = () => {
    fireEvent.click(button('More actions'));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Study' }));
  };

  it('closes the side pane where too little canvas would be left, and leaves it open once reopened', async () => {
    await openStudy(984);
    await waitFor(() => expect(document.querySelector('.study-panel')).not.toBeNull());
    expect(isOpen()).toBe(false);
    fireEvent.click(button('Open side pane'));
    expect(isOpen()).toBe(true);
    fireEvent.change(document.querySelector('.study-question')!, { target: { value: 'Why?' } });
    await new Promise((done) => setTimeout(done, 50));
    expect(isOpen()).toBe(true);
    // Hiding the study leaves the pane alone; showing it is opening it again.
    toggleStudy();
    expect(isOpen()).toBe(true);
    toggleStudy();
    expect(isOpen()).toBe(false);
  });

  it('leaves the side pane open where there is room', async () => {
    await openStudy(1440);
    await waitFor(() => expect(document.querySelector('.study-panel')).not.toBeNull());
    expect(isOpen()).toBe(true);
  });

  it('has nothing about studies in the ⋯ menu while the canvas is not one', () => {
    render(<App />);
    fireEvent.click(button('More actions'));
    expect(document.querySelector('.tb-overflow-menu')).toHaveTextContent('Night sky');
    expect(document.querySelector('.tb-overflow-menu')).not.toHaveTextContent(/study/i);
  });

  it('shows and hides the panel from the ⋯ menu while the canvas is a study', async () => {
    await openStudy(1440);
    await waitFor(() => expect(document.querySelector('.study-panel')).not.toBeNull());
    toggleStudy();
    expect(document.querySelector('.study-panel')).toBeNull();
    fireEvent.click(button('More actions'));
    expect(screen.getByRole('menuitemcheckbox', { name: 'Study' })).toHaveAttribute('aria-checked', 'false');
    expect(document.querySelector('.tb-overflow-menu')).not.toHaveTextContent('New study');
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Study' }));
    expect(document.querySelector('.study-panel')).not.toBeNull();
  });

  it('starts one from Networks and from the empty canvas', () => {
    const startsOne = () => expect(screen.getByRole('dialog')).toHaveTextContent('What do you want to find out?');
    const { unmount } = render(<App />);
    fireEvent.click(button('Networks'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'New study…' }));
    startsOne();
    unmount();
    render(<App />);
    fireEvent.click(screen.getByText('New study'));
    startsOne();
  });

  it('leaves the side pane open for a network without a study', async () => {
    await openStudy(984, { study: undefined });
    await new Promise((done) => setTimeout(done, 100));
    expect(isOpen()).toBe(true);
  });
});

describe('on a phone', () => {
  it('search stays in the toolbar and the chapters in their drawer', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width'), media: query, addEventListener() {}, removeEventListener() {},
    }));
    render(<App />);
    expect(document.querySelector('.canvas-toolbar .sf-toggle')).not.toBeNull();
    expect(document.querySelector('.pane-tools')).toBeNull();
    expect(button('Collapse sidebar')).toBeInTheDocument();
    fireEvent.click(button('Actions menu'));
    fireEvent.click(screen.getByText('New study…'));
    expect(screen.getByRole('dialog')).toHaveTextContent('What do you want to find out?');
  });
});
