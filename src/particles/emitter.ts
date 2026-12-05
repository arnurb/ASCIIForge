import type { Color } from '../core/color';
import type { Random } from '../core/random';
import type { ParticlePool } from './pool';

export interface EmitterOptions {
  x?: number;
  y?: number;
  /** Direction of travel in radians; 0 is +x, PI/2 is +y (down). */
  angle?: number;
  /** Half-width of the cone in radians. Default 0.1. */
  spread?: number;
  /** World units per second. Default 30. */
  speed?: number;
  /** Speed varies by up to this fraction either way. Default 0.1. */
  speedJitter?: number;
  /** Particles per second. Default 200. */
  rate?: number;
  /** Seconds each particle lives. Default 5. */
  life?: number;
  /** Life varies by up to this fraction either way. Default 0.1. */
  lifeJitter?: number;
  /** Spawn positions spread across a line this wide, across the direction of travel. Default 0. */
  width?: number;
  color?: Color;
  tag?: number;
}

/**
 * A stream of particles: a point (or a short line) shooting a cone. Spawns are
 * spread evenly through each step and moved forward by how far into the step
 * they were born, so a fast stream stays smooth instead of leaving in clumps.
 */
export class Emitter {
  x: number;
  y: number;
  angle: number;
  spread: number;
  speed: number;
  speedJitter: number;
  rate: number;
  life: number;
  lifeJitter: number;
  width: number;
  color: Color;
  tag: number;
  active = true;
  private carry = 0;

  constructor(options: EmitterOptions = {}) {
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.angle = options.angle ?? 0;
    this.spread = options.spread ?? 0.1;
    this.speed = options.speed ?? 30;
    this.speedJitter = options.speedJitter ?? 0.1;
    this.rate = options.rate ?? 200;
    this.life = options.life ?? 5;
    this.lifeJitter = options.lifeJitter ?? 0.1;
    this.width = options.width ?? 0;
    this.color = options.color ?? 0xffffffff;
    this.tag = options.tag ?? 0;
  }

  /** Spawn this step's share of particles. */
  update(pool: ParticlePool, dt: number, random: Random): void {
    if (!this.active) return;
    this.carry += this.rate * dt;
    const n = Math.floor(this.carry);
    this.carry -= n;
    for (let k = 0; k < n; k++) this.emit(pool, random, ((k + random.next()) / n) * dt);
  }

  /** Spawn n particles at once. */
  burst(pool: ParticlePool, n: number, random: Random): void {
    for (let k = 0; k < n; k++) this.emit(pool, random, 0);
  }

  private emit(pool: ParticlePool, random: Random, head: number): void {
    const a = this.angle + random.range(-this.spread, this.spread);
    const v = this.speed * (1 + random.range(-this.speedJitter, this.speedJitter));
    const life = this.life * (1 + random.range(-this.lifeJitter, this.lifeJitter));
    const vx = Math.cos(a) * v;
    const vy = Math.sin(a) * v;
    const off = this.width > 0 ? random.range(-this.width / 2, this.width / 2) : 0;
    const x = this.x - Math.sin(this.angle) * off + vx * head;
    const y = this.y + Math.cos(this.angle) * off + vy * head;
    const i = pool.spawn(x, y, vx, vy, life, this.color, this.tag);
    if (i >= 0) pool.age[i] = head;
  }
}
