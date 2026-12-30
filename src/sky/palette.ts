import type { ConnectionTypeDef } from '../connectionTypes.js';
import { CONNECTION_GUIDE } from '../connectionGuide.js';

/** The sky's ground, for measuring contrast. */
const NIGHT = '#0f1829';

/** The ten kinds of line, lighter than on the canvas so they read on the night sky. */
const SKY_COLORS: Record<string, string> = {
  sequential: '#bd8fb0',
  thematic: '#e58e6e',
  progression: '#82abd0',
  contrast: '#e0654c',
  goal: '#e0ba5f',
  dependency: '#a0b38c',
  'question-answer': '#6cc2b0',
  definition: '#bda68a',
  illustration: '#c9a2dd',
  parallel: '#e2bcbc',
};

/**
 * What to ask of two verses, the first and the second, to see whether a kind
 * fits them. The canvas dialog and the help panel have no verses to name, so
 * they keep the general questions of the guide.
 */
const QUESTIONS: Record<string, (a: string, b: string) => string> = {
  sequential: (a, b) => `Does ${b} continue what ${a} began?`,
  thematic: (a, b) => `Are ${a} and ${b} about the same thing?`,
  progression: (a, b) => `Does ${b} take ${a} further?`,
  contrast: () => 'Does one show the problem and the other the way beyond it?',
  goal: (a, b) => `Do ${a} and ${b} lead to the same destination?`,
  dependency: (a, b) => `Would ${a} make sense without ${b}?`,
  'question-answer': (a, b) => `Is ${b} the reply to ${a}?`,
  definition: (a, b) => `Do I need ${a} to understand a word in ${b}?`,
  illustration: (a, b) => `Is ${a} a picture of the idea in ${b}?`,
  parallel: (a, b) => `Is ${b} the same point as ${a}, said again?`,
};
const noQuestion = () => '';

/** How light a reader's own color must be against the sky. The dimmest built-in is near this. */
const LEAST_CONTRAST = 6.5;

export interface SkyType {
  id: string;
  label: string;
  color: string;
  /** "r,g,b", ready for rgba(). */
  rgb: string;
  directional: boolean;
  meaning: string;
  /** The question for a line from verse a to verse b. Empty for a reader's own kinds. */
  ask: (a: string, b: string) => string;
  isCustom: boolean;
}

type Rgb = [number, number, number];

function parse(hex: string): Rgb {
  let h = hex.replace('#', '');
  if (h.length < 6) h = [...h].map((c) => c + c).join('');
  const n = [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16));
  return n.some(Number.isNaN) ? [153, 153, 153] : (n as Rgb);
}

const toHex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(parse(a)), luminance(parse(b))].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

/** A reader's own color, moved toward white only as far as the sky needs. The hue stays. */
export function lightenForSky(hex: string): string {
  const from = parse(hex);
  for (let t = 0; t <= 1; t += 0.02) {
    const c = toHex(from.map((v) => v + (255 - v) * t) as Rgb);
    if (contrast(c, NIGHT) >= LEAST_CONTRAST) return c;
  }
  return '#ffffff';
}

/** The kinds of line as the sky shows them: the ten built-in, then the reader's own. */
export function skyTypes(types: readonly ConnectionTypeDef[]): SkyType[] {
  return types.map((t) => {
    const color = SKY_COLORS[t.id] ?? lightenForSky(t.color);
    return {
      id: t.id,
      label: t.label,
      color,
      rgb: parse(color).join(','),
      directional: t.directional === true,
      meaning: CONNECTION_GUIDE[t.id]?.meaning ?? t.description ?? 'A kind of connection you made.',
      ask: QUESTIONS[t.id] ?? noQuestion,
      isCustom: t.isCustom === true,
    };
  });
}

/** For a line whose kind no longer exists on this device. */
export function unknownType(id: string, label?: string, hex?: string): SkyType {
  const color = lightenForSky(hex ?? '#999999');
  return {
    id,
    label: label ?? 'Connection',
    color,
    rgb: parse(color).join(','),
    directional: false,
    meaning: '',
    ask: noQuestion,
    isCustom: true,
  };
}
