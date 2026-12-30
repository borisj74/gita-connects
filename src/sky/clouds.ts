import { clamp } from './hit.js';
import { mix } from './physics.js';

/**
 * The clouds the sky opens from behind. Each picture is drawn once, small, and
 * after that only moved and faded, which the browser does without drawing again.
 */

const SIZE = 256;
/** How long the clouds drift, in milliseconds. Each fades on the way, those in the middle first. */
const DRIFT = 2500;
/** How much of a cloud's strength they have together. */
const STRENGTH = 0.86;

/** Places from the middle by share of half the window, then size, strength, picture and turn. */
const CLOUDS = [
  [-0.12, -0.1, 0.95, 0.5, 0, 0], [0.22, 0.14, 0.9, 0.46, 1, 0.5], [-0.3, 0.26, 0.8, 0.42, 2, -0.4],
  [0.4, -0.34, 0.85, 0.46, 0, 2.8], [-0.62, -0.42, 0.9, 0.48, 1, 0.3], [0.72, 0.2, 0.9, 0.46, 2, 0.2],
  [-0.78, 0.36, 0.85, 0.44, 0, 3.3], [0.12, 0.72, 0.85, 0.42, 1, 3.0], [0.02, -0.78, 0.9, 0.42, 2, 3.4],
  [0.86, -0.66, 0.85, 0.44, 1, 2.7], [0.78, 0.84, 0.9, 0.42, 0, 0.4], [-0.82, 0.92, 0.85, 0.4, 2, 2.9],
] as const;

const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const smooth = (t: number) => t * t * (3 - 2 * t);
const noise = (a: number, b: number) => {
  const i = Math.floor(a);
  const j = Math.floor(b);
  const u = smooth(a - i);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), smooth(b - j));
};
const billow = (a: number, b: number) =>
  noise(a, b) * 0.52 + noise(a * 2.1 + 5, b * 2.1) * 0.27 + noise(a * 4.3, b * 4.3 + 9) * 0.14 + noise(a * 8.7, b * 8.7) * 0.07;

function sheet(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  return [c, c.getContext('2d')!];
}

function draw(seed: number): HTMLCanvasElement {
  const [c, g] = sheet();
  const image = g.createImageData(SIZE, SIZE);
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const x = (i / SIZE - 0.5) * 2;
      const y = (j / SIZE - 0.5) * 2;
      const edge = 1 - Math.hypot(x, y);
      // Nothing outside the round of the cloud.
      if (edge <= 0) continue;
      const bend = billow(x * 1.6 + seed, y * 1.6 + 30) - 0.5;
      const thick = billow(x * 2.2 + seed * 3 + bend, y * 3 + seed + bend);
      const body = smooth(Math.min(1, edge * 1.7)) * smooth(clamp((thick - 0.34) / 0.44, 0, 1));
      if (!body) continue;
      // The colors of the Milky Way's haze in draw.ts, warmer where the cloud is thick.
      const warm = Math.min(1, billow(x * 2 + seed, y * 2 + 40) * 0.75 + body * 0.3);
      const o = (j * SIZE + i) * 4;
      image.data[o] = mix(92, 168, warm);
      image.data[o + 1] = mix(112, 156, warm);
      image.data[o + 2] = 158;
      image.data[o + 3] = body * 255;
    }
  }
  g.putImageData(image, 0, 0);
  return c;
}

export interface Clouds {
  /** Drift apart. Until then they can't be seen. */
  part(): void;
  clear(): void;
}

export function makeClouds(into: HTMLElement): Clouds {
  const { clientWidth: W, clientHeight: H } = into;
  const pictures = [draw(3), draw(17), draw(41)];
  const clouds = CLOUDS.map(([x, y, size, strength, picture, turn]) => {
    const [c, g] = sheet();
    g.drawImage(pictures[picture], 0, 0);
    const w = Math.max(W, H * 0.9) * size;
    const h = Math.max(H * 0.9, W * 0.55) * size;
    Object.assign(c.style, {
      left: `${(W + x * W - w) / 2}px`, top: `${(H + y * H - h) / 2}px`, width: `${w}px`, height: `${h}px`,
    });
    return { c, x, y, opacity: strength * STRENGTH, turn };
  });
  into.replaceChildren(...clouds.map(({ c }) => c));
  return {
    part() {
      for (const { c, x, y, opacity, turn } of clouds) {
        const d = Math.hypot(x, y);
        const far = Math.min(1, d / 1.2);
        const by = 0.3 + 0.1 * (1 - far);
        const gone = 1250 + far * 1150;
        c.animate([
          { transform: `translate(${-x * 14}px, ${-y * 14}px) rotate(${turn}rad)`, easing: 'cubic-bezier(.45, .05, .4, 1)' },
          { transform: `translate(${(x / d) * W * by}px, ${(y / d) * H * by}px) rotate(${turn}rad) scale(1.32)` },
        ], { duration: DRIFT, fill: 'both' });
        c.animate([
          { opacity: 0, easing: 'ease-out' },
          { opacity, offset: 320 / gone },
          { opacity, offset: (340 + far * 460) / gone, easing: 'ease-in-out' },
          { opacity: 0 },
        ], { duration: gone, fill: 'both' });
      }
    },
    clear: () => into.replaceChildren(),
  };
}
