import { CLUSTERS, type ClusterId } from '../clusters.js';
import { skyModel, type SkyModel } from './model.js';

/** What each theme is about, in the app's own words. Never taken from a translation or a commentary. */
const ABOUT: Record<ClusterId, string> = {
  'arjuna-dilemma': 'Arjuna sees his own family in the enemy army, and grief takes away his will to fight.',
  'soul-and-self': 'The body is born and dies, but the soul living in it never does.',
  'duty-and-action': 'How to do the work that is yours without clinging to what you get from it.',
  'knowledge-and-realization': 'Telling what is real from what only seems so, and coming to know it for yourself.',
  'meditation-and-mind': 'Steadying a restless mind, and seeing how desire and anger pull it away.',
  'krishna-supremacy': 'Kṛṣṇa as the source of everything, seen in the best and strongest of all things.',
  'devotion-and-surrender': 'Loving Kṛṣṇa, keeping him in mind, and trusting him with everything.',
  'cosmic-vision': "Arjuna sees the whole universe in Kṛṣṇa's body, and is filled with wonder and fear.",
  'modes-of-nature': 'Goodness, passion and ignorance: three forces in nature that shape and bind us all.',
  'faith-and-character': 'What a person trusts, eats, gives and does shows who they are becoming.',
  'final-liberation': 'How a person gets free of birth and death, and how someone already free lives.',
};

/** Some of the verses, as the sky lights them: those of a theme, or those that use a word. */
export interface SkyLit {
  label: string;
  about: string;
  /** How many verses it has. */
  count: number;
  /** For each star, 1 if its verse is one of them. */
  stars: Uint8Array;
  /** For each of the app's lines, 1 if both its verses do. */
  lines: Uint8Array;
  /** The chapters it runs through, with how many of their verses belong to it. */
  chapters: ReadonlyMap<number, number>;
}

export interface SkyTheme extends SkyLit {
  id: ClusterId;
}

/** Count a set of stars, and find the lines and chapters that go with it. */
export function litBy(model: SkyModel, stars: Uint8Array): Omit<SkyLit, 'label' | 'about'> {
  const chapters = new Map<number, number>();
  stars.forEach((has, i) => {
    if (has) chapters.set(model.chapterOf[i], (chapters.get(model.chapterOf[i]) ?? 0) + 1);
  });
  return {
    count: stars.reduce((sum, has) => sum + has, 0),
    stars,
    lines: Uint8Array.from(model.links, (k) => stars[k.i] & stars[k.j]),
    chapters,
  };
}

/** Everything about the themes the sky needs while it draws, worked out once. */
export function buildThemes(model: SkyModel): SkyTheme[] {
  return CLUSTERS.map(({ id, label }) => ({
    id,
    label,
    about: ABOUT[id],
    // The cluster, not the theme's text: some verses have a theme name of their own.
    ...litBy(model, Uint8Array.from(model.verses, (v) => (v.cluster === id ? 1 : 0))),
  }));
}

/** The eleven themes, in the order of CLUSTERS. */
export const skyThemes: readonly SkyTheme[] = buildThemes(skyModel);

const byId = new Map(skyThemes.map((t) => [t.id, t]));
export const themeOf = (id: ClusterId): SkyTheme => byId.get(id)!;
