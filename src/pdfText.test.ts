import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { jsPDF } from 'jspdf';
import { pdfText } from './pdfText.js';

const SANSKRIT = 'āīūṛṝḷṅñṭḍṇśṣṁṃḥ';

/** The font files themselves, as data: there is no server to fetch them from here. */
const files = import.meta.glob<string>(
  '/node_modules/@fontsource/inter/files/inter-{latin,latin-ext,cyrillic}-{400,600}-normal.woff',
  { query: '?inline', import: 'default', eager: true },
);
const load = globalThis.fetch;

beforeEach(() => {
  vi.stubGlobal('fetch', (url: string) => {
    const name = url.split('/').pop()!;
    return load(Object.entries(files).find(([path]) => path.endsWith(`/${name}`))![1]);
  });
});
afterEach(() => void vi.unstubAllGlobals());

/** Every glyph drawn in the document: 0 is the empty box a font shows for a letter it lacks. */
const glyphs = (doc: jsPDF) =>
  [...doc.output().matchAll(/<([0-9a-f]+)> Tj/gi)].flatMap((m) => m[1].match(/.{4}/g)!.map((h) => parseInt(h, 16)));

describe('text in a PDF', () => {
  it('has a letter for all of Sanskrit in Latin script, and for Cyrillic', async () => {
    const text = `Kṛṣṇa ${SANSKRIT} ${SANSKRIT.toUpperCase()} Кришна ђћџљњ “quotes” – 2.13`;
    const doc = new jsPDF({ unit: 'pt' });
    (await pdfText(doc, text)).line(text, 10, 10, 12);
    const drawn = glyphs(doc);
    expect(drawn).toHaveLength([...text].length);
    expect(drawn).not.toContain(0);
    // Different letters, not one stand-in for all.
    expect(new Set(drawn).size).toBeGreaterThan(40);
  });

  it('takes letters typed as a base and a mark', async () => {
    const doc = new jsPDF({ unit: 'pt' });
    (await pdfText(doc, 'ā')).line('a\u0304', 10, 10, 12);
    expect(glyphs(doc)).toHaveLength(1);
  });

  it('breaks lines to the width, and keeps the paragraphs', async () => {
    const doc = new jsPDF({ unit: 'pt' });
    const t = await pdfText(doc, SANSKRIT);
    const lines = t.wrap(`${'Kṛṣṇa speaks to Arjuna. '.repeat(12)}\n\nEnd`, 200, 11);
    expect(lines.length).toBeGreaterThan(6);
    expect(lines.slice(-2)).toEqual(['', 'End']);
    expect(t.wrap('x'.repeat(300), 100, 11).join('')).toBe('x'.repeat(300));
  });
});
