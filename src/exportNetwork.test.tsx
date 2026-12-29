import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider, type Node } from 'reactflow';
import VerseNode from './components/VerseNode.js';
import { captureCanvas } from './exportNetwork.js';
import { verses } from './data/index.js';

const { toPng } = vi.hoisted(() => ({ toPng: vi.fn() }));
vi.mock('html-to-image', () => ({ toPng }));

type Options = { filter: (node: HTMLElement) => boolean };

/** What html-to-image keeps: it asks the filter about every child, text included. */
function keptText(node: globalThis.Node, filter: Options['filter']): string {
  if (node.nodeType === globalThis.Node.TEXT_NODE) return node.textContent ?? '';
  return [...node.childNodes]
    .filter((child) => filter(child as HTMLElement))
    .map((child) => keptText(child, filter))
    .join(' ');
}

describe('captureCanvas', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('leaves the translation out of the picture and keeps our own words', async () => {
    const translation = 'Placeholder translation.';
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ translation })));
    toPng.mockResolvedValue('data:image/png;base64,');
    const verse = verses.find((v) => v.id === '2.47')!;
    const { container } = render(
      <ReactFlowProvider>
        <VerseNode data={{ verse, onSelect: vi.fn(), onRemove: vi.fn(), isSelected: false }} />
      </ReactFlowProvider>,
    );
    await screen.findByText(translation);

    const node = { id: '2.47', position: { x: 0, y: 0 }, width: 320, height: 340, data: {} } as Node;
    await captureCanvas(container, [node]);
    const { filter } = toPng.mock.calls[0][1] as Options;
    const text = keptText(container, filter);
    expect(text).not.toContain(translation);
    expect(text).toContain('2.47');
    expect(text).toContain(verse.theme);
  });
});
