import type { Color } from '../core/color';
import type { ParticlePool } from './pool';
import { inside, type Shape } from './shape';

/**
 * A field acts on every particle once per step, before particles move. Most
 * change velocity; some recolor or kill. All fields have public, mutable
 * parameters so games and editors can drag, turn and resize them live.
 */
export interface Field {
  /** Skipped while false. Default true. */
  enabled?: boolean;
  apply(pool: ParticlePool, dt: number): void;
}

/** The same acceleration everywhere: gravity, wind. */
export class UniformForce implements Field {
  enabled = true;
  constructor(
    public ax = 0,
    public ay = 0,
  ) {}

  apply(p: ParticlePool, dt: number): void {
    const dx = this.ax * dt;
    const dy = this.ay * dt;
    for (let i = 0; i < p.count; i++) {
      p.vx[i]! += dx;
      p.vy[i]! += dy;
    }
  }
}

/**
 * A round region that pushes particles one way: a booster, a conveyor, a
 * signpost arrow. `strength` is acceleration in units per second squared.
 * `align` (per second) also turns velocity toward the field's direction
 * while keeping speed, so streams leave pointing where the arrow points
 * instead of in a blend of old and new directions.
 */
export class DirectionalField implements Field {
  enabled = true;
  constructor(
    public x: number,
    public y: number,
    public radius: number,
    /** Push direction in radians. */
    public angle: number,
    public strength = 120,
    public align = 0,
  ) {}

  apply(p: ParticlePool, dt: number): void {
    const r2 = this.radius * this.radius;
    const cx = Math.cos(this.angle);
    const cy = Math.sin(this.angle);
    const ax = cx * this.strength * dt;
    const ay = cy * this.strength * dt;
    const t = this.align > 0 ? 1 - Math.exp(-this.align * dt) : 0;
    for (let i = 0; i < p.count; i++) {
      const dx = p.x[i]! - this.x;
      const dy = p.y[i]! - this.y;
      if (dx * dx + dy * dy > r2) continue;
      let vx = p.vx[i]! + ax;
      let vy = p.vy[i]! + ay;
      if (t > 0) {
        const speed = Math.sqrt(vx * vx + vy * vy);
        vx += (cx * speed - vx) * t;
        vy += (cy * speed - vy) * t;
        const turned = Math.sqrt(vx * vx + vy * vy);
        if (turned > 1e-6) {
          vx *= speed / turned;
          vy *= speed / turned;
        }
      }
      p.vx[i] = vx;
      p.vy[i] = vy;
    }
  }
}

/**
 * Pull toward a point (positive strength) or push away (negative), inside a
 * radius. Force falls off linearly to zero at the edge, so streams bend
 * smoothly instead of kinking at the boundary.
 */
export class PointForce implements Field {
  enabled = true;
  constructor(
    public x: number,
    public y: number,
    public radius: number,
    public strength = 200,
    /** Inside this distance the force is held constant, so particles do not fling out of the center. */
    public core = 1,
  ) {}

  apply(p: ParticlePool, dt: number): void {
    const r = this.radius;
    const r2 = r * r;
    for (let i = 0; i < p.count; i++) {
      const dx = this.x - p.x[i]!;
      const dy = this.y - p.y[i]!;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      const d = Math.max(Math.sqrt(d2), this.core);
      const k = (this.strength * (1 - d / r) * dt) / d;
      p.vx[i]! += dx * k;
      p.vy[i]! += dy * k;
    }
  }
}

/** Swirl around a point. Positive strength turns clockwise on screen (y down). */
export class Vortex implements Field {
  enabled = true;
  constructor(
    public x: number,
    public y: number,
    public radius: number,
    public strength = 120,
  ) {}

  apply(p: ParticlePool, dt: number): void {
    const r = this.radius;
    const r2 = r * r;
    for (let i = 0; i < p.count; i++) {
      const dx = p.x[i]! - this.x;
      const dy = p.y[i]! - this.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2 || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const k = (this.strength * (1 - d / r) * dt) / d;
      p.vx[i]! -= dy * k;
      p.vy[i]! += dx * k;
    }
  }
}

/** Velocity decays by `k` per second (air resistance). */
export class Drag implements Field {
  enabled = true;
  constructor(public k = 0.5) {}

  apply(p: ParticlePool, dt: number): void {
    const f = Math.exp(-this.k * dt);
    for (let i = 0; i < p.count; i++) {
      p.vx[i]! *= f;
      p.vy[i]! *= f;
    }
  }
}

/**
 * Speed relaxes toward a cruising speed while direction is kept. Keeps a
 * stream coherent: forces steer it without speeding it up or stalling it.
 */
export class Cruise implements Field {
  enabled = true;
  constructor(
    public speed = 30,
    /** How fast speed converges, per second. */
    public rate = 2,
  ) {}

  apply(p: ParticlePool, dt: number): void {
    const t = 1 - Math.exp(-this.rate * dt);
    for (let i = 0; i < p.count; i++) {
      const vx = p.vx[i]!;
      const vy = p.vy[i]!;
      const s = Math.sqrt(vx * vx + vy * vy);
      if (s < 1e-6) continue;
      const k = 1 + ((this.speed - s) / s) * t;
      p.vx[i] = vx * k;
      p.vy[i] = vy * k;
    }
  }
}

export type BoundsMode = 'kill' | 'bounce' | 'wrap';

/** What happens at the edges of a rectangle: particles leaving it die, bounce or wrap. */
export class Bounds implements Field {
  enabled = true;
  constructor(
    public x0: number,
    public y0: number,
    public x1: number,
    public y1: number,
    public mode: BoundsMode = 'kill',
  ) {}

  apply(p: ParticlePool, dt: number): void {
    const { x0, y0, x1, y1 } = this;
    const w = x1 - x0;
    const h = y1 - y0;
    for (let i = 0; i < p.count; i++) {
      // Test where the particle will be after this step's move.
      const nx = p.x[i]! + p.vx[i]! * dt;
      const ny = p.y[i]! + p.vy[i]! * dt;
      if (nx >= x0 && nx < x1 && ny >= y0 && ny < y1) continue;
      if (this.mode === 'kill') p.kill(i);
      else if (this.mode === 'bounce') {
        if (nx < x0 || nx >= x1) p.vx[i] = -p.vx[i]!;
        if (ny < y0 || ny >= y1) p.vy[i] = -p.vy[i]!;
      } else {
        p.x[i] = x0 + ((((p.x[i]! - x0) % w) + w) % w);
        p.y[i] = y0 + ((((p.y[i]! - y0) % h) + h) % h);
      }
    }
  }
}

/**
 * Calls `fn` for every live particle inside a shape: the building block for
 * triggers, pickups and game rules that react to particles.
 */
export class Zone implements Field {
  enabled = true;
  constructor(
    public shape: Shape,
    public fn: (pool: ParticlePool, i: number) => void,
  ) {}

  apply(p: ParticlePool): void {
    const s = this.shape;
    for (let i = 0; i < p.count; i++) if (p.alive(i) && inside(s, p.x[i]!, p.y[i]!)) this.fn(p, i);
  }
}

/** Particles passing through take a new color and tag: a filter or a dye. */
export class Recolor extends Zone {
  constructor(shape: Shape, color: Color, tag?: number) {
    super(shape, (p, i) => {
      p.color[i] = color;
      if (tag !== undefined) p.tag[i] = tag;
    });
  }
}

/**
 * Absorbs particles that enter a shape (optionally only ones `accept` likes)
 * and counts them. `absorbed` keeps a running total; `taken` is this step's.
 */
export class Sink implements Field {
  enabled = true;
  absorbed = 0;
  taken = 0;
  constructor(
    public shape: Shape,
    public accept?: (pool: ParticlePool, i: number) => boolean,
  ) {}

  apply(p: ParticlePool): void {
    this.taken = 0;
    const s = this.shape;
    for (let i = 0; i < p.count; i++) {
      if (!p.alive(i) || !inside(s, p.x[i]!, p.y[i]!)) continue;
      if (this.accept && !this.accept(p, i)) continue;
      p.kill(i);
      this.taken++;
    }
    this.absorbed += this.taken;
  }
}
