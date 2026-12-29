/**
 * Places the 701 verses for the night sky and writes src/sky/layout.generated.ts.
 *
 *   npx tsx scripts/sky-layout.ts --write
 *
 * Run it only when the app's links have changed enough to matter: it moves the
 * stars readers have come to know. Without --write it does nothing.
 *
 * A chapter's figure is the app's own links between its verses, and nothing
 * else. This only finds a clear place for each star: linked verses sit close,
 * lines rarely cross, no two stars touch. It adds no lines. Every random number
 * comes from a seed, so the same links give the same sky.
 *
 * The names' places it writes are a first guess, under each figure. Look at the
 * sky afterwards and move by hand (CHAPTER_PLACES x, y, tx, ty) any name that
 * covers a star. src/sky/model.test.ts checks the rest.
 */
import { writeFileSync } from 'node:fs';
import { connections, verses } from '../src/data/index.js';

type P = [number, number];

if (!process.argv.includes('--write')) {
  console.error('This moves every star in the sky. To do that, run it again with --write.');
  process.exit(1);
}

const GAP = 44; // least distance between two stars of a chapter
const APART = 92; // least distance between stars of two chapters
const NAME = { w: 150, h: 66, drop: 82 }; // room for a chapter's name, under its figure

/* Where each chapter starts, on a wide window and on a tall one: a loose clockwise scatter from chapter 1 at the top,
   16 to 18 inside, crossing the background circles so the sky has no straight edge. w and h are the room it has. */
const PLACE: Record<number, { wide: P; tall: P; room: P }> = {
  1: { wide: [-349, -874], tall: [-101, -1506], room: [500, 480] },
  2: { wide: [183, -589], tall: [111, -830], room: [560, 520] },
  3: { wide: [729, -732], tall: [429, -1483], room: [430, 420] },
  4: { wide: [1191, -656], tall: [618, -877], room: [420, 420] },
  5: { wide: [869, -200], tall: [532, -364], room: [380, 280] },
  6: { wide: [1536, -172], tall: [919, 11], room: [420, 560] },
  7: { wide: [1113, 428], tall: [578, 883], room: [380, 480] },
  8: { wide: [634, 466], tall: [160, 1377], room: [380, 400] },
  9: { wide: [97, 627], tall: [62, 812], room: [340, 420] },
  10: { wide: [-405, 802], tall: [-470, 1434], room: [600, 400] },
  11: { wide: [-938, 344], tall: [-655, 811], room: [540, 600] },
  12: { wide: [-1478, 93], tall: [-867, 99], room: [270, 380] },
  13: { wide: [-1143, -364], tall: [-525, -283], room: [440, 330] },
  14: { wide: [-1530, -683], tall: [-1002, -659], room: [320, 430] },
  15: { wide: [-805, -865], tall: [-546, -1337], room: [310, 330] },
  16: { wide: [-641, -321], tall: [-447, -798], room: [400, 320] },
  17: { wide: [478, -78], tall: [478, 184], room: [330, 330] },
  18: { wide: [-130, 90], tall: [1, 120], room: [640, 560] },
};

// the slant of each chapter's figure, in degrees
const LEAN = [0, 25, -20, 35, -50, 10, 70, 115, -35, 60, 8, 118, 80, -12, 100, 45, 15, -65, 20];

const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const cross = (a: P, b: P, c: P, d: P) => {
  const s = (p: P, q: P, r: P) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return s(a, b, c) !== s(a, b, d) && s(c, d, a) !== s(c, d, b);
};
const toLine = (p: P, a: P, b: P) => {
  const vx = b[0] - a[0],
    vy = b[1] - a[1],
    t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vy * t);
};

function figure(ids: string[], edges: [number, number][], room: P, seed: number, lean: number): { p: P[]; score: number } {
  const rnd = seeded(seed),
    n = ids.length,
    ux = Math.cos(lean),
    uy = Math.sin(lean),
    R = 34 * Math.sqrt(n),
    p: P[] = ids.map(() => [(rnd() - 0.5) * 2 * R, (rnd() - 0.5) * 2 * R]),
    len = edges.map(() => 58 + 46 * rnd() ** 1.6); // uneven steps read as sky, even ones as a diagram
  const T = 700;
  for (let t = 0; t < T; t++) {
    const heat = 26 * (1 - t / T) ** 1.5 + 0.4,
      // each chapter is drawn out along its own slant, so no two have the same outline
      f: P[] = p.map(([x, y]) => {
        const a = (x * ux + y * uy) * 0.0055,
          b = (-x * uy + y * ux) * 0.02;
        return [-a * ux + b * uy, -a * uy - b * ux];
      });
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const dx = p[i][0] - p[j][0],
          dy = p[i][1] - p[j][1],
          d = Math.hypot(dx, dy) || 0.01,
          s = Math.min(2600 / (d * d), 3) + (t > T * 0.4 && d < GAP * 1.15 ? (GAP * 1.15 - d) * 0.5 : 0);
        f[i][0] += (dx / d) * s;
        f[i][1] += (dy / d) * s;
        f[j][0] -= (dx / d) * s;
        f[j][1] -= (dy / d) * s;
      }
    edges.forEach(([i, j], k) => {
      const dx = p[j][0] - p[i][0],
        dy = p[j][1] - p[i][1],
        d = Math.hypot(dx, dy) || 0.01,
        s = (d - len[k]) * 0.16;
      f[i][0] += (dx / d) * s;
      f[i][1] += (dy / d) * s;
      f[j][0] -= (dx / d) * s;
      f[j][1] -= (dy / d) * s;
      // a line keeps clear of stars it doesn't join
      if (t > T * 0.45)
        for (let q = 0; q < n; q++) {
          if (q === i || q === j) continue;
          const g = toLine(p[q], p[i], p[j]);
          if (g > 24) continue;
          const side = Math.sign(dx * (p[q][1] - p[i][1]) - dy * (p[q][0] - p[i][0])) || 1,
            m = (24 - g) * 0.22;
          f[q][0] += (-dy / d) * side * m;
          f[q][1] += (dx / d) * side * m;
          f[i][0] -= (-dy / d) * side * m * 0.5;
          f[i][1] -= (dx / d) * side * m * 0.5;
          f[j][0] -= (-dy / d) * side * m * 0.5;
          f[j][1] -= (dx / d) * side * m * 0.5;
        }
    });
    for (let i = 0; i < n; i++) {
      const s = Math.hypot(...f[i]) || 1,
        k = Math.min(s, heat) / s;
      p[i][0] += f[i][0] * k + (rnd() - 0.5) * heat * 0.25;
      p[i][1] += f[i][1] * k + (rnd() - 0.5) * heat * 0.25;
    }
  }
  let score = 0;
  for (let a = 0; a < edges.length; a++)
    for (let b = a + 1; b < edges.length; b++) {
      const [i, j] = edges[a],
        [k, l] = edges[b];
      if (i !== k && i !== l && j !== k && j !== l && cross(p[i], p[j], p[k], p[l])) score += 40;
    }
  edges.forEach(([i, j], k) => {
    score += Math.max(0, Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) - len[k] * 1.5) * 0.2;
    for (let q = 0; q < n; q++) if (q !== i && q !== j) score += Math.max(0, 16 - toLine(p[q], p[i], p[j])) * 1.2;
  });
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) score += Math.max(0, GAP - Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1])) * 3;
  const xs = p.map((q) => q[0]),
    ys = p.map((q) => q[1]),
    w = Math.max(...xs) - Math.min(...xs),
    h = Math.max(...ys) - Math.min(...ys);
  score += 60 * Math.max(w / room[0], h / room[1], 0.8);
  const mx = (Math.max(...xs) + Math.min(...xs)) / 2,
    my = (Math.max(...ys) + Math.min(...ys)) / 2;
  return { p: p.map(([x, y]) => [x - mx, y - my]), score };
}

/* ---------- each chapter's figure ---------- */
const shapes: { ids: string[]; p: P[]; bottom: number }[] = [];
for (let c = 1; c <= 18; c++) {
  const ids: string[] = verses.filter((v) => v.chapter === c).map((v) => v.id),
    at = new Map(ids.map((id, i) => [id, i])),
    seen = new Set<string>(),
    edges: [number, number][] = [];
  for (const l of connections) {
    const i = at.get(l.from),
      j = at.get(l.to);
    if (i == null || j == null) continue;
    const key = Math.min(i, j) + '-' + Math.max(i, j);
    if (!seen.has(key)) edges.push([i, j]);
    seen.add(key);
  }
  const lean = LEAN[c] * (Math.PI / 180);
  let best = figure(ids, edges, PLACE[c].room, c * 1000, lean);
  for (let s = 1; s < 40; s++) {
    const f = figure(ids, edges, PLACE[c].room, c * 1000 + s, lean);
    if (f.score < best.score) best = f;
  }
  shapes[c] = { ids, p: best.p, bottom: Math.max(...best.p.map((q) => q[1])) };
  const xs = best.p.map((q) => q[0]);
  console.error(c, ids.length, edges.length, 'score', best.score.toFixed(0), 'size', (Math.max(...xs) * 2).toFixed(0), (shapes[c].bottom * 2).toFixed(0));
}

/* ---------- moving whole chapters apart, as solid shapes, until none is in another's way ---------- */
function settle(kind: 'wide' | 'tall'): P[] {
  const o: P[] = [[0, 0]];
  for (let c = 1; c <= 18; c++) o[c] = [...PLACE[c][kind]];
  // a name counts as a few points under its figure
  const pts = shapes.map((s) => s && [...s.p, ...[-1, -0.33, 0.33, 1].flatMap((k): P[] => [[(k * NAME.w) / 2, s.bottom + NAME.drop - 18], [(k * NAME.w) / 2, s.bottom + NAME.drop + 18]])]);
  for (let t = 0; t < 4000; t++) {
    let moved = 0;
    for (let a = 1; a <= 18; a++)
      for (let b = a + 1; b <= 18; b++) {
        let m = APART,
          dx = 0,
          dy = 0;
        for (const p of pts[a])
          for (const q of pts[b]) {
            const x = p[0] + o[a][0] - q[0] - o[b][0],
              y = p[1] + o[a][1] - q[1] - o[b][1],
              d = Math.hypot(x, y);
            if (d < m) [m, dx, dy] = [d, x, y];
          }
        if (m >= APART) continue;
        // away from the nearest star, and a little from the other's middle
        const cx = o[a][0] - o[b][0],
          cy = o[a][1] - o[b][1],
          cd = Math.hypot(cx, cy) || 1,
          ux = dx / (m || 1) * 0.4 + cx / cd * 0.6,
          uy = dy / (m || 1) * 0.4 + cy / cd * 0.6,
          s = Math.min(6, (APART - m) * 0.3 + 0.3);
        o[a][0] += ux * s;
        o[a][1] += uy * s;
        o[b][0] -= ux * s;
        o[b][1] -= uy * s;
        moved += s;
      }
    if (!moved) {
      console.error(kind, 'settled after', t);
      break;
    }
  }
  return o;
}
const wide = settle('wide'),
  tall = settle('tall');

const r1 = (v: number) => Math.round(v * 10) / 10;
const names: string[] = [];
const home = new Map<string, P>();
for (let c = 1; c <= 18; c++) {
  shapes[c].ids.forEach((id, i) => home.set(id, [shapes[c].p[i][0] + wide[c][0], shapes[c].p[i][1] + wide[c][1]]));
  const d = shapes[c].bottom + NAME.drop;
  const [x, y, tx, ty] = [wide[c][0], wide[c][1] + d, tall[c][0], tall[c][1] + d].map(Math.round);
  names.push(`  { x: ${x}, y: ${y}, tx: ${tx}, ty: ${ty}, sx: ${tx - x}, sy: ${ty - y} },`);
}

const rows = [' '];
for (const v of verses) {
  const [x, y] = home.get(v.id)!.map(r1);
  const star = ` '${v.id}': [${x}, ${y}],`;
  if (rows[rows.length - 1].length + star.length > 118) rows.push(' ');
  rows[rows.length - 1] += star;
}

writeFileSync(
  new URL('../src/sky/layout.generated.ts', import.meta.url),
  `/**
 * Where everything stands in the constellation sky. Generated: do not edit star
 * places by hand. scripts/sky-layout.ts writes this file when links change.
 *
 * Star places are for a wide window. On a tall one a chapter's stars shift
 * together by (sx, sy), so every figure keeps its shape.
 */

/** For chapter n at index n - 1: its name's place on a wide window (x, y) and
 *  a tall one (tx, ty), and how far its stars shift on a tall one (sx, sy). */
export const CHAPTER_PLACES: readonly { x: number; y: number; tx: number; ty: number; sx: number; sy: number }[] = [
${names.join('\n')}
];

/** Each verse's star: [x, y]. */
export const STAR_PLACES: Readonly<Record<string, readonly [number, number]>> = {
${rows.join('\n')}
};
`,
);
