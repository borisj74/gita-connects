import { suggestSimilar } from '../suggestions.js';
import type { SkyModel } from './model.js';

/** More than one shared idea, or one idea and the same theme. */
const LEAST_SCORE = 2;
const MOST = 36;

/**
 * The verses most likely to join with this one, by the app's own score for
 * suggestions, each with a strength from 0.35 to 1. Equal scores go to the
 * nearer star.
 */
export function likelyPartners(
  model: SkyModel,
  from: number,
  x: ArrayLike<number>,
  y: ArrayLike<number>,
): Map<number, number> {
  const found = suggestSimilar(model.verses[from].id, model.count)
    .filter((s) => s.score > LEAST_SCORE)
    .flatMap((s) => {
      const i = model.at.get(s.verse.id);
      if (i === undefined) return [];
      return [{ i, score: s.score, shared: s.shared.length, far: Math.hypot(x[i] - x[from], y[i] - y[from]) }];
    })
    .sort((p, q) => q.score - p.score || q.shared - p.shared || p.far - q.far)
    .slice(0, MOST);
  const top = found[0]?.score ?? 1;
  return new Map(found.map((f) => [f.i, 0.35 + (0.65 * f.score) / top]));
}
