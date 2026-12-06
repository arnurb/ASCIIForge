import { type Color, rgb } from '../core/color';
import type { CellBuffer } from '../render/cell-buffer';

/**
 * 2D lighting on the cell grid. Lights add colored energy into a LightMap
 * (one RGB float per cell); games then read brightness to pick glyphs from a
 * ramp and tint colors by the light that reaches each cell. Lights can be
 * blocked by an occluder so walls cast shadows.
 *
 * Coordinates are cells (floats, x 12.5 is the middle of column 12). Cells are
 * about twice as tall as wide, so distances count one row as `aspect` columns
 * and a light's pool looks round on screen.
 */
export interface Light {
  x: number;
  y: number;
  color: Color;
  /** Reach in columns. Light fades smoothly to nothing at this distance. */
  radius: number;
  /** Brightness multiplier at the centre. Default 1. */
  intensity?: number;
  /** 0..1: how much the light flickers like a flame. Default 0. */
  flicker?: number;
  /** Phase for flicker, so torches do not pulse in step. Default 0. */
  seed?: number;
  /** Off lights add nothing. Default true. */
  on?: boolean;
}

/** True where a cell blocks light (a wall). Walls themselves are lit on the faces a light can see. */
export type Occluder = (cx: number, cy: number) => boolean;

export interface LightMapOptions {
  /** Cell height over cell width. Default 2. */
  aspect?: number;
}

/** Smooth value noise in [0, 1] for flicker: cheap and deterministic. */
function noise1(t: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const h = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

/**
 * A flame's brightness multiplier at time `t` seconds: around 1, dipping by up
 * to `amount`. Two octaves of noise give slow sways and quick sputters.
 */
export function flicker(t: number, amount: number, seed = 0): number {
  if (amount <= 0) return 1;
  const n = 0.65 * noise1(t * 6 + seed * 17.3) + 0.35 * noise1(t * 17 + seed * 5.1);
  return 1 - amount * n;
}

/** Falloff for distance d of reach r: 1 at the centre, 0 at r, with a smooth tail. */
export function falloff(d: number, r: number): number {
  if (d >= r) return 0;
  const q = 1 - (d * d) / (r * r);
  return q * q;
}

/**
 * True when a straight line from (ox, oy) reaches cell (cx, cy) without
 * passing through another opaque cell. Walks the grid with DDA. The target
 * cell may itself be opaque (a lit wall face).
 */
export function reaches(opaque: Occluder, ox: number, oy: number, cx: number, cy: number): boolean {
  const tx = cx + 0.5;
  const ty = cy + 0.5;
  const dx = tx - ox;
  const dy = ty - oy;
  let x = Math.floor(ox);
  let y = Math.floor(oy);
  if (x === cx && y === cy) return true;
  const sx = dx < 0 ? -1 : 1;
  const sy = dy < 0 ? -1 : 1;
  const ddx = dx === 0 ? Infinity : Math.abs(1 / dx);
  const ddy = dy === 0 ? Infinity : Math.abs(1 / dy);
  let tMaxX = dx === 0 ? Infinity : (dx < 0 ? ox - x : x + 1 - ox) * ddx;
  let tMaxY = dy === 0 ? Infinity : (dy < 0 ? oy - y : y + 1 - oy) * ddy;
  for (let i = 0; i < 1024; i++) {
    if (tMaxX < tMaxY) {
      tMaxX += ddx;
      x += sx;
    } else {
      tMaxY += ddy;
      y += sy;
    }
    if (x === cx && y === cy) return true;
    if (opaque(x, y)) return false;
  }
  return false;
}

/** Accumulated light per cell, in linear RGB where 1 is full brightness. */
export class LightMap {
  readonly cols: number;
  readonly rows: number;
  readonly aspect: number;
  readonly r: Float32Array;
  readonly g: Float32Array;
  readonly b: Float32Array;

  constructor(cols: number, rows: number, options: LightMapOptions = {}) {
    this.cols = cols;
    this.rows = rows;
    this.aspect = options.aspect ?? 2;
    const n = cols * rows;
    this.r = new Float32Array(n);
    this.g = new Float32Array(n);
    this.b = new Float32Array(n);
  }

  /** Reset every cell to the ambient color (default black). */
  clear(ambient: Color = 0): void {
    this.r.fill(((ambient >>> 24) & 255) / 255);
    this.g.fill(((ambient >>> 16) & 255) / 255);
    this.b.fill(((ambient >>> 8) & 255) / 255);
  }

  /**
   * Add one light. With an occluder, cells the light cannot see stay as they
   * were, so walls throw shadows. `time` drives flicker. Colors add, so a red
   * and a blue light overlap in magenta and three primaries make white.
   */
  add(light: Light, opaque?: Occluder, time = 0): void {
    if (light.on === false) return;
    const power = (light.intensity ?? 1) * flicker(time, light.flicker ?? 0, light.seed ?? 0);
    if (power <= 0) return;
    const lr = (((light.color >>> 24) & 255) / 255) * power;
    const lg = (((light.color >>> 16) & 255) / 255) * power;
    const lb = (((light.color >>> 8) & 255) / 255) * power;
    const rad = light.radius;
    const x0 = Math.max(0, Math.floor(light.x - rad));
    const x1 = Math.min(this.cols - 1, Math.floor(light.x + rad));
    const y0 = Math.max(0, Math.floor(light.y - rad / this.aspect));
    const y1 = Math.min(this.rows - 1, Math.floor(light.y + rad / this.aspect));
    const blocked = opaque ? opaque(Math.floor(light.x), Math.floor(light.y)) : false;
    for (let cy = y0; cy <= y1; cy++) {
      const dy = (cy + 0.5 - light.y) * this.aspect;
      for (let cx = x0; cx <= x1; cx++) {
        const dx = cx + 0.5 - light.x;
        const k = falloff(Math.hypot(dx, dy), rad);
        if (k <= 0) continue;
        if (opaque && !blocked && !reaches(opaque, light.x, light.y, cx, cy)) continue;
        const i = cy * this.cols + cx;
        this.r[i]! += lr * k;
        this.g[i]! += lg * k;
        this.b[i]! += lb * k;
      }
    }
  }

  /** Add many lights. */
  addAll(lights: readonly Light[], opaque?: Occluder, time = 0): void {
    for (const l of lights) this.add(l, opaque, time);
  }

  /** Perceived brightness of a cell, 0..1 (clamped). */
  luminance(cx: number, cy: number): number {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return 0;
    const i = cy * this.cols + cx;
    return Math.min(1, 0.299 * this.r[i]! + 0.587 * this.g[i]! + 0.114 * this.b[i]!);
  }

  /** Strongest channel of a cell, 0..1: better than luminance for picking glyphs under saturated colored light. */
  level(cx: number, cy: number): number {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return 0;
    const i = cy * this.cols + cx;
    return Math.min(1, Math.max(this.r[i]!, this.g[i]!, this.b[i]!));
  }

  /** A surface color as lit at a cell: each channel scaled by the light there (over-bright light saturates). */
  tint(base: Color, cx: number, cy: number): Color {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return (base & 255) >>> 0;
    const i = cy * this.cols + cx;
    const ch = (v: number, l: number) => Math.min(255, Math.round(v * l));
    return rgb(ch((base >>> 24) & 255, this.r[i]!), ch((base >>> 16) & 255, this.g[i]!), ch((base >>> 8) & 255, this.b[i]!), base & 255);
  }

  /** The light itself at a cell as a color, normalised so its strongest channel is full. */
  hue(cx: number, cy: number): Color {
    const i = cy * this.cols + cx;
    const m = Math.max(this.r[i]!, this.g[i]!, this.b[i]!, 1e-6);
    return rgb(Math.round((this.r[i]! / m) * 255), Math.round((this.g[i]! / m) * 255), Math.round((this.b[i]! / m) * 255));
  }

  /**
   * Tint every cell of a buffer by the light on it, foreground and opaque
   * backgrounds alike. Draw the scene fully lit, then call this once.
   * Cells listed by `skip` (HUD rows, for instance) are left alone.
   */
  shade(buffer: CellBuffer, skip?: (cx: number, cy: number) => boolean): void {
    const cols = Math.min(this.cols, buffer.cols);
    const rows = Math.min(this.rows, buffer.rows);
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        if (skip?.(cx, cy)) continue;
        const i = cy * buffer.cols + cx;
        buffer.fg[i] = this.tint(buffer.fg[i]!, cx, cy);
        const bg = buffer.bg[i]!;
        if ((bg & 255) !== 0) buffer.bg[i] = this.tint(bg, cx, cy);
      }
    }
  }
}

/**
 * Field of view: 1 for every cell within `radius` columns of (ox, oy) that a
 * straight line reaches without passing a wall, 0 elsewhere. Used for line of
 * sight, fog of war and seeing what a lamp lights. Pass `out` to reuse it.
 */
export function fieldOfView(
  opaque: Occluder,
  ox: number,
  oy: number,
  radius: number,
  cols: number,
  rows: number,
  aspect = 2,
  out = new Uint8Array(cols * rows),
): Uint8Array {
  out.fill(0);
  const x0 = Math.max(0, Math.floor(ox - radius));
  const x1 = Math.min(cols - 1, Math.floor(ox + radius));
  const y0 = Math.max(0, Math.floor(oy - radius / aspect));
  const y1 = Math.min(rows - 1, Math.floor(oy + radius / aspect));
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      if (Math.hypot(cx + 0.5 - ox, (cy + 0.5 - oy) * aspect) > radius) continue;
      if (reaches(opaque, ox, oy, cx, cy)) out[cy * cols + cx] = 1;
    }
  }
  return out;
}
