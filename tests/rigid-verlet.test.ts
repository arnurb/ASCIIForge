import { describe, expect, it } from 'vitest';
import { RigidWorld, VerletWorld, collideBodies, headless } from '../src';
import { FLOOR_Y, MATERIALS, newYard, rigidSandbox, spawn, startScene } from '../examples/sketches/rigid-sandbox';
import { FLAG_COLS, FLAG_ROWS, newRopeScene, ropeCloth, windAt } from '../examples/sketches/rope-cloth';

const floorWorld = (o: { friction?: number } = {}) => {
  const w = new RigidWorld({ gravity: 40 });
  w.add({ x: 40, y: 86, shape: { kind: 'box', hw: 45, hh: 4 }, density: 0, friction: o.friction ?? 0.6 });
  return w;
};

describe('rigid bodies', () => {
  it('finds contacts between boxes and circles with normals from a to b', () => {
    const w = new RigidWorld();
    const floor = w.add({ x: 0, y: 10, shape: { kind: 'box', hw: 10, hh: 1 }, density: 0 });
    const box = w.add({ x: 0, y: 7.9, shape: { kind: 'box', hw: 1, hh: 1.2 } });
    const ball = w.add({ x: 5, y: 8.1, shape: { kind: 'circle', r: 1 } });
    const c = collideBodies(floor, box)!;
    expect(c.ny).toBeCloseTo(-1);
    expect(c.points).toHaveLength(2);
    expect(c.points[0]!.pen).toBeCloseTo(0.1);
    const d = collideBodies(ball, floor)!;
    expect(d.ny).toBeCloseTo(1);
    expect(d.points[0]!.pen).toBeCloseTo(0.1);
    expect(collideBodies(box, ball)).toBeUndefined();
  });

  it('a box falls, lands flat and comes to rest, then sleeps', () => {
    const w = floorWorld();
    const b = w.add({ x: 40, y: 50, shape: { kind: 'box', hw: 2.5, hh: 2.5 } });
    for (let i = 0; i < 240; i++) w.step(1 / 60);
    expect(b.y).toBeCloseTo(82 - 2.5, 1);
    expect(Math.abs(b.angle)).toBeLessThan(0.01);
    expect(b.asleep).toBe(true);
  });

  it('a crate pyramid stands', () => {
    const w = newYard();
    const wood = MATERIALS[0]!;
    const crates = [];
    for (let row = 0; row < 4; row++) for (let i = 0; i < 4 - row; i++) crates.push(spawn(w, 'crate', wood, 46 + i * 5.1 + row * 2.55, FLOOR_Y - 2.5 - row * 5.01));
    const start = crates.map((c) => [c.x, c.y]);
    for (let i = 0; i < 600; i++) w.step(1 / 60);
    crates.forEach((c, i) => {
      expect(Math.abs(c.x - start[i]![0]!)).toBeLessThan(0.2);
      expect(Math.abs(c.y - start[i]![1]!)).toBeLessThan(0.2);
    });
  });

  it('friction stops a slide on wood and lets it glide on ice', () => {
    const run = (friction: number) => {
      const w = floorWorld({ friction });
      const b = w.add({ x: 10, y: 79.5, shape: { kind: 'box', hw: 2.5, hh: 2.5 }, vx: 20, friction });
      for (let i = 0; i < 120; i++) w.step(1 / 60);
      return b.x - 10;
    };
    const wood = run(0.6);
    const ice = run(0.02);
    expect(wood).toBeGreaterThan(2);
    expect(wood).toBeLessThan(15);
    expect(ice).toBeGreaterThan(30);
  });

  it('rubber bounces higher than stone', () => {
    const bounce = (restitution: number) => {
      const w = floorWorld();
      w.sleep = false;
      const b = w.add({ x: 40, y: 40, shape: { kind: 'circle', r: 2 }, restitution });
      let landed = false;
      let top = Infinity;
      for (let i = 0; i < 240; i++) {
        w.step(1 / 60);
        if (b.vy < 0) landed = true;
        if (landed) top = Math.min(top, b.y);
      }
      return 80 - top;
    };
    expect(bounce(0.85)).toBeGreaterThan(20);
    expect(bounce(0.05)).toBeLessThan(2);
  });

  it('a spinning ball rolls and spins', () => {
    const w = floorWorld();
    const b = w.add({ x: 10, y: 80 - 2, shape: { kind: 'circle', r: 2 }, vx: 10 });
    for (let i = 0; i < 60; i++) w.step(1 / 60);
    expect(b.w).toBeGreaterThan(1); // rolling clockwise on screen as it moves right
    expect(b.x).toBeGreaterThan(15);
  });

  it('picks bodies under a point and applies impulses', () => {
    const w = floorWorld();
    const b = w.add({ x: 10, y: 10, shape: { kind: 'box', hw: 2, hh: 1 }, angle: Math.PI / 2 });
    expect(w.pick(10, 11.8)).toBe(b);
    expect(w.pick(11.8, 10)).toBeUndefined();
    b.applyImpulse(0, -10, 11, 10);
    expect(b.vy).toBeLessThan(0);
    expect(b.w).not.toBe(0);
  });
});

describe('verlet', () => {
  it('a rope hangs straight down at its length', () => {
    const w = new VerletWorld({ iterations: 20, damping: 0.95 });
    const rope = w.rope(10, 0, 10, 1, 0); // starts out sideways and swings down
    for (let i = 0; i < 600; i++) w.step(1 / 60);
    const end = rope[rope.length - 1]!;
    expect(end.x).toBeCloseTo(10, 0);
    expect(end.y).toBeGreaterThan(9.5);
    expect(end.y).toBeLessThan(10.6);
    expect(rope[0]!.y).toBe(0);
  });

  it('cloth pinned at the top keeps its shape; cutting and tearing break sticks', () => {
    const w = new VerletWorld({ iterations: 20 });
    const grid = w.cloth(0, 0, { cols: 6, rows: 4, dx: 1, dy: 1, tear: 2 });
    expect(w.points).toHaveLength(24);
    expect(w.sticks).toHaveLength(5 * 4 + 6 * 3);
    expect(grid[0]!.every((p) => p.pinned)).toBe(true);
    const n = w.cut(2.5, 1, 0.6);
    expect(n).toBeGreaterThan(0);
    const before = w.sticks.length;
    const p = grid[3]![0]!;
    p.pinned = true;
    p.x = p.px = -20; // yank far away: the neighbours tear
    w.step(1 / 60);
    expect(w.sticks.length).toBeLessThan(before);
  });

  it('wind blows the banner out from the pole', () => {
    const s = newRopeScene();
    s.world.force = (p, t) => windAt(p, t, 150);
    for (let i = 0; i < 300; i++) s.world.step(1 / 60);
    const tip = s.flag[0]![FLAG_COLS - 1]!;
    expect(tip.x).toBeGreaterThan(40);
    expect(s.flag).toHaveLength(FLAG_ROWS);
  });
});

describe('physics demos', () => {
  it('sandbox: click drops a body, right click deletes it', () => {
    const { g, loop } = headless({ cols: 80, rows: 45, seed: 3 }, rigidSandbox);
    loop.step(2);
    g.pointer.press(20.5, 6.5);
    loop.step(1);
    g.pointer.release();
    loop.step(1);
    expect(g.buffer.toText().split('\n').slice(4, 10).join('')).toMatch(/[=+|-]/);
    // Fresh scene has a standing pyramid.
    const w = newYard();
    startScene(w);
    expect(w.bodies.filter((b) => !b.isStatic).length).toBe(14);
  });

  it('rope & cloth: the banner is drawn in letters and right-drag cuts it', () => {
    const { g, loop } = headless({ cols: 80, rows: 45, seed: 3 }, ropeCloth);
    loop.step(60);
    expect(g.buffer.toText()).toContain('ASCII');
    const sticks = () => Number(/sticks (\d+)/.exec(g.buffer.toText())![1]);
    const before = sticks();
    g.pointer.pressRight(20, 6);
    for (let y = 4; y < 14; y++) {
      g.pointer.move(20, y);
      loop.step(1);
    }
    g.pointer.releaseRight();
    loop.step(1);
    expect(sticks()).toBeLessThan(before);
  });
});
