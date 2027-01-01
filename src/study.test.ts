import { describe, it, expect } from 'vitest';
import {
  addHeading, mergeStudies, moveHeading, nameFromQuestion, newStudy, parseStudy, placeVerse, placeVerses, withoutReason, removeHeading,
  renameHeading, setConclusion, setQuestion, setReason, viewOf, withoutVerses, type Study,
} from './study.js';

const base = (): Study => {
  let s = newStudy('  What happens after death? ');
  s = addHeading(s, 'a', 'The self goes on');
  s = addHeading(s, 'b', 'What decides');
  for (const v of ['2.13', '2.22', '15.8']) s = placeVerse(s, v, 'a');
  return placeVerse(s, '8.6', 'b');
};
const lists = (s: Study) => s.outline.map((h) => h.verses.join(' '));

describe('the outline', () => {
  it('moves verses within a heading, between headings and out of the outline', () => {
    const s = base();
    expect(lists(placeVerse(s, '15.8', 'a', '2.13'))).toEqual(['15.8 2.13 2.22', '8.6']);
    expect(lists(placeVerse(s, '2.13', 'b', '8.6'))).toEqual(['2.22 15.8', '2.13 8.6']);
    const out = placeVerse(s, '2.22', null);
    expect(lists(out)).toEqual(['2.13 15.8', '8.6']);
    expect(viewOf(out, ['2.13', '2.22', '15.8', '8.6', '4.9']).loose).toEqual(['2.22', '4.9']);
  });

  it('moves headings with their verses, and gives verses back when one is removed', () => {
    const s = base();
    expect(moveHeading(s, 'b', 'a').outline.map((h) => h.id)).toEqual(['b', 'a']);
    expect(moveHeading(s, 'a', null).outline.map((h) => h.id)).toEqual(['b', 'a']);
    expect(viewOf(removeHeading(s, 'b'), ['8.6', '2.13']).loose).toEqual(['8.6']);
  });

  it('hides a verse that is not on the canvas, with its reason kept for its return', () => {
    const s = setReason(base(), '2.22', 'Old clothes, new clothes.');
    expect(viewOf(s, ['2.13', '15.8', '8.6']).sections[0].verses).toEqual(['2.13', '15.8']);
    const removed = withoutVerses(s, new Set(['2.22']));
    expect(lists(removed)).toEqual(['2.13 15.8', '8.6']);
    expect(removed.reasons['2.22'].text).toBe('Old clothes, new clothes.');
  });
});

describe('several verses at once', () => {
  it('land together, in order, and leave their old places', () => {
    expect(lists(placeVerses(base(), ['2.13', '8.6'], 'a', '15.8'))).toEqual(['2.22 2.13 8.6 15.8', '']);
    expect(lists(placeVerses(base(), ['2.13', '2.22'], 'b'))).toEqual(['15.8', '8.6 2.13 2.22']);
    // In front of one that moves too: in front of the next that stays.
    expect(lists(placeVerses(base(), ['8.6', '2.22'], 'a', '2.22'))).toEqual(['2.13 8.6 2.22 15.8', '']);
  });

  it('give the same study back when nothing moves', () => {
    const s = base();
    expect(placeVerses(s, ['2.22'], 'a', '15.8')).toBe(s);
    expect(placeVerses(s, ['2.22'], 'a', '2.22')).toBe(s);
    expect(placeVerses(s, ['15.8'], 'a')).toBe(s);
    expect(placeVerses(s, ['4.9'], null)).toBe(s);
  });
});

describe('a reason that is forgotten', () => {
  it('goes alone, and only when there is one', () => {
    const s = setReason(setReason(base(), '2.13', 'one'), '8.6', 'two');
    expect(Object.keys(withoutReason(s, '2.13').reasons)).toEqual(['8.6']);
    expect(lists(withoutReason(s, '2.13'))).toEqual(lists(s));
    expect(withoutReason(s, '4.9')).toBe(s);
  });
});

describe('marks a later version adds', () => {
  const marked = {
    question: 'Q',
    outline: [{ id: 'a', title: 'T', verses: ['2.13'], mark: 'AI draft' }],
    reasons: { '2.13': { text: 'why', mark: 'AI draft', by: { model: 'x' } } },
    conclusion: { text: 'end', mark: 'AI draft' },
    later: [1, 2],
  };

  it('are read back exactly', () => {
    expect(parseStudy(JSON.parse(JSON.stringify(marked)))).toEqual(marked);
  });

  it('survive every edit', () => {
    let s = parseStudy(marked)!;
    s = setQuestion(s, 'Q2');
    s = setConclusion(s, 'end 2');
    s = setReason(s, '2.13', 'why 2');
    s = renameHeading(s, 'a', 'T2');
    s = placeVerse(addHeading(s, 'b'), '2.13', 'b');
    s = moveHeading(s, 'a', null);
    expect(s.later).toEqual([1, 2]);
    expect(s.conclusion).toEqual({ text: 'end 2', mark: 'AI draft' });
    expect(s.reasons['2.13']).toEqual({ text: 'why 2', mark: 'AI draft', by: { model: 'x' } });
    expect(s.outline.find((h) => h.id === 'a')).toMatchObject({ title: 'T2', mark: 'AI draft' });
  });
});

describe('reading a study from outside', () => {
  it('is nothing when there is none', () => {
    for (const v of [undefined, null, 'x', 3, []]) expect(parseStudy(v)).toBeUndefined();
  });

  it('mends what is broken instead of failing', () => {
    expect(parseStudy({ outline: [{ verses: ['2.13', 4, '2.13'] }, null, { title: 7 }], reasons: { '2.13': 'x' } })).toEqual({
      question: '',
      outline: [{ id: 'h0', title: '', verses: ['2.13'] }, { id: 'h1', title: '', verses: [] }],
      reasons: { '2.13': { text: 'x' } },
      conclusion: { text: '' },
    });
  });
});

describe('joining two studies', () => {
  it('keeps every word of both', () => {
    const keep = setReason(setConclusion(base(), 'It goes on.'), '2.13', 'mine');
    let gone = addHeading(newStudy('Why act?'), 'a', 'Duty');
    gone = placeVerse(placeVerse(gone, '3.19', 'a'), '2.13', 'a');
    gone = setConclusion(setReason(setReason(gone, '2.13', 'theirs'), '3.19', 'act'), 'Because.');
    const s = mergeStudies(keep, gone)!;
    expect(s.question).toBe('What happens after death?');
    expect(s.conclusion.text).toBe('It goes on.\n\nWhy act?\n\nBecause.');
    expect(lists(s)).toEqual(['2.13 2.22 15.8', '8.6', '3.19']);
    expect(new Set(s.outline.map((h) => h.id)).size).toBe(3);
    expect(s.reasons['2.13'].text).toBe('mine\n\ntheirs');
    expect(s.reasons['3.19'].text).toBe('act');
  });

  it('takes the only one there is', () => {
    expect(mergeStudies(undefined, base())).toEqual(base());
    expect(mergeStudies(undefined, undefined)).toBeUndefined();
  });
});

it('names the network after its question, cut at a word', () => {
  expect(nameFromQuestion('What happens after death?')).toBe('What happens after death?');
  const long = nameFromQuestion('What does Krishna say about the way we should act when nobody is looking at us?');
  expect(long.length).toBeLessThanOrEqual(48);
  expect(long).toMatch(/\w…$/);
});
