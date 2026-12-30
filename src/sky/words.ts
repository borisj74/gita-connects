import type { Verse } from '../types.js';
import { skyModel, type SkyModel } from './model.js';
import { litBy, type SkyLit } from './themes.js';
import { KEY_WORDS, type KeyWord } from './wordList.js';

/**
 * Following a Sanskrit word through the sky. Everything here is found in the
 * transliteration in src/data/verses, which is in the public domain, and never
 * in a translation or a commentary.
 */

/* ================================================== spelling ================================================== */

/** The words of a line, wherever it has a space, a hyphen or a stop. */
const WORDS = /[\p{L}\p{M}'’]+/gu;

/** Who speaks, written before the first verse of a speech. */
const SPEAKER = /^(?:arjuna|sañjaya|dhṛi?tarāśh?tra|śh?rī[- ]?bhagavān) uvāch?a\s+/i;

/** The text of src/data/verses as scholars write it: ś for śh, ṣ for ṣh, ṛ for ṛi, c for ch and ch for chh. */
export const scholarly = (text: string): string =>
  text
    .normalize('NFC')
    .replace(/([śṣŚṢ])h/g, '$1')
    .replace(/([cC])h(h?)/g, '$1$2')
    .replace(/([ṛṝ])i/g, '$1');

/** One spelling for a word, with its marks kept. A nasal before another consonant is written in several ways. */
export const exact = (word: string): string =>
  word
    .normalize('NFC')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/w/g, 'v')
    .replace(/[ṅñṁṃn](?=[kgcjśṣsyvrlh])/g, 'ṁ')
    .replace(/[mṃ]$/, 'ṁ');

/**
 * What is left of a word when its spelling doesn't matter: no marks, no long or double letters, and one letter for
 * each of ś ṣ sh s, ch c, v w, ṛ ṛi ri and the nasals. It takes the spelling of the data, of scholars and of readers.
 */
export const loose = (text: string): string =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[‘’'\-\s]/g, '')
    .replace(/[ṛṝ]i?/g, 'ri')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/sh/g, 's')
    .replace(/chh|ch/g, 'c')
    .replace(/w/g, 'v')
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/([bcdfghjklmnpqstvz]|^)r(?=[bcdfgjklmnpqstvz])/g, '$1ri')
    .replace(/m(?=[^aeiouyrlmbph]|$)/g, 'n')
    .replace(/(.)\1+/g, '$1');

/**
 * Whether a word, already loose, starts with what was typed. An m at the end can be the last sound of a word, as in
 * dharmam, or have a vowel still to come, as in kam for kāma.
 */
function starter(typed: string): (word: string) => boolean {
  const q = loose(typed);
  if (!/m$/i.test(typed)) return (word) => word.startsWith(q);
  const open = q.replace(/n$/, 'm');
  return (word) => word === q || word.startsWith(open);
}

/** Marks kept, but all nasals one letter and c, ch and chh too, for text typed with marks. */
const marked = (text: string): string =>
  scholarly(text).toLowerCase().replace(/[‘’'\-\s]/g, '').replace(/c+h*/g, 'c').replace(/w/g, 'v').replace(/[ṅñṁṃ]/g, 'n').replace(/m(?=[^aāiīuūṛṝeoyrlmbph]|$)/g, 'n');

/** Fewer letters than this say too little. */
export const LEAST = 3;
export const enough = (typed: string): boolean => loose(typed).length >= LEAST;

/* ================================================== the text ================================================== */

interface Form {
  /** As scholars write it. */
  text: string;
  exact: string;
  loose: string;
  marked: string;
  /** The stars whose verses have it. */
  stars: number[];
}

/** Every form in the text, with the verses that have it. Built when a word is first asked for. */
function buildForms(model: SkyModel): Form[] {
  const forms = new Map<string, Form>();
  model.verses.forEach((v, star) => {
    // Who speaks stands before the verse and is not in it.
    for (const [word] of v.transliteration.normalize('NFC').toLowerCase().replace(SPEAKER, '').matchAll(WORDS)) {
      let form = forms.get(word);
      if (!form) {
        const text = scholarly(word);
        forms.set(word, form = { text, exact: exact(text), loose: loose(word), marked: marked(word), stars: [] });
      }
      if (form.stars.at(-1) !== star) form.stars.push(star);
    }
  });
  return [...forms.values()];
}

let allForms: Form[] | null = null;
const formsOf = () => (allForms ??= buildForms(skyModel));

/* ================================================== the words ================================================== */

export interface SkyWord extends SkyLit {
  id: string;
  /** One of the key words, whose forms were checked, and not only the start of a word. */
  key: boolean;
  /** In full: the word, or "Words that start with …". */
  title: string;
  /** Whether a word of a verse is one of its forms, written as scholars do. */
  has: (word: string, verseId: string) => boolean;
}

/** The start of the id of text that is not a key word. */
const TYPED = '~';
export const typedOf = (id: string): string => (id.startsWith(TYPED) ? id.slice(TYPED.length) : '');

function build(id: string, about: Pick<SkyWord, 'key' | 'label' | 'title' | 'about' | 'has'>, forms: Form[]): SkyWord {
  const stars = new Uint8Array(skyModel.count);
  for (const f of forms) {
    for (const i of f.stars) if (about.has(f.exact, skyModel.verses[i].id)) stars[i] = 1;
  }
  return { id, ...about, ...litBy(skyModel, stars) };
}

function keyWord({ word, meaning, forms, except }: KeyWord): SkyWord {
  const own = new Set(forms.trim().split(/\s+/).map(exact));
  const not = new Set(Object.entries(except ?? {}).flatMap(([form, ids]) => ids.map((v) => `${exact(form)} ${v}`)));
  const has = (w: string, verseId: string) => own.has(exact(w)) && !not.has(`${exact(w)} ${verseId}`);
  return build(word, { key: true, label: word, title: word, about: meaning, has }, formsOf().filter((f) => own.has(f.exact)));
}

/** The forms that start with what was typed. Marks count when they are typed and the text has them so. */
function startingWith(typed: string): Form[] {
  const q = marked(typed);
  const strict = /[^a-z]/.test(q) || /[ñṅṁṃ]/i.test(typed.normalize('NFC')) ? formsOf().filter((f) => f.marked.startsWith(q)) : [];
  if (strict.length) return strict;
  const fits = starter(typed);
  return formsOf().filter((f) => fits(f.loose));
}

/** The different starts that were found, such as sama, śama and sāma. */
function spellings(typed: string, forms: Form[]): string[] {
  const fits = starter(typed);
  const found = new Set<string>();
  for (const { text } of forms) {
    const word = text.replace(/^['’]/, '');
    for (let n = 1; n <= word.length; n++) {
      const start = word.slice(0, n);
      if (fits(loose(start)) || fits(loose(`${start}a`).slice(0, -1))) {
        found.add(start);
        break;
      }
    }
  }
  return [...found];
}

function typedWord(id: string): SkyWord {
  const typed = typedOf(id);
  const forms = startingWith(typed);
  const own = new Set(forms.map((f) => f.exact));
  const ways = spellings(typed, forms);
  return build(id, {
    key: false,
    label: `${typed}…`,
    title: `Words that start with ${typed}`,
    about: ways.length > 1 ? `Found as ${ways.slice(0, 4).join(', ')}${ways.length > 4 ? '…' : ''}` : 'Not a checked list',
    has: (w) => own.has(exact(w)),
  }, forms);
}

let keyed: SkyWord[] | null = null;
/** The key words, in the order of the list. */
export const skyWords = (): readonly SkyWord[] => (keyed ??= KEY_WORDS.map(keyWord));

const typedWords = new Map<string, SkyWord>();

/** The word with this id. The sky asks for it on every frame, so what was found is kept. */
export function wordOf(id: string): SkyWord {
  if (!id.startsWith(TYPED)) return skyWords().find((w) => w.id === id)!;
  let word = typedWords.get(id);
  if (!word) {
    if (typedWords.size > 50) typedWords.clear();
    typedWords.set(id, word = typedWord(id));
  }
  return word;
}

const formSets = new Map<string, Set<string>>();
const looseForms = ({ word, forms }: KeyWord) => {
  let set = formSets.get(word);
  if (!set) formSets.set(word, set = new Set(forms.trim().split(/\s+/).map(loose)));
  return set;
};

/** The key words that what was typed can mean: the start of one, or one of its forms, such as bhakta for bhakti. */
export function matchingKeys(typed: string): SkyWord[] {
  if (!enough(typed)) return [];
  const q = loose(typed);
  const fits = starter(typed);
  const same = KEY_WORDS.filter((k) => loose(k.word) === q);
  const found = same.length
    ? same
    : KEY_WORDS.filter((k) => fits(loose(k.word)) || looseForms(k).has(q));
  return found.map((k) => wordOf(k.word));
}

/** Every word of the text that starts with what was typed, or null if none does. */
export function startsWith(typed: string): SkyWord | null {
  if (!enough(typed)) return null;
  const word = wordOf(TYPED + typed.trim().normalize('NFC').toLowerCase());
  return word.count ? word : null;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const and = (list: readonly (number | string)[]) =>
  list.length < 2 ? list.join() : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;

/** How a word runs through the Gita, such as "buddhi, 48 verses in 14 chapters, most in chapter 2". */
export function runs({ title, count, chapters }: SkyWord): string {
  const text = `${title}, ${plural(count, 'verse')}`;
  if (chapters.size === 1) return `${text}, all in chapter ${[...chapters.keys()][0]}`;
  const most = Math.max(...chapters.values());
  const top = [...chapters].filter(([, n]) => n === most).map(([c]) => c);
  // Where many chapters share the lead, none stands out.
  const lead = top.length > 3 || top.length === chapters.size ? '' : `, most in chapter${top.length > 1 ? 's' : ''} ${and(top)}`;
  return `${text} in ${plural(chapters.size, 'chapter')}${lead}`;
}

/* ================================================== the word in its verse ================================================== */

/** Part of a line, and whether it is the word. */
export type Piece = readonly [text: string, on: boolean];

/** Cut a line at every place the word stands. `ours` is a line in the spelling of src/data/verses. */
export function markIn(word: SkyWord, verseId: string, text: string, ours = false): Piece[] {
  const line = text.normalize('NFC');
  const pieces: Piece[] = [];
  let from = 0;
  for (const m of line.matchAll(WORDS)) {
    if (!word.has(ours ? scholarly(m[0]) : m[0], verseId)) continue;
    if (m.index > from) pieces.push([line.slice(from, m.index), false]);
    pieces.push([m[0], true]);
    from = m.index + m[0].length;
  }
  if (from < line.length) pieces.push([line.slice(from), false]);
  return pieces;
}

const count = (text: string, letters: RegExp) => text.match(letters)?.length ?? 0;
/** Syllables, the measure both scripts share. In Devanagari a consonant has its vowel in it unless it is cut off. */
const inDevanagari = (text: string) => count(text, /[\u0904-\u0914\u0915-\u0939\u0950\u0958-\u0961]/g) - count(text, /\u094d/g);
const inRoman = (text: string) => count(text.toLowerCase(), /ai|au|[aāiīuūṛṝeoḷ]/g);

/** The two halves of a verse. The transliteration has no line breaks, so the Devanagari shows where it turns. */
export function halvesOf(v: Pick<Verse, 'sanskrit' | 'transliteration'>): [string, string] | null {
  const halves = v.sanskrit.split(/[।॥|]/).map((h) => h.trim()).filter(Boolean);
  if (halves.length !== 2) return null;
  const words = scholarly(v.transliteration).trim().split(/\s+/);
  const want = inDevanagari(halves[0]);
  let got = 0;
  let n = 0;
  while (n < words.length && got < want) got += inRoman(words[n++]);
  if (got !== want || n === words.length) return null;
  return [words.slice(0, n).join(' ').replace(SPEAKER, ''), words.slice(n).join(' ')];
}

/** How many words stand on each side of the word where a verse can't be halved. */
const AROUND = 5;

/** The half verse with the word in it. */
export function lineWith(word: SkyWord, v: Verse): Piece[] {
  const has = (text: string) => markIn(word, v.id, text).some(([, on]) => on);
  const half = halvesOf(v)?.find(has);
  if (half) return markIn(word, v.id, half);
  const words = scholarly(v.transliteration).trim().split(/\s+/);
  const at = words.findIndex(has);
  if (at < 0) return [];
  const from = Math.max(0, at - AROUND);
  const to = at + AROUND + 1;
  const line = `${from ? '… ' : ''}${words.slice(from, to).join(' ')}${to < words.length ? ' …' : ''}`;
  return markIn(word, v.id, line);
}
