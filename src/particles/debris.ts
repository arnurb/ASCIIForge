import type { CellBuffer } from '../render/cell-buffer';
import type { Color } from '../core/color';
import type { Random } from '../core/random';

/** One flying character. */
export interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds left. */
  life: number;
  /** Seconds it started with. */
  max: number;
  ch: string;
}

export interface BurstOptions {
  /** Bits to spawn. Default 6. */
  count?: number;
  /** Top speed in units per second. Default 12. */
  speed?: number;
  /** Seconds each bit lives, before jitter. Default 0.5. */
  life?: number;
  /** Characters to pick from. Default ".'`,*". */
  glyphs?: string;
  /** Extra velocity added to every bit, e.g. the thing that broke. */
  vx?: number;
  vy?: number;
}

/**
 * Character debris: bursts of glyphs that fly, fall and fade. Used for
 * explosions and broken bricks. Positions are in whatever units the game uses;
 * draw() takes a y scale to turn them into rows.
 */
export class Debris {
  readonly bits: Bit[] = [];
  /** Downward acceleration in units per second squared. */
  gravity = 0;

  burst(x: number, y: number, random: Random, options: BurstOptions = {}): void {
    const { count = 6, speed = 12, life = 0.5, glyphs = ".'`,*", vx = 0, vy = 0 } = options;
    for (let i = 0; i < count; i++) {
      const a = random.range(0, Math.PI * 2);
      const v = random.range(speed * 0.3, speed);
      const l = life * random.range(0.6, 1.2);
      this.bits.push({ x, y, vx: vx + Math.cos(a) * v, vy: vy + Math.sin(a) * v, life: l, max: l, ch: random.pick([...glyphs]) });
    }
  }

  step(dt: number): void {
    let n = 0;
    for (const b of this.bits) {
      b.life -= dt;
      if (b.life <= 0) continue;
      b.vy += this.gravity * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      this.bits[n++] = b;
    }
    this.bits.length = n;
  }

  /**
   * Draw every bit. `fade` runs from brightest to dimmest and is indexed by age.
   * `yScale` turns y units into rows (0.5 for half-row physics).
   */
  draw(buffer: CellBuffer, fade: readonly Color[], yScale = 1): void {
    for (const b of this.bits) {
      const age = 1 - b.life / b.max;
      const fg = fade[Math.min(fade.length - 1, Math.floor(age * fade.length))]!;
      buffer.set(Math.floor(b.x), Math.floor(b.y * yScale), b.ch, fg);
    }
  }

  clear(): void {
    this.bits.length = 0;
  }
}
