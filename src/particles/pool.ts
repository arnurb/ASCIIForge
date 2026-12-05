import type { Color } from '../core/color';

/**
 * Particle storage as parallel typed arrays (structure of arrays): no object
 * per particle, no garbage, and tight loops that handle many thousands of
 * particles per step. Live particles are always packed in [0, count).
 *
 * Fields and game code may kill particles in the middle of a step with kill();
 * the slots are reclaimed by compact(), which ParticleSystem.step() runs once
 * at the end of every step. Use alive(i) to skip particles killed earlier in
 * the same step.
 */
export class ParticlePool {
  readonly capacity: number;
  count = 0;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  /** Seconds lived. */
  readonly age: Float32Array;
  /** Seconds to live; a particle is dead once age >= life. */
  readonly life: Float32Array;
  /** Packed RGBA color, used by renderers. */
  readonly color: Uint32Array;
  /** A small number for game use: a color class, a team, which emitter spawned it. */
  readonly tag: Uint8Array;
  /** Spawns refused because the pool was full, for tuning capacity. */
  dropped = 0;

  constructor(capacity = 8192) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.color = new Uint32Array(capacity);
    this.tag = new Uint8Array(capacity);
  }

  /** Add a particle. Returns its index, or -1 when the pool is full. */
  spawn(x: number, y: number, vx: number, vy: number, life: number, color: Color, tag = 0): number {
    if (this.count >= this.capacity) {
      this.dropped++;
      return -1;
    }
    const i = this.count++;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.age[i] = 0;
    this.life[i] = life;
    this.color[i] = color;
    this.tag[i] = tag;
    return i;
  }

  alive(i: number): boolean {
    return this.age[i]! < this.life[i]!;
  }

  kill(i: number): void {
    this.life[i] = -1;
  }

  /** Move live particles down over dead ones. Order is not kept. */
  compact(): void {
    let n = this.count;
    let i = 0;
    while (i < n) {
      if (this.age[i]! < this.life[i]!) {
        i++;
        continue;
      }
      n--;
      if (i !== n) this.copy(n, i);
    }
    this.count = n;
  }

  clear(): void {
    this.count = 0;
  }

  private copy(from: number, to: number): void {
    this.x[to] = this.x[from]!;
    this.y[to] = this.y[from]!;
    this.vx[to] = this.vx[from]!;
    this.vy[to] = this.vy[from]!;
    this.age[to] = this.age[from]!;
    this.life[to] = this.life[from]!;
    this.color[to] = this.color[from]!;
    this.tag[to] = this.tag[from]!;
  }
}
