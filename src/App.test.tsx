import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App.js';
import { fetchVerseText } from './hooks/useVerseText.js';
import { setNetworks } from './networksStore.js';

beforeEach(() => {
  localStorage.setItem('gita-connects-tour', 'done');
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })));
  window.history.replaceState(null, '', '/app');
});

// By its label: getByRole works out the name of every verse's button first, which is slow.
const button = (label: string) => document.querySelector<HTMLElement>(`button[aria-label="${label}"]`)!;
const field = () => document.querySelector<HTMLInputElement>('.sidebar-wrapper .sf-input')!;
const pane = () => document.querySelector<HTMLElement>('.sidebar-wrapper')!;
const isOpen = () => !pane().classList.contains('collapsed') && !pane().hasAttribute('inert');

describe('the side pane on a wide screen', () => {
  it('has the logo, the close button, search and the chapters, and the top bar has no search', () => {
    render(<App />);
    expect(isOpen()).toBe(true);
    expect(pane().querySelector('.sidebar-brand .brand-logo')).not.toBeNull();
    expect(pane().querySelector('.sidebar-brand')).toContainElement(button('Close side pane'));
    expect(field()).toBeInTheDocument();
    expect(document.querySelector('.canvas-toolbar .sf-root')).toBeNull();
    expect([...document.querySelectorAll('.canvas-toolbar .tb-label')].map((e) => e.textContent)).toEqual(['Auto Arrange', 'Sky']);
  });

  it('closes to two named buttons, and each way to search opens it again', async () => {
    render(<App />);
    const close = () => fireEvent.click(button('Close side pane'));
    close();
    expect(isOpen()).toBe(false);
    const open = button('Open side pane');
    await waitFor(() => expect(open).toHaveFocus());
    expect(open).toHaveAttribute('title');
    const search = button('Search verses');
    expect(search).toHaveAttribute('title');

    const ways = [
      () => fireEvent.click(search),
      () => fireEvent.keyDown(window, { key: 'k', metaKey: true }),
      () => fireEvent.keyDown(window, { key: '/' }),
    ];
    for (const way of ways) {
      way();
      expect(isOpen()).toBe(true);
      await waitFor(() => expect(field()).toHaveFocus());
      close();
      await waitFor(() => expect(isOpen()).toBe(false));
    }
  });

  it('keeps the chapters as they were through a search and while closed', async () => {
    const user = userEvent.setup();
    render(<App />);
    const four = () => [...document.querySelectorAll('.chapter-header')].find((e) => e.textContent?.startsWith('Chapter 4'))!;
    await user.click(four());
    expect(four()).toHaveClass('expanded');
    await user.type(field(), '2.47');
    expect(screen.getByText('Search results')).toBeInTheDocument();
    // Also from outside the field.
    field().blur();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('Search results')).toBeNull();
    fireEvent.keyDown(window, { key: 'b' });
    fireEvent.keyDown(window, { key: 'b' });
    expect(isOpen()).toBe(true);
    expect(four()).toHaveClass('expanded');
  });

  it('scrolls the heading and the chapters as one, and search stays', () => {
    render(<App />);
    const scroller = pane().querySelector('.pane-scroll')!;
    expect(scroller).toContainElement(screen.getByText('Chapters & Verses'));
    expect(scroller).toContainElement(document.querySelector<HTMLElement>('.chapters-list'));
    expect(scroller).not.toContainElement(field());
    expect(scroller).not.toContainElement(screen.getByText('Privacy'));
  });

  it('credits the book in the footer, and on the canvas while the pane is closed', async () => {
    const attribution = 'Content used with permission.';
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ translation: 'Placeholder.', attribution })));
    setNetworks([{
      id: 'n', name: 'Mine', timestamp: 1, edges: [], selectedVerseId: null,
      nodes: [{ id: '2.13', type: 'verse', position: { x: 0, y: 0 }, data: {} }],
    }]);
    render(<App />);
    fireEvent.click(button('Networks'));
    fireEvent.click(document.querySelector('.tb-recent-open')!);
    // No card is drawn without a layout, so ask for the text it would ask for.
    await waitFor(() => expect(document.querySelector('.canvas-zoom')).not.toBeNull());
    await act(() => fetchVerseText('2.13'));
    expect(await screen.findByText(attribution)).toBe(pane().querySelector('.sidebar-legal .book-note'));
    expect(document.querySelector('.book-note.on-canvas')).toBeNull();
    fireEvent.click(button('Close side pane'));
    expect(document.querySelector('.book-note.on-canvas')).toHaveTextContent(attribution);
    fireEvent.click(button('Open side pane'));
    expect(document.querySelector('.book-note.on-canvas')).toBeNull();
  });

  it('shows the chapters when a concept is picked during a search', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(field(), 'duty');
    fireEvent.click(document.querySelector('.chapters-list .concept-tag')!);
    expect(screen.queryByText('Search results')).toBeNull();
    expect(screen.getByText(/share this concept/)).toBeInTheDocument();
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
  const studyButton = () => [...document.querySelectorAll('.canvas-toolbar .tb-button')].find((b) => b.textContent === 'Study')!;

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
    fireEvent.click(studyButton());
    expect(isOpen()).toBe(true);
    fireEvent.click(studyButton());
    expect(isOpen()).toBe(false);
  });

  it('leaves the side pane open where there is room', async () => {
    await openStudy(1440);
    await waitFor(() => expect(document.querySelector('.study-panel')).not.toBeNull());
    expect(isOpen()).toBe(true);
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
    expect(document.querySelector('.pane-search')).toBeNull();
    expect(document.querySelector('.pane-tools')).toBeNull();
    expect(button('Collapse sidebar')).toBeInTheDocument();
  });
});
