import { describe, it, expect } from 'vitest';
import type { Edge } from 'reactflow';
import { buildEdge } from './buildEdge.js';
import { PREDEFINED_CONNECTION_TYPES as TYPES } from './connectionTypes.js';
import { connections, getVerse } from './data/index.js';
import { isAppLink, ourWordsOn, reasonOf, withReason } from './reasons.js';
import { addHeading, newStudy, placeVerse, setConclusion, setReason } from './study.js';
import { leftOutNote, outlineAsText, outlineOf } from './studyOutline.js';

const own = (from: string, to: string, description: string, suffix = 'user-x'): Edge =>
  buildEdge({ from, to, type: 'parallel', description, strength: 5 }, TYPES, suffix);

describe('my reason for a connection', () => {
  it('is never the words the app filled in', () => {
    expect(reasonOf(own('2.13', '2.22', 'User-created connection'))).toBe('');
    const e = own('2.13', '2.22', '');
    expect(reasonOf({ ...e, data: { ...e.data, description: `${String(e.label)} connection` } })).toBe('');
    expect(reasonOf(own('2.13', '2.22', 'Shared concepts: soul, body', 'suggested-x'))).toBe('');
    expect(reasonOf(own('2.13', '2.22', 'Similar theme', 'suggested-x'))).toBe('');
    expect(reasonOf(own('2.13', '2.22', 'They share a deep connection'))).toBe('They share a deep connection');
  });

  it('sits beside our own words on a link from the app', () => {
    const c = connections[0];
    const e = buildEdge(c, TYPES);
    expect(isAppLink(e)).toBe(true);
    expect(reasonOf(e)).toBe('');
    const mine = withReason(e, 'Because.');
    expect(reasonOf(mine)).toBe('Because.');
    expect(ourWordsOn(mine)).toBe(c.description);
  });

  it('is the text of a line the reader drew', () => {
    const e = withReason(own('2.13', '2.22', 'User-created connection'), 'New clothes.');
    expect(reasonOf(e)).toBe('New clothes.');
    expect(ourWordsOn(e)).toBe('');
  });
});

describe('Copy outline', () => {
  let s = addHeading(addHeading(newStudy('What happens after death?'), 'a', 'The self goes on'), 'b', 'What decides');
  s = placeVerse(placeVerse(placeVerse(s, '2.13', 'a'), '2.22', 'a'), '8.6', 'b');
  s = setConclusion(setReason(s, '2.13', 'Start here.'), 'We go on.');
  const edges = [
    own('2.22', '2.13', 'New clothes.'),
    own('2.22', '8.6', 'Across headings.'),
    own('2.13', '8.6', ''),
    own('4.9', '8.6', 'To a verse without a place.'),
    own('4.9', '2.13', ''),
  ];
  const outline = outlineOf(s, ['2.13', '2.22', '8.6', '4.9'], edges, TYPES);
  const text = outlineAsText(outline);

  it('reads from the question to the conclusion', () => {
    expect(text).toBe(`What happens after death?

The self goes on
2.13  ${getVerse('2.13')!.theme}
  Start here.
  2.22 → 2.13  Parallel: New clothes.
2.22  ${getVerse('2.22')!.theme}

What decides
8.6  ${getVerse('8.6')!.theme}

Conclusion
We go on.

Other connections
2.13 → 8.6  Parallel
2.22 → 8.6  Parallel: Across headings.
4.9 → 8.6  Parallel: To a verse without a place.
`);
  });

  it('leaves out a topic without a name or verses, and keeps one that has either', () => {
    let t = addHeading(addHeading(addHeading(newStudy('Q'), 'h0'), 'n', 'Only a name'), 'v');
    expect(outlineOf(addHeading(newStudy('Q'), 'h0'), [], [], TYPES).sections).toEqual([]);
    t = placeVerse(t, '2.13', 'v');
    const here = outlineOf(t, ['2.13'], [], TYPES);
    expect(here.sections.map((x) => x.title)).toEqual(['Only a name', '']);
    expect(outlineAsText(here)).toContain(`Untitled topic\n2.13  ${getVerse('2.13')!.theme}`);
    expect(outlineAsText(here)).not.toMatch(/heading/i);
    // Its only verse is off the canvas.
    expect(outlineOf(t, [], [], TYPES).sections.map((x) => x.title)).toEqual(['Only a name']);
  });

  it('loses none of my reasons, and says how many verses it left out', () => {
    for (const e of edges) expect(text).toContain(reasonOf(e));
    expect(outline.leftOut).toBe(1);
    expect(leftOutNote(1)).toBe('1 verse without a place was left out.');
    expect(leftOutNote(2)).toBe('2 verses without a place were left out.');
    expect(leftOutNote(0)).toBe('');
  });
});
