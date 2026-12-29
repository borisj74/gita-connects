import { describe, it, expect } from 'vitest';
import { suggestSimilar } from '../suggestions.js';
import { skyModel as sky, starHome } from './model.js';
import { likelyPartners } from './likely.js';

const at = sky.verses.map((_, i) => starHome(sky, i, false));
const x = at.map((p) => p[0]);
const y = at.map((p) => p[1]);

describe('likelyPartners', () => {
  it('uses the app suggestions: best score first, never a verse already linked', () => {
    const from = sky.at.get('2.47')!;
    const found = likelyPartners(sky, from, x, y);
    const [best] = suggestSimilar('2.47', 1);
    expect(found.size).toBeGreaterThan(0);
    expect(found.size).toBeLessThanOrEqual(36);
    expect(Math.max(...found.values())).toBeCloseTo(1);
    expect(best.score).toBeGreaterThan(2);
    const linked = new Set(sky.linksOf[from].flatMap((l) => [sky.links[l].i, sky.links[l].j]));
    for (const i of found.keys()) expect(linked.has(i)).toBe(false);
  });
});
