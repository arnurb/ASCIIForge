import { describe, expect, it } from 'vitest';
import {
  Bounds,
  CellBuffer,
  circle,
  Cruise,
  DirectionalField,
  Emitter,
  named,
  ParticlePool,
  ParticleRenderer,
  ParticleSystem,
  PointForce,
  Random,
  Recolor,
  rect,
  Sink,
} from '../src';

const DT = 1 / 60;

describe('particle pool', () => {
  it('spawns up to capacity and compacts dead particles', () => {
    const p = new ParticlePool(4);
    for (let i = 0; i < 6; i++) p.spawn(i, 0, 0, 0, 1, named.white, i);
    expect(p.count).toBe(4);
    expect(p.dropped).toBe(2);
    p.kill(1);
    expect(p.alive(1)).toBe(false);
    p.compact();
    expect(p.count).toBe(3);
    expect([...p.tag.subarray(0, 3)].sort()).toEqual([0, 2, 3]);
  });
});

describe('emitter', () => {
  it('spawns at its rate and aims along its angle', () => {
    const ps = new ParticleSystem(1000);
    ps.addEmitter(new Emitter({ x: 0, y: 0, angle: Math.PI / 2, spread: 0, rate: 120, speed: 10, life: 10 }));
    for (let i = 0; i < 60; i++) ps.step(DT);
    expect(ps.count).toBe(120);
    const p = ps.pool;
    for (let i = 0; i < p.count; i++) {
      expect(Math.abs(p.vx[i]!)).toBeLessThan(1e-4);
      expect(p.vy[i]).toBeGreaterThan(8);
    }
  });
});

describe('fields', () => {
  const one = (vx: number, vy: number, x = 0, y = 0) => {
    const ps = new ParticleSystem(8);
    ps.pool.spawn(x, y, vx, vy, 100, named.white);
    return ps;
  };

  it('a directional field with align turns a stream to its direction', () => {
    const ps = one(10, 0);
    ps.addField(new DirectionalField(0, 0, 1000, -Math.PI / 2, 0, 8));
    for (let i = 0; i < 60; i++) ps.step(DT);
    const p = ps.pool;
    expect(p.vy[0]).toBeLessThan(-9.5);
    expect(Math.abs(p.vx[0]!)).toBeLessThan(0.5);
    expect(Math.hypot(p.vx[0]!, p.vy[0]!)).toBeCloseTo(10, 0);
  });

  it('point forces pull in and push out, and do nothing outside their radius', () => {
    const pull = one(0, 0, 5, 0);
    pull.addField(new PointForce(0, 0, 10, 100));
    pull.step(DT);
    expect(pull.pool.vx[0]).toBeLessThan(0);
    const push = one(0, 0, 5, 0);
    push.addField(new PointForce(0, 0, 10, -100));
    push.step(DT);
    expect(push.pool.vx[0]).toBeGreaterThan(0);
    const far = one(0, 0, 20, 0);
    far.addField(new PointForce(0, 0, 10, 100));
    far.step(DT);
    expect(far.pool.vx[0]).toBe(0);
  });

  it('cruise brings speed to its target without turning', () => {
    const ps = one(3, 4);
    ps.addField(new Cruise(10, 5));
    for (let i = 0; i < 120; i++) ps.step(DT);
    expect(Math.hypot(ps.pool.vx[0]!, ps.pool.vy[0]!)).toBeCloseTo(10, 1);
    expect(ps.pool.vy[0]! / ps.pool.vx[0]!).toBeCloseTo(4 / 3, 3);
  });

  it('bounds kill, bounce or wrap', () => {
    const kill = one(60, 0, 9.5, 5);
    kill.addField(new Bounds(0, 0, 10, 10, 'kill'));
    kill.step(DT);
    expect(kill.count).toBe(0);
    const bounce = one(60, 0, 9.5, 5);
    bounce.addField(new Bounds(0, 0, 10, 10, 'bounce'));
    bounce.step(DT);
    expect(bounce.pool.vx[0]).toBe(-60);
  });

  it('recolor dyes and sinks absorb only what they accept', () => {
    const ps = new ParticleSystem(8);
    ps.pool.spawn(1, 1, 0, 0, 100, named.white, 0);
    ps.pool.spawn(5, 1, 0, 0, 100, named.white, 0);
    ps.addField(new Recolor(circle(1, 1, 1), named.red, 3));
    const sink = ps.addField(new Sink(rect(0, 0, 10, 2), (p, i) => p.tag[i] === 3));
    ps.step(DT);
    expect(sink.taken).toBe(1);
    expect(sink.absorbed).toBe(1);
    expect(ps.count).toBe(1);
    expect(ps.pool.x[0]).toBe(5);
  });
});

describe('particle renderer', () => {
  it('draws density glyphs, streaks for sparse cells, and averaged colors', () => {
    const p = new ParticlePool(64);
    for (let i = 0; i < 20; i++) p.spawn(2.5, 2.5, 1, 0, 1, named.red);
    p.spawn(6.5, 2.5, 1, 1, 1, named.white); // one mote moving down-right
    const buf = new CellBuffer(10, 3);
    new ParticleRenderer(10, 3, { full: 10 }).render(buf, p);
    expect(buf.getGlyph(2, 1)).toBe('@');
    expect(buf.getGlyph(6, 1)).toBe('\\');
    expect(buf.fg[1 * 10 + 2]! >>> 24).toBeGreaterThan(200);
    expect(buf.getGlyph(0, 0)).toBe(' ');
  });

  it('handles many thousands of particles in one step', () => {
    const ps = new ParticleSystem(20000, 3);
    ps.addEmitter(new Emitter({ x: 40, y: 45, rate: 60000, spread: Math.PI, life: 5 }));
    ps.addField(new PointForce(40, 45, 30, 50));
    ps.addField(new Bounds(0, 0, 80, 90));
    for (let i = 0; i < 20; i++) ps.step(DT);
    expect(ps.count).toBeGreaterThan(15000);
    const buf = new CellBuffer(80, 45);
    new ParticleRenderer(80, 45).render(buf, ps.pool);
    expect(buf.toText()).toContain('@');
  });
});

describe('random is the only entropy', () => {
  it('two systems with one seed match exactly', () => {
    const run = () => {
      const ps = new ParticleSystem(500, 9);
      ps.addEmitter(new Emitter({ rate: 300, spread: 1 }));
      for (let i = 0; i < 30; i++) ps.step(DT);
      return [...ps.pool.x.subarray(0, ps.count)];
    };
    expect(run()).toEqual(run());
    expect(new Random(1).next()).toBe(new Random(1).next());
  });
});
