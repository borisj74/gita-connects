import { clamp, screenX, screenY, worldX, worldY, type View } from './hit.js';
import { approach, ease, mix } from './physics.js';

/** A rectangle by its middle and size. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const CLOSEST = 3.2;
const CLOSEST_FLIGHT = 3;
/** How far past the last star the view may go. */
const MARGIN = 300;

/** Where the reader is looking: panning, zooming, and flights from place to place. */
export class Camera {
  readonly view: View = { x: 0, y: 0, z: 0.3, cx: 0, cy: 0 };
  /** The furthest out it goes. */
  min = 0.1;
  /** Everything there is to see. */
  box: Box = { x: 0, y: 0, w: 3100, h: 2000 };
  private flight: { t: number; ms: number; a: Box3; b: Box3; dip: number } | null = null;
  private glide: { x: number; y: number } | null = null;

  get flying(): boolean {
    return this.flight !== null;
  }

  stop(): void {
    this.flight = null;
    this.glide = null;
  }

  sx = (x: number) => screenX(this.view, x);
  sy = (y: number) => screenY(this.view, y);
  wx = (px: number) => worldX(this.view, px);
  wy = (py: number) => worldY(this.view, py);

  private inX = (v: number) => clamp(v, this.box.x - this.box.w / 2 - MARGIN, this.box.x + this.box.w / 2 + MARGIN);
  private inY = (v: number) => clamp(v, this.box.y - this.box.h / 2 - MARGIN, this.box.y + this.box.h / 2 + MARGIN);

  fly(x: number, y: number, zoom: number, instant: boolean, ms?: number): void {
    const z = clamp(zoom, this.min, CLOSEST_FLIGHT);
    const { view } = this;
    this.glide = null;
    if (instant || ms === 0) {
      this.flight = null;
      Object.assign(view, { x, y, z });
      return;
    }
    const d = Math.hypot(x - view.x, y - view.y) * Math.min(view.z, z);
    this.flight = {
      t: 0,
      ms: ms ?? clamp(420 + d * 0.45, 520, 1500),
      a: { x: view.x, y: view.y, z: view.z },
      b: { x, y, z },
      // A long flight rises a little on the way, so the reader sees where they pass.
      dip: clamp(d / 2600, 0, 0.5),
    };
  }

  /** Move by a distance on the screen. */
  pan(dx: number, dy: number): void {
    this.view.x = this.inX(this.view.x - dx / this.view.z);
    this.view.y = this.inY(this.view.y - dy / this.view.z);
  }

  /** Zoom, keeping what is under this point under it. */
  zoomAt(px: number, py: number, by: number): void {
    const { view } = this;
    const x = this.wx(px);
    const y = this.wy(py);
    view.z = clamp(view.z * by, this.min, CLOSEST);
    view.x = this.inX(x - (px - view.cx) / view.z);
    view.y = this.inY(y - (py - view.cy) / view.z);
  }

  /** Keep going after the hand lets go, in pixels per frame. */
  coast(x: number, y: number): void {
    this.glide = { x, y };
  }

  /** Move on by `dt` milliseconds, with the view's middle easing to `aim`. Returns whether it moved. */
  step(dt: number, aim: { x: number; y: number }, instant: boolean): boolean {
    const { view } = this;
    const frames = dt / 16.67;
    let moved = false;
    const ax = aim.x - view.cx;
    const ay = aim.y - view.cy;
    if (Math.abs(ax) + Math.abs(ay) > 0.3 && !instant) {
      const k = approach(0.16, frames);
      view.cx += ax * k;
      view.cy += ay * k;
      moved = true;
    } else if (ax || ay) {
      view.cx = aim.x;
      view.cy = aim.y;
      moved = true;
    }
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / f.ms);
      const u = ease(f.t);
      view.x = mix(f.a.x, f.b.x, u);
      view.y = mix(f.a.y, f.b.y, u);
      const z = Math.exp(mix(Math.log(f.a.z), Math.log(f.b.z), u));
      view.z = Math.max(this.min, z * (1 - f.dip * Math.sin(Math.PI * u) ** 2));
      if (f.t >= 1) this.flight = null;
      moved = true;
    }
    if (this.glide) {
      this.pan(this.glide.x * frames, this.glide.y * frames);
      const k = 0.94 ** frames;
      this.glide.x *= k;
      this.glide.y *= k;
      if (Math.hypot(this.glide.x, this.glide.y) < 0.15) this.glide = null;
      moved = true;
    }
    return moved;
  }
}

interface Box3 {
  x: number;
  y: number;
  z: number;
}
