import type { jsPDF } from 'jspdf';
import latin400 from '@fontsource/inter/files/inter-latin-400-normal.woff?url';
import latin600 from '@fontsource/inter/files/inter-latin-600-normal.woff?url';
import latinExt400 from '@fontsource/inter/files/inter-latin-ext-400-normal.woff?url';
import latinExt600 from '@fontsource/inter/files/inter-latin-ext-600-normal.woff?url';
import cyrillic400 from '@fontsource/inter/files/inter-cyrillic-400-normal.woff?url';
import cyrillic600 from '@fontsource/inter/files/inter-cyrillic-600-normal.woff?url';

/**
 * Text in a PDF, in the app's own font.
 *
 * The fonts built into every PDF reader have no ā, ṛ or ṣ, so Sanskrit words
 * came out garbled. The app already serves Inter, cut into files by alphabet;
 * a PDF takes the ones its text needs and switches between them mid-line.
 */

type Part = 'latin' | 'latinExt' | 'cyrillic';
const FILES: Record<Part, [regular: string, bold: string]> = {
  latin: [latin400, latin600],
  latinExt: [latinExt400, latinExt600],
  cyrillic: [cyrillic400, cyrillic600],
};

const LATIN = /[\u0020-\u00FF\u0131\u0152\u0153\u02BB\u02BC\u02C6\u02DA\u02DC\u2010-\u2027\u2030-\u205E\u20AC\u2122\u2212\uFFFD]/;
const CYRILLIC = /[\u0400-\u045F\u0490\u0491\u04B0\u04B1\u2116]/;
const LATIN_EXT = /[\u0100-\u02BA\u02BD-\u02C5\u02C7-\u02CC\u1E00-\u1E9F\u1EF2-\u1EFF\u2020\u20A0-\u20AB\u20AD-\u20C0]/;

const partOf = (ch: string): Part | null =>
  LATIN.test(ch) ? 'latin' : CYRILLIC.test(ch) ? 'cyrillic' : LATIN_EXT.test(ch) ? 'latinExt' : null;

/** One character per letter (ā, not a + ¯), and a plain mark for any the font does not have. */
const clean = (text: string) =>
  [...text.normalize('NFC').replace(/\s*→\s*/g, ' to ').replace(/[\t\u00A0\u2000-\u200A]/g, ' ').replace(/\u00AD|\uFE0F|[\u200B-\u200F]/g, '')]
    .map((ch) => (partOf(ch) ? ch : '\uFFFD'))
    .join('');

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Response(data).body!.pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** A WOFF file is a TrueType font with each table compressed. jsPDF wants it unpacked. */
export async function unpackWoff(woff: ArrayBuffer): Promise<Uint8Array> {
  const from = new DataView(woff);
  if (from.getUint32(0) !== 0x774f4646) throw new Error('Could not load the font for the PDF.');
  const count = from.getUint16(12);
  const tables = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const at = 44 + i * 20;
      const [tag, offset, packed, full, sum] = [0, 4, 8, 12, 16].map((k) => from.getUint32(at + k));
      const raw = new Uint8Array(woff, offset, packed);
      return { tag, sum, data: packed < full ? await inflate(raw) : raw };
    }),
  );
  const padded = (n: number) => (n + 3) & ~3;
  const head = 12 + count * 16;
  const out = new Uint8Array(head + tables.reduce((n, t) => n + padded(t.data.length), 0));
  const to = new DataView(out.buffer);
  const power = Math.floor(Math.log2(count));
  to.setUint32(0, from.getUint32(4));
  to.setUint16(4, count);
  to.setUint16(6, 2 ** power * 16);
  to.setUint16(8, power);
  to.setUint16(10, count * 16 - 2 ** power * 16);
  let at = head;
  tables.forEach((t, i) => {
    [t.tag, t.sum, at, t.data.length].forEach((v, k) => to.setUint32(12 + i * 16 + k * 4, v));
    out.set(t.data, at);
    at += padded(t.data.length);
  });
  return out;
}

function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export interface PdfText {
  /** Draw one line. */
  line: (text: string, x: number, y: number, size: number, bold?: boolean) => void;
  /** Break text into lines that fit a width. */
  wrap: (text: string, width: number, size: number, bold?: boolean) => string[];
}

/** Load the parts of the font that `content` needs into the document. */
export async function pdfText(doc: jsPDF, content: string): Promise<PdfText> {
  const parts = new Set<Part>(['latin']);
  for (const ch of clean(content)) parts.add(partOf(ch) ?? 'latin');
  await Promise.all(
    [...parts].flatMap((part) =>
      FILES[part].map(async (url, bold) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error('Could not load the font for the PDF.');
        const file = `${part}-${bold}.ttf`;
        doc.addFileToVFS(file, base64(await unpackWoff(await res.arrayBuffer())));
        doc.addFont(file, part, bold ? 'bold' : 'normal');
      }),
    ),
  );

  const setFont = (part: Part, size: number, bold: boolean) =>
    doc.setFont(part, bold ? 'bold' : 'normal').setFontSize(size);
  const runs = (text: string): [Part, string][] => {
    const out: [Part, string][] = [];
    for (const ch of clean(text)) {
      const part = partOf(ch) ?? 'latin';
      const last = out[out.length - 1];
      if (last?.[0] === part) last[1] += ch;
      else out.push([part, ch]);
    }
    return out;
  };
  const measure = (text: string, size: number, bold: boolean) =>
    runs(text).reduce((w, [part, s]) => {
      setFont(part, size, bold);
      return w + doc.getTextWidth(s);
    }, 0);

  return {
    line(text, x, y, size, bold = false) {
      for (const [part, s] of runs(text)) {
        setFont(part, size, bold);
        doc.text(s, x, y);
        x += doc.getTextWidth(s);
      }
    },
    wrap(text, width, size, bold = false) {
      const lines: string[] = [];
      for (const paragraph of text.split(/\r?\n/)) {
        let line = '';
        for (const word of clean(paragraph).split(' ').filter(Boolean)) {
          const longer = line ? `${line} ${word}` : word;
          if (measure(longer, size, bold) <= width) {
            line = longer;
            continue;
          }
          if (line) lines.push(line);
          line = '';
          // A single word wider than the page is cut where it has to be.
          for (const ch of word) {
            if (line && measure(line + ch, size, bold) > width) {
              lines.push(line);
              line = '';
            }
            line += ch;
          }
        }
        lines.push(line);
      }
      return lines;
    },
  };
}
