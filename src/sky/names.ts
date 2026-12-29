import type { SkyEngine } from './engine.js';
import { chapters } from '../data/index.js';
import { clamp } from './hit.js';
import { fold, splitDots } from './labels.js';

/** A name on the sky, for finding what is under a press. */
export interface NameTag {
  target: { chapter: number } | { group: string };
  x: number;
  y: number;
  w: number;
  h: number;
}

type Rect = readonly [x: number, y: number, w: number, h: number];

const TITLE = "'Josefin Sans','Century Gothic',Futura,sans-serif";
const TEXT = 'Inter,system-ui,sans-serif';
const SPACING = 0.12;

/** Names on a few narrow lines for the whole sky, and wider ones close in. */
const NARROW = 17;
const WIDE = 30;
const foldAll = (max: number) =>
  Object.fromEntries(chapters.map((c) => [c.number, fold(c.number, c.title, max)])) as Record<number, string[]>;

/**
 * All the words on the sky. Each finds a place clear of the page's own
 * controls, of the stars, and of every other name, or is left out.
 */
export class Names {
  tags: NameTag[] = [];
  private readonly narrow = foldAll(NARROW);
  private readonly wide = foldAll(WIDE);
  private widths = new Map<string, number>();
  private readonly sky: SkyEngine;

  constructor(sky: SkyEngine) {
    this.sky = sky;
  }

  /** Call when a font arrives: text measured before it was measured in another. */
  remeasure(): void {
    this.widths.clear();
  }

  private width(g: CanvasRenderingContext2D, text: string): number {
    const key = `${g.font}|${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      if (this.widths.size > 6000) this.widths.clear();
      w = g.measureText(text).width;
      this.widths.set(key, w);
    }
    return w;
  }

  draw(g: CanvasRenderingContext2D): void {
    const { cam, W, H, covers, model } = this.sky;
    const sky = this.sky;
    const tracks = 'letterSpacing' in g;
    const used: Rect[] = [...covers];
    const taken = (x: number, y: number, w: number, h: number) =>
      used.some((u) => x < u[0] + u[2] && x + w > u[0] && y < u[1] + u[3] && y + h > u[1]);
    this.tags = [];
    g.textBaseline = 'middle';
    g.textAlign = 'left';

    const setTitle = (size: number, weight: number) => {
      g.font = `${weight} ${size}px ${TITLE}`;
      if (tracks) g.letterSpacing = `${size * SPACING}px`;
    };
    const plain = () => {
      if (tracks) g.letterSpacing = '0px';
      g.globalAlpha = 1;
    };
    // Where the canvas can't space letters, thin spaces do it.
    const spaced = (t: string) => (tracks ? t : [...t].join('\u200a'));
    const edged = (t: string, x: number, y: number) => {
      g.lineJoin = 'round';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(12,19,32,.82)';
      g.strokeText(t, x, y);
      g.fillText(t, x, y);
    };
    const title = (text: string, x: number, y: number, size: number, edge: boolean) => {
      const { plain: letters, dots } = splitDots(text);
      // Chapter names are plain letters. Only a name that can land on stars gets a dark edge.
      if (edge) edged(letters, x, y);
      else g.fillText(letters, x, y);
      const chars = [...letters];
      for (const i of dots) {
        const a = this.width(g, chars.slice(0, i).join(''));
        const b = this.width(g, chars.slice(0, i + 1).join('')) - (tracks ? size * SPACING : 0);
        g.beginPath();
        g.arc(x + (a + b) / 2, y + size * 0.5, Math.max(0.9, size * 0.072), 0, 7);
        g.fill();
      }
    };
    const titleWidth = (t: string) => this.width(g, splitDots(t).plain);

    const { z } = cam.view;
    const quiet = sky.pulling || sky.focus !== null;

    // The reader's own constellations, under their lowest star.
    if (!sky.focus && !sky.ui.choice) {
      for (const { group, stars } of sky.groups) {
        if (!group.name) continue;
        const x = stars.reduce((s, i) => s + cam.sx(sky.x[i]), 0) / stars.length;
        const y = Math.max(...stars.map((i) => cam.sy(sky.y[i]))) + 24;
        if (y < -40 || y > H + 40 || x < -300 || x > W + 300) continue;
        setTitle(16, 600);
        const text = spaced(group.name.normalize('NFC').toUpperCase());
        const w = titleWidth(text);
        if (!taken(x - w / 2, y - 14, w, 28)) {
          used.push([x - w / 2 - 6, y - 14, w + 12, 28]);
          g.fillStyle = sky.hoverGroup === group.key ? '#ffffff' : '#f0b79f';
          g.globalAlpha = quiet ? 0.3 : 1;
          title(text, x - w / 2, y, 16, true);
          this.tags.push({ target: { group: group.key }, x: x - w / 2, y: y - 14, w, h: 28 });
        }
        plain();
      }
    }

    if (!sky.focus) {
      const whole = z < 0.5;
      const small = sky.compact && z < 0.24;
      const size = small ? 10.5 : clamp(9.5 + z * 9, 12, 19);
      const line = size * 1.24;
      for (const c of chapters) {
        const at = sky.nameIndex(c.number);
        const nx = cam.sx(sky.x[at]);
        const ny = cam.sy(sky.y[at]);
        if (nx < -200 || nx > W + 200 || ny < -40 || ny > H + 40) continue;
        const hot = sky.hotChapter === c.number;
        setTitle(size, hot ? 700 : 600);

        const place = (rows: string[], alone: boolean) => {
          const lines = rows.map(spaced);
          const each = lines.map(titleWidth);
          const w = Math.max(...each);
          const h = line * lines.length + 5;
          let x = nx;
          // A longer name grows downward, away from its stars.
          let y = ny + Math.max(0, lines.length - 2) * line * 0.5;
          if (alone) {
            // A number alone goes right under its own stars, where there is no doubt whose it is.
            const [fx, fy] = sky.footOf(c.number);
            x = cam.sx(fx);
            y = cam.sy(fy) + 8 + line / 2;
          }
          if (whole) {
            // On the whole sky names give way to the figures, and none runs off the side.
            x = clamp(x, w / 2 + 8, W - w / 2 - 8);
            if (!hot && !alone) {
              for (let i = 0; i < model.count; i++) {
                if (Math.abs(cam.sx(sky.x[i]) - x) < w / 2 && Math.abs(cam.sy(sky.y[i]) - y) < h / 2 - 2) return null;
              }
            }
          }
          if (!hot && taken(x - w / 2, y - h / 2, w, h)) return null;
          return { lines, each, w, h, x, y };
        };
        // The full name where it fits, its number alone where it would run into something. A phone's
        // whole sky has room for numbers only; names come as it zooms in.
        const full = small && !hot ? null : place(whole ? this.narrow[c.number] : this.wide[c.number], false);
        const p = full ?? place([String(c.number)], true);
        if (p) {
          used.push([p.x - p.w / 2 - 6, p.y - p.h / 2, p.w + 12, p.h]);
          g.globalAlpha = quiet ? 0.28 : sky.selected !== null || sky.lens !== null ? 0.55 : hot ? 1 : 0.86;
          g.fillStyle = hot ? '#fff8ea' : '#f0cfae';
          p.lines.forEach((t, n) => title(t, p.x - p.each[n] / 2, p.y + (n - (p.lines.length - 1) / 2) * line, size, false));
          this.tags.push({ target: { chapter: c.number }, x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h });
        }
        plain();
        if (p && hot) {
          g.strokeStyle = 'rgba(240,183,159,.9)';
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(p.x - p.w / 2, p.y + p.h / 2 + 1);
          g.lineTo(p.x + p.w / 2, p.y + p.h / 2 + 1);
          g.stroke();
        }
      }
    }

    this.verseNumbers(g, used, taken, edged);
    this.edgeNumbers(g);
  }

  private verseNumbers(
    g: CanvasRenderingContext2D,
    used: Rect[],
    taken: (x: number, y: number, w: number, h: number) => boolean,
    edged: (t: string, x: number, y: number) => void,
  ): void {
    const sky = this.sky;
    const { cam, model, W, H } = sky;
    const { z } = cam.view;
    const limit = z > 0.62 ? 260 : z > 0.42 ? 60 : z > 0.28 ? 16 : 0;
    const wanted: [number, number][] = [];
    for (const i of model.byWeight) {
      const x = cam.sx(sky.x[i]);
      const y = cam.sy(sky.y[i]);
      if (x < -20 || x > W + 20 || y < 0 || y > H) continue;
      const rank = sky.labelRank(i);
      if (rank >= 3 || (rank >= 0 && limit > 0)) wanted.push([i, rank]);
    }
    wanted.sort((a, b) => b[1] - a[1]);
    const zk = clamp(z ** 0.42, 0.55, 1.7);
    let drawn = 0;
    for (const [i, rank] of wanted) {
      const strong = rank >= 3;
      if (!strong && drawn > limit) break;
      const x = cam.sx(sky.x[i]);
      const y = cam.sy(sky.y[i]);
      const withTheme = strong ? !sky.ui.choice && (z > 0.75 || sky.focus !== null) : z > 1.75;
      const r = (1 + model.weight[i] * 2.7) * zk + 6;
      const numberFont = `${strong ? 600 : 500} 13px ${TEXT}`;
      const themeFont = `400 13px ${TEXT}`;
      const { id, theme } = model.verses[i];
      g.font = numberFont;
      const w1 = this.width(g, id);
      const under = withTheme ? (theme ?? '') : '';
      g.font = themeFont;
      const w2 = under ? this.width(g, under) : 0;
      const w = Math.max(w1, w2);
      const h = under ? 34 : 17;
      const spots: [number, number, boolean][] = [
        [x + r, y, false],
        [x - r - w, y, true],
        [x - w1 / 2, y + r + 8, false],
        [x - w1 / 2, y - r - 8, false],
      ];
      let at = spots.find(([ax, ay]) => ax > 3 && ax + w < W - 3 && !taken(ax - 2, ay - 9, w + 4, h));
      if (!at) {
        if (rank < 5) continue;
        at = spots[0];
      }
      used.push([at[0] - 2, at[1] - 9, w + 4, h]);
      drawn++;
      g.globalAlpha = strong ? 1 : clamp(sky.alpha[i], 0, 1) * 0.72;
      g.font = numberFont;
      g.fillStyle = strong ? '#fff4e0' : '#ece6dd';
      edged(id, at[2] ? x - r - w1 : at[0], at[1]);
      if (under) {
        g.font = themeFont;
        g.fillStyle = '#cfc4b4';
        edged(under, at[2] ? x - r - w2 : at[0], at[1] + 17);
      }
      g.globalAlpha = 1;
    }
  }

  /** Likely verses past the edge of the window, while a line is in the hand. */
  private edgeNumbers(g: CanvasRenderingContext2D): void {
    for (const e of this.sky.edgeVerses) {
      const text = this.sky.model.verses[e.star].id;
      g.font = `600 13px ${TEXT}`;
      const w = this.width(g, text);
      const hot = this.sky.hotEdge === e.star;
      g.fillStyle = hot ? '#ece6dd' : 'rgba(33,29,25,.94)';
      g.strokeStyle = '#6b5e4c';
      g.lineWidth = 1;
      g.beginPath();
      g.roundRect(e.x - w / 2 - 12, e.y - 15, w + 24, 30, 15);
      g.fill();
      g.stroke();
      g.fillStyle = hot ? '#211d19' : '#f0b79f';
      g.fillText(text, e.x - w / 2, e.y + 1);
      g.save();
      g.translate(e.x + Math.cos(e.angle) * (w / 2 + 19), e.y + Math.sin(e.angle) * 22);
      g.rotate(e.angle);
      g.beginPath();
      g.moveTo(5, 0);
      g.lineTo(-3, -4);
      g.lineTo(-3, 4);
      g.fillStyle = '#f0b79f';
      g.fill();
      g.restore();
    }
  }
}
