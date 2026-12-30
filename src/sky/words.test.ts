import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREDEFINED_CONNECTION_TYPES } from '../connectionTypes.js';
import { SkyEngine } from './engine.js';
import { skyModel } from './model.js';
import { createSkyStore } from './store.js';
import { paper } from './testPaper.js';
import { KEY_WORDS } from './wordList.js';
import { exact, halvesOf, lineWith, markIn, matchingKeys, runs, scholarly, skyWords, startsWith, wordOf } from './words.js';

const star = (id: string) => skyModel.at.get(id)!;
const uses = (word: string, id: string) => wordOf(word).stars[star(id)] === 1;
const keys = (typed: string) => matchingKeys(typed).map((w) => w.id);
const formsOf = (word: string) => KEY_WORDS.find((k) => k.word === word)!.forms.trim().split(/\s+/);

/** Every word of the text, as the list writes them. */
const text = new Set(
  skyModel.verses.flatMap((v) => scholarly(v.transliteration).toLowerCase().match(/[\p{L}\p{M}'’]+/gu)!).map(exact),
);

describe('the key words', () => {
  it('has the verses and chapters that were checked', () => {
    expect(skyWords().map((w) => `${w.id} ${w.count}/${w.chapters.size}`)).toEqual([
      'abhyāsa 7/4', 'adharma 5/3', 'ahaṅkāra 9/6', 'ajñāna 11/7', 'akṣara 13/6', 'ātmā 103/17', 'avyakta 11/6',
      'bhakti 28/9', 'bhaya 13/8', 'bhūta 64/17', 'brahma 36/12', 'buddhi 48/14', 'dāna 15/6', 'deha 27/14',
      'deva 39/10', 'dharma 25/10', 'dhṛti 12/6', 'dhyāna 3/3', 'duḥkha 28/11', 'dveṣa 6/5', 'guṇa 27/8',
      'indriya 34/10', 'īśvara 20/9', 'janma 15/8', 'jñāna 61/13', 'kāla 16/7', 'kāma 37/13', 'karma 114/17',
      'krodha 13/6', 'kṣetra 10/2', 'lobha 6/4', 'loka 44/17', 'manas 47/15', 'māyā 5/3', 'moha 17/8', 'mokṣa 12/8',
      'mṛtyu 8/6', 'nirvāṇa 5/3', 'pāpa 18/10', 'phala 31/11', 'prajñā 8/1', 'prakṛti 25/9', 'prāṇa 10/7',
      'prasāda 11/4', 'puṇya 9/5', 'puruṣa 30/10', 'rāga 11/8', 'rajas 26/6', 'śānti 15/8', 'saṅga 20/10',
      'sannyāsa 14/5', 'sattva 29/7', 'siddhi 21/10', 'śraddhā 15/8', 'sukha 39/14', 'svabhāva 10/5', 'tamas 28/8',
      'tapas 25/10', 'tyāga 14/4', 'veda 13/7', 'viṣaya 8/4', 'yajña 37/11', 'yoga 88/16',
    ]);
  });

  it('lists only forms that are in the text, and each once', () => {
    for (const { word } of KEY_WORDS) {
      const forms = formsOf(word);
      expect(forms.filter((f) => !text.has(exact(f))), word).toEqual([]);
      expect(new Set(forms).size, word).toBe(forms.length);
    }
  });

  it('names only real exceptions: a verse with that form', () => {
    for (const { word, except } of KEY_WORDS) {
      for (const [form, ids] of Object.entries(except ?? {})) {
        for (const id of ids) {
          const words = scholarly(skyModel.verses[star(id)].transliteration).toLowerCase().match(/[\p{L}\p{M}'’]+/gu)!;
          expect(words.map(exact), `${word} ${id}`).toContain(exact(form));
        }
      }
    }
  });

  it('finds buddhi in all its cases, and not the verbs of its root', () => {
    expect(formsOf('buddhi')).toEqual(expect.arrayContaining([
      'buddhi', 'buddhir', 'buddhiḥ', 'buddhiṁ', 'buddhyā', 'buddheḥ', 'buddhau',
    ]));
    expect(formsOf('buddhi').filter((f) => /^buddh(vā|a|ā)/.test(f) && f !== 'buddhau')).toEqual(['buddhayaḥ', 'buddhayas', 'buddhayo']);
    expect(uses('buddhi', '2.39')).toBe(true);
    // buddhvā
    expect(uses('buddhi', '3.43')).toBe(true);
    expect(uses('buddhi', '4.17')).toBe(false);
  });

  it('leaves out words that only look alike', () => {
    const out: [string, RegExp][] = [
      ['bhakti', /vibhakt/], ['buddhi', /buddhvā/], ['jñāna', /yajñ|ajñān|’jñān/], ['dharma', /^adharm/],
      ['brahma', /brahmac/], ['yoga', /yukt/], ['avyakta', /^vyakt/],
      ['kāla', /kalev/], ['dhṛti', /dhṛtar/], ['mṛtyu', /smṛ|amṛt|’mṛt/], ['akṣara', /^kṣar/], ['rāga', /vairāg/],
      ['dveṣa', /ṣṭ|ṣy/], ['dāna', /dānav|idān/], ['īśvara', /anīś|bhogaiś/],
    ];
    for (const [word, look] of out) expect(formsOf(word).filter((f) => look.test(f)), word).toEqual([]);
    // avibhaktaṁ vibhakteṣhu, yajñānāṁ
    expect(uses('bhakti', '18.20')).toBe(false);
    expect(uses('jñāna', '10.25')).toBe(false);
    expect(uses('yajña', '10.25')).toBe(true);
  });

  it('keeps ajñāna apart from jñāna, also where its a was dropped', () => {
    expect(uses('ajñāna', '5.15')).toBe(true);
    expect(uses('ajñāna', '14.17')).toBe(true);
    expect(formsOf('jñāna')).not.toContain('ajñānaṁ');
  });

  it('counts the verbs of mokṣa and vimokṣaṇa', () => {
    for (const id of ['4.16', '4.32', '5.23', '9.1', '9.28', '18.66']) expect(uses('mokṣa', id), id).toBe(true);
  });

  it('counts veda as the noun, and not where it is only the verb "knows"', () => {
    for (const id of ['2.42', '8.11', '15.1', '15.15', '15.18']) expect(uses('veda', id), id).toBe(true);
    // na veda, vedāhaṁ, vedāvināśinaṁ, vedyaṁ, nirvedaṁ
    for (const id of ['2.29', '4.5', '7.26', '2.21', '9.17', '2.52']) expect(uses('veda', id), id).toBe(false);
  });

  it('counts deveśa, the divine and the daiva of 18.14 with deva, and no name or heaven', () => {
    for (const id of ['11.25', '11.37', '7.14', '16.5', '8.4', '18.14']) expect(uses('deva', id), id).toBe(true);
    // devadattaṁ, vāsudevaḥ, divyaṁ, paridevanā
    for (const id of ['1.15', '7.19', '8.8', '2.28']) expect(uses('deva', id), id).toBe(false);
  });

  it('counts those who are perfected with siddhi, and not the Siddhas of heaven', () => {
    for (const id of ['4.38', '6.45', '7.3', '16.14']) expect(uses('siddhi', id), id).toBe(true);
    for (const id of ['10.26', '11.21', '11.22', '11.36', '3.8']) expect(uses('siddhi', id), id).toBe(false);
  });

  it('finds svabhāva in 18.60, where the data spells it another way', () => {
    expect(uses('svabhāva', '18.60')).toBe(true);
  });

  it('leaves out viṣaya where it is what the Vedas deal with', () => {
    expect([uses('viṣaya', '2.45'), uses('viṣaya', '2.59')]).toEqual([false, true]);
  });

  it('calls tamas ignorance', () => {
    expect(wordOf('tamas').about).toBe('ignorance, the dull guṇa');
  });

  it('says how each runs, and names no chapter where many share the lead', () => {
    expect(runs(wordOf('buddhi'))).toBe('buddhi, 48 verses in 14 chapters, most in chapter 2');
    expect(runs(wordOf('indriya'))).toBe('indriya, 34 verses in 10 chapters, most in chapters 2 and 3');
    expect(runs(wordOf('prajñā'))).toBe('prajñā, 8 verses, all in chapter 2');
    expect(runs(wordOf('mokṣa'))).toBe('mokṣa, 12 verses in 8 chapters');
  });
});

describe('spelling', () => {
  it.each([
    ['śraddhā', ['śraddhā', 'sraddha', 'shraddha', 'śhraddhā', 'Shraddhaa', 'SRADDHA', 'śraddha']],
    ['prakṛti', ['prakṛti', 'prakriti', 'prakrti', 'prakṛiti', 'prakruti'.replace('u', 'i')]],
    ['puruṣa', ['puruṣa', 'purusha', 'purusa', 'puruṣha', 'puroosha']],
    ['ahaṅkāra', ['ahaṅkāra', 'ahankara', 'ahamkara', 'ahaṁkāra', 'ahaṃkāra']],
    ['jñāna', ['jñāna', 'jnana', 'jnaana', 'jñana']],
    ['sattva', ['sattva', 'sattwa', 'satva', 'satwa']],
    ['sannyāsa', ['sannyāsa', 'sannyasa', 'sanyasa', 'saṁnyāsa', 'samnyasa']],
    ['indriya', ['indriya', 'indriyāṇi', 'indriyani']],
    ['śānti', ['śānti', 'shanti', 'santi', 'shaanti', 'śhānti']],
    ['mokṣa', ['mokṣa', 'moksha', 'moksa', 'mokṣha', 'mok']],
    ['bhakti', ['bhakti', 'bhakta', 'bhak']],
    ['yoga', ['yoga', 'yogi', 'yogī']],
    ['kāma', ['kāma', 'kama', 'kaama', 'kam']],
    ['kṣetra', ['kṣetra', 'kshetra', 'ksetra', 'kṣhetra']],
    ['īśvara', ['īśvara', 'ishvara', 'ishwara', 'isvara', 'eeshwara']],
    ['mṛtyu', ['mṛtyu', 'mrityu', 'mrtyu', 'mṛityu']],
    ['dhṛti', ['dhṛti', 'dhriti', 'dhrti']],
    ['dveṣa', ['dveṣa', 'dvesha', 'dwesha']],
    ['svabhāva', ['svabhāva', 'svabhava', 'swabhava']],
    ['viṣaya', ['viṣaya', 'vishaya', 'visaya']],
    ['nirvāṇa', ['nirvāṇa', 'nirvana', 'nirvaana']],
  ])('finds %s however it is written', (word, ways) => {
    for (const typed of ways) expect(keys(typed), typed).toContain(word);
  });

  it('takes c and ch, and chh, for one another', () => {
    const counts = (ways: string[]) => new Set(ways.map((typed) => startsWith(typed)?.count));
    expect(counts(['ichchha', 'iccha', 'icha'])).toEqual(new Set([12]));
    // With its mark, only the long ā.
    expect(counts(['ichchhā', 'icchā'])).toEqual(new Set([9]));
  });

  it('offers only the word itself when its whole name was typed', () => {
    expect(keys('karma')).toEqual(['karma']);
    expect(keys('dharma')).toEqual(['dharma']);
  });
});

describe('any other text', () => {
  it('does nothing under three letters', () => {
    for (const typed of ['', 'a', 'bu', 'śrī'.slice(0, 2), 'sha']) {
      expect([matchingKeys(typed), startsWith(typed)], typed).toEqual([[], null]);
    }
  });

  it('lights the words that start with it, and says so', () => {
    const word = startsWith('arjuna')!;
    expect([word.key, word.title]).toEqual([false, 'Words that start with arjuna']);
    expect(runs(word)).toMatch(/^Words that start with arjuna, \d+ verses in \d+ chapters/);
    // "arjuna uvācha" only says who speaks.
    expect(word.stars[star('2.4')]).toBe(0);
    expect(word.stars[star('2.2')]).toBe(1);
  });

  it('has nothing where no word starts so', () => {
    expect(startsWith('xyz')).toBeNull();
    expect(startsWith('devotion')).toBeNull();
  });

  it('lights every spelling for plain letters and names them, and only one for letters with marks', () => {
    const all = startsWith('sama')!;
    for (const way of ['sama', 'śama', 'sāma']) expect(all.about).toContain(way);
    const calm = startsWith('śama')!;
    expect(calm.count).toBeLessThan(all.count);
    expect(calm.has('śamaḥ', '6.3')).toBe(true);
    expect(calm.has('samaḥ', '2.48')).toBe(false);
    expect(startsWith('śhama')!.count).toBe(calm.count);
  });

  it('does not take a last m for an n', () => {
    // karmaṇy is not karmam.
    expect(startsWith('karmam')).toBeNull();
  });

  it('finds all it can within a frame', () => {
    startsWith('abc');
    const from = performance.now();
    for (const typed of ['bha', 'bhak', 'karm', 'yog', 'mah', 'sar', 'par', 'tat', 'yad', 'eva']) {
      matchingKeys(typed);
      startsWith(typed);
    }
    expect((performance.now() - from) / 10).toBeLessThan(16);
  });
});

describe('the word in its verse', () => {
  const line = (word: string, id: string) =>
    lineWith(wordOf(word), skyModel.verses[star(id)]).map(([t, on]) => (on ? `[${t}]` : t)).join('');

  it('shows the half verse that has it', () => {
    expect(line('buddhi', '2.39')).toBe('eṣā te ’bhihitā sānkhye [buddhir] yoge tvimāṁ śṛṇu');
    expect(line('śraddhā', '17.3')).toBe('sattvānurūpā sarvasya [śraddhā] bhavati bhārata');
    expect(line('yoga', '2.48')).toBe('[yoga]-sthaḥ kuru karmāṇi saṅgaṁ tyaktvā dhanañjaya');
  });

  it('shows the words around it where a verse can not be halved', () => {
    const bad = skyModel.verses.filter((v) => !halvesOf(v));
    expect(bad.map((v) => v.id)).toEqual(['1.20', '1.21', '1.26', '1.28', '9.25', '17.23', '18.60']);
    expect(line('bhūta', '9.25')).toMatch(/^… .*\[bhūt.* …$|\[bhūt/);
  });

  it('has a short line with the word in it for every verse of every key word', () => {
    for (const word of skyWords()) {
      word.stars.forEach((has, i) => {
        if (!has) return;
        const pieces = lineWith(word, skyModel.verses[i]);
        expect(pieces.some(([, on]) => on), `${word.id} ${skyModel.verses[i].id}`).toBe(true);
        expect(pieces.map(([t]) => t).join('').length).toBeLessThan(150);
      });
    }
  });

  it('never says who speaks', () => {
    for (const v of skyModel.verses) expect(halvesOf(v)?.[0] ?? '').not.toMatch(/^(arjuna|sañjaya|dhṛtarāśtra|śrī.bhagavān) uvāca/);
  });

  it('marks the word in the spelling of scholars, and nothing where it is spelled too differently', () => {
    const on = (word: string, id: string, shown: string) => markIn(wordOf(word), id, shown).filter(([, m]) => m).map(([t]) => t);
    expect(on('ahaṅkāra', '3.27', 'ahaṅkāra-vimūḍhātmā')).toEqual(['ahaṅkāra']);
    expect(on('śraddhā', '4.39', 'Śraddhāvāḻ labhate jñānaṁ')).toEqual([]);
    expect(on('jñāna', '4.39', 'jñānaṁ labdhvā parāṁ śāntim')).toEqual(['jñānaṁ']);
    expect(on('śānti', '4.39', 'jñānaṁ labdhvā parāṁ śāntim')).toEqual(['śāntim']);
    // The app's own text keeps its spelling.
    expect(markIn(wordOf('śraddhā'), '4.39', 'śhraddhāvān śhraddhā', true)).toEqual([['śhraddhāvān', true], [' ', false], ['śhraddhā', true]]);
    expect(markIn(wordOf('buddhi'), '2.47', 'karmaṇy evādhikāras te')).toEqual([['karmaṇy evādhikāras te', false]]);
  });
});

describe('a word in the sky', () => {
  let engine: SkyEngine;
  let unmount: () => void;
  const says = document.createElement('p');
  const tip = document.createElement('div');
  const start = (w = 1440, h = 900) => {
    engine = new SkyEngine(createSkyStore());
    engine.setTypes(PREDEFINED_CONNECTION_TYPES);
    const canvas = document.createElement('canvas');
    tip.innerHTML = '<b></b><span></span>';
    tip.hidden = true;
    unmount = engine.mount(canvas, { tip, ring: null, say: says });
    engine.resize(w, h);
  };
  const BUDDHI = { of: 'word', id: 'buddhi' } as const;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(paper() as never);
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    localStorage.clear();
    start();
  });
  afterEach(() => {
    unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lights its verses, dims the rest, and says how it runs', () => {
    engine.setLens(BUDDHI);
    vi.advanceTimersByTime(3000);
    expect(engine.alpha[star('2.39')]).toBeCloseTo(1, 1);
    expect(engine.alpha[star('11.12')]).toBeCloseTo(0.2, 1);
    expect(says.textContent).toBe('buddhi, 48 verses in 14 chapters, most in chapter 2');
    expect(engine.lit?.chapters.get(2)).toBe(wordOf('buddhi').chapters.get(2));
  });

  it('is never on together with a theme or a kind', () => {
    const on = () => [engine.kind, engine.theme?.id ?? null, engine.word?.id ?? null];
    engine.setLens(BUDDHI);
    expect(on()).toEqual([null, null, 'buddhi']);
    engine.setLens({ of: 'theme', id: 'soul-and-self' });
    expect(on()).toEqual([null, 'soul-and-self', null]);
    engine.setLens({ of: 'kind', id: 'goal' });
    expect(on()).toEqual(['goal', null, null]);
    engine.peekLens(BUDDHI);
    expect(on()).toEqual([null, null, 'buddhi']);
    engine.peekLens(null);
    engine.setLens(BUDDHI);
    engine.peekLens({ of: 'kind', id: 'contrast' });
    expect(on()).toEqual(['contrast', null, null]);
    engine.peekLens(null);
    engine.setLens(null);
    expect([...on(), engine.lit]).toEqual([null, null, null, null]);
    expect(says.textContent).toBe('All verses');
  });

  it('shows and says the line of a lit verse when the keyboard lands on it', () => {
    engine.setLens(BUDDHI);
    engine.openVerse(star('2.38'));
    engine.closePanel();
    (engine as unknown as { landOn: (i: number) => void }).landOn(star('2.39'));
    expect(tip.hidden).toBe(false);
    expect(tip.querySelector('mark')?.textContent).toBe('buddhir');
    expect(tip.children[1].textContent).toBe('eṣā te ’bhihitā sānkhye buddhir yoge tvimāṁ śṛṇu');
    expect(says.textContent).toMatch(/^2\.39.*, eṣā te ’bhihitā sānkhye buddhir yoge/);
    (engine as unknown as { landOn: (i: number) => void }).landOn(star('11.12'));
    expect(tip.hidden).toBe(true);
  });

  it('steps aside while a line is drawn, and never leaves an empty sky', () => {
    engine.setLens(BUDDHI);
    engine.startLink(star('2.47'));
    expect(engine.lit).toBeNull();
    engine.stopLink();
    engine.setLens({ of: 'word', id: '~xyz' });
    expect(engine.word?.id).toBe('buddhi');
  });
});
