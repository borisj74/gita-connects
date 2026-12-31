import { getTypeColor, type ConnectionTypeDef } from './connectionTypes.js';
import { pdfText } from './pdfText.js';
import { outlineAsText, type Outline, type OutlineLink } from './studyOutline.js';

const INK = [58, 53, 48] as const;
const MUTED = [116, 98, 79] as const;
const ACCENT = [148, 72, 49] as const;

/** A study as a PDF to print or hand out. jsPDF and the font load only now. */
export async function buildStudyPdf(outline: Outline, types: ConnectionTypeDef[]): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const text = await pdfText(doc, outlineAsText(outline));
  const margin = 56;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  const bottom = doc.internal.pageSize.getHeight() - 64;
  let y = margin + 14;

  const room = (needed: number) => {
    if (y + needed <= bottom) return;
    doc.addPage();
    y = margin + 8;
  };
  const write = (
    words: string,
    { size = 11, lead = 16, bold = false, color = INK as readonly [number, number, number], indent = 0 } = {},
  ) => {
    for (const line of text.wrap(words, width - indent, size, bold)) {
      room(lead);
      doc.setTextColor(...color);
      text.line(line, margin + indent, y, size, bold);
      y += lead;
    }
  };
  const link = (l: OutlineLink, named: boolean) => {
    const words = `${named ? `${l.from} → ${l.to}  ` : ''}${l.kind}`;
    room(15);
    doc.setFillColor(getTypeColor(types, l.type));
    doc.rect(margin + 14, y - 9, 2, 11, 'F');
    write(words, { size: 9.5, lead: 14, bold: true, color: MUTED, indent: 24 });
    if (l.reason) write(l.reason, { size: 10, lead: 14, indent: 24 });
    y += 6;
  };
  const heading = (title: string) => {
    y += 12;
    // Never leave a heading alone at the foot of a page.
    room(56);
    write(title, { size: 14, lead: 19, bold: true });
    y += 5;
  };

  write(outline.question, { size: 21, lead: 27, bold: true });
  for (const s of outline.sections) {
    heading(s.title || 'Untitled heading');
    for (const v of s.verses) {
      room(34);
      write(`${v.id}   ${v.theme}`.trim(), { bold: true, color: ACCENT });
      if (v.reason) write(v.reason);
      y += 6;
      v.toNext.forEach((l) => link(l, false));
    }
  }
  if (outline.conclusion) {
    heading('Conclusion');
    write(outline.conclusion);
  }
  if (outline.others.length) {
    heading('Other connections');
    outline.others.forEach((l) => link(l, true));
  }

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setTextColor(...MUTED);
    text.line(`Gita Connects · ${today} · Page ${p} of ${pages} · Verse text is not included.`, margin, bottom + 28, 8);
  }
  return doc.output('blob');
}
