import { Random } from '../core/random';
import type { Emitter } from './emitter';
import type { Field } from './fields';
import { ParticlePool } from './pool';

/**
 * Emitters, fields and a pool, stepped together:
 * 1. emitters spawn, 2. fields act in order, 3. particles move and age,
 * 4. dead particles are reclaimed.
 */
export class ParticleSystem {
  readonly pool: ParticlePool;
  readonly emitters: Emitter[] = [];
  readonly fields: Field[] = [];
  readonly random: Random;

  constructor(capacity = 8192, seed = 1) {
    this.pool = new ParticlePool(capacity);
    this.random = new Random(seed);
  }

  get count(): number {
    return this.pool.count;
  }

  addEmitter<T extends Emitter>(e: T): T {
    this.emitters.push(e);
    return e;
  }

  addField<T extends Field>(f: T): T {
    this.fields.push(f);
    return f;
  }

  removeField(f: Field): void {
    const i = this.fields.indexOf(f);
    if (i >= 0) this.fields.splice(i, 1);
  }

  step(dt: number): void {
    const p = this.pool;
    for (const e of this.emitters) e.update(p, dt, this.random);
    for (const f of this.fields) if (f.enabled !== false) f.apply(p, dt);
    const { x, y, vx, vy, age } = p;
    for (let i = 0; i < p.count; i++) {
      x[i]! += vx[i]! * dt;
      y[i]! += vy[i]! * dt;
      age[i]! += dt;
    }
    p.compact();
  }

  clear(): void {
    this.pool.clear();
  }
}
