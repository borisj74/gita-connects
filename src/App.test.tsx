import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App.js';

beforeEach(() => {
  localStorage.setItem('gita-connects-tour', 'done');
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })));
  window.history.replaceState(null, '', '/app');
});

const field = () => document.querySelector<HTMLInputElement>('.sidebar-wrapper .sf-input')!;
const pane = () => document.querySelector<HTMLElement>('.sidebar-wrapper')!;
const isOpen = () => !pane().classList.contains('collapsed') && !pane().hasAttribute('inert');

describe('the side pane on a wide screen', () => {
  it('has the logo, the close button, search and the chapters, and the top bar has no search', () => {
    render(<App />);
    expect(isOpen()).toBe(true);
    expect(pane().querySelector('.sidebar-brand .brand-logo')).not.toBeNull();
    expect(pane().querySelector('.sidebar-brand')).toContainElement(screen.getByRole('button', { name: 'Close side pane' }));
    expect(field()).toBeInTheDocument();
    expect(document.querySelector('.canvas-toolbar .sf-root')).toBeNull();
    expect([...document.querySelectorAll('.canvas-toolbar .tb-label')].map((e) => e.textContent)).toEqual(['Auto Arrange', 'Sky']);
  });

  it('closes to two named buttons, and each way to search opens it again', async () => {
    const user = userEvent.setup();
    render(<App />);
    const close = () => user.click(screen.getByRole('button', { name: 'Close side pane' }));
    await close();
    expect(isOpen()).toBe(false);
    const open = screen.getByRole('button', { name: 'Open side pane' });
    await waitFor(() => expect(open).toHaveFocus());
    expect(open).toHaveAttribute('title');
    const search = screen.getByRole('button', { name: 'Search verses' });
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
      await close();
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

  it('shows the chapters when a concept is picked during a search', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(field(), 'duty');
    fireEvent.click(document.querySelector('.chapters-list .concept-tag')!);
    expect(screen.queryByText('Search results')).toBeNull();
    expect(screen.getByText(/share this concept/)).toBeInTheDocument();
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
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeInTheDocument();
  });
});
