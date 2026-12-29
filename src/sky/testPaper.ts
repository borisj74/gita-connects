/** For tests: a drawing surface that draws nothing and measures text about as wide as the real fonts. */
export function paper(count?: (method: string, args: unknown[], state: Record<string, unknown>) => void): CanvasRenderingContext2D {
  const kept: Record<string, unknown> = { font: '10px x' };
  const answers: Record<string, unknown> = {
    measureText: (text: string) => {
      const size = Number(/([\d.]+)px/.exec(String(kept.font))![1]);
      const wide = /[A-Z]/.test(text) ? 0.62 : 0.6;
      return {
        width: [...text].reduce((w, c) => w + (c === '\u200a' ? 0.1 : c === '.' || c === ' ' ? 0.28 : wide) * size, 0),
        actualBoundingBoxDescent: size * 0.35,
      };
    },
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
  };
  return new Proxy(kept, {
    get: (_, key: string) => answers[key] ?? (key in kept ? kept[key] : (...args: unknown[]) => count?.(key, args, kept)),
    set: (_, key: string, value) => {
      kept[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}
