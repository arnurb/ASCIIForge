import type { CellBuffer } from '../render/cell-buffer';
import { rgb } from '../core/color';
import { Ramp } from '../assets/ramp';
import type { ParticlePool } from './pool';

export interface ParticleRenderOptions {
  /** World units per column. Default 1. */
  unitsPerCol?: number;
  /** World units per row. Default 2: square units, since a cell is about twice as tall as wide. */
  unitsPerRow?: number;
  /** Glyphs from sparse to dense. Default '.:-=+*#%@'. */
  glyphs?: string;
  /**
   * Line glyphs for flow direction, for angles 0, 45, 90 and 135 degrees
   * (y down). Cells below `streakLevel` show which way their particles move.
   * Default '-\|/'. Empty turns streaks off.
   */
  streaks?: string;
  /** Density level (0..1) below which streak glyphs are used. Default 0.5. */
  streakLevel?: number;
  /** Particles in a cell for full density and brightness. Default 12. */
  full?: number;
  /** Cells with less than this many (after trails) stay empty. Default 0.5. */
  threshold?: number;
  /** 0..1: how much of last frame's density lingers, for glowing trails. Default 0. */
  trail?: number;
  /** Brightness of the sparsest cell, 0..1. Default 0.4. */
  minBrightness?: number;
}

/**
 * Draws particles as ASCII by binning them into cells. Each cell's glyph
 * comes from how many particles it holds (a density ramp) or, when sparse,
 * from the direction they move (a streak glyph); its color is the average
 * particle color, brighter where denser. Cost is one pass over the particles
 * plus one over the cells, whatever the particle count.
 */
export class ParticleRenderer {
  readonly cols: number;
  readonly rows: number;
  private readonly n: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly r: Float32Array;
  private readonly g: Float32Array;
  private readonly b: Float32Array;
  private readonly ramp: Ramp;
  private readonly streakCodes: number[];
  private readonly o: Required<Omit<ParticleRenderOptions, 'glyphs' | 'streaks'>>;

  constructor(cols: number, rows: number, options: ParticleRenderOptions = {}) {
    this.cols = cols;
    this.rows = rows;
    const size = cols * rows;
    this.n = new Float32Array(size);
    this.vx = new Float32Array(size);
    this.vy = new Float32Array(size);
    this.r = new Float32Array(size);
    this.g = new Float32Array(size);
    this.b = new Float32Array(size);
    this.ramp = new Ramp(options.glyphs ?? '.:-=+*#%@');
    this.streakCodes = [...(options.streaks ?? '-\\|/')].map((c) => c.codePointAt(0)!);
    this.o = {
      unitsPerCol: options.unitsPerCol ?? 1,
      unitsPerRow: options.unitsPerRow ?? 2,
      streakLevel: options.streakLevel ?? 0.5,
      full: options.full ?? 12,
      threshold: options.threshold ?? 0.5,
      trail: options.trail ?? 0,
      minBrightness: options.minBrightness ?? 0.4,
    };
  }

  /** Particles (after trails) binned into a cell on the last render. */
  density(col: number, row: number): number {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return 0;
    return this.n[row * this.cols + col]!;
  }

  /** Forget trails. */
  reset(): void {
    this.n.fill(0);
    this.vx.fill(0);
    this.vy.fill(0);
    this.r.fill(0);
    this.g.fill(0);
    this.b.fill(0);
  }

  /** Bin the pool into cells and draw them into `buffer` at (left, top). */
  render(buffer: CellBuffer, pool: ParticlePool, left = 0, top = 0): void {
    const { cols, rows, n, vx, vy, r, g, b, o } = this;
    if (o.trail > 0) {
      const t = o.trail;
      for (let i = 0; i < n.length; i++) {
        n[i]! *= t;
        vx[i]! *= t;
        vy[i]! *= t;
        r[i]! *= t;
        g[i]! *= t;
        b[i]! *= t;
      }
    } else this.reset();

    const sx = 1 / o.unitsPerCol;
    const sy = 1 / o.unitsPerRow;
    for (let i = 0; i < pool.count; i++) {
      const c = Math.floor(pool.x[i]! * sx);
      const rw = Math.floor(pool.y[i]! * sy);
      if (c < 0 || rw < 0 || c >= cols || rw >= rows) continue;
      const k = rw * cols + c;
      const col = pool.color[i]!;
      n[k]! += 1;
      vx[k]! += pool.vx[i]!;
      vy[k]! += pool.vy[i]!;
      r[k]! += col >>> 24;
      g[k]! += (col >>> 16) & 255;
      b[k]! += (col >>> 8) & 255;
    }

    const streaks = this.streakCodes.length === 4;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const k = row * cols + col;
        const count = n[k]!;
        if (count < o.threshold) continue;
        const level = Math.min(1, count / o.full);
        let code: number;
        if (streaks && level < o.streakLevel && (vx[k] !== 0 || vy[k] !== 0)) {
          // Fold the angle into [0, PI) and pick the nearest of four line glyphs.
          let a = Math.atan2(vy[k]!, vx[k]!);
          if (a < 0) a += Math.PI;
          code = this.streakCodes[Math.round(a / (Math.PI / 4)) % 4]!;
        } else code = this.ramp.at(level);
        const bright = (o.minBrightness + (1 - o.minBrightness) * level) / count;
        buffer.set(
          left + col,
          top + row,
          code,
          rgb(Math.min(255, r[k]! * bright), Math.min(255, g[k]! * bright), Math.min(255, b[k]! * bright)),
        );
      }
    }
  }
}
