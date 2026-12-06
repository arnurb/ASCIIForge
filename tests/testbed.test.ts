import { describe, expect, it } from 'vitest';
import { CellBuffer, PhysicsView, RigidWorld, drawBodies, edgeGlyph, headless } from '../src';
import { SCENES, buildScene, physicsTestbed } from '../examples/sketches/physics-testbed';

describe('joints', () => {
  it('a chain hangs from its pin and the pins hold together', () => {
    const w = new RigidWorld({ gravity: 40 });
    const anchor = w.add({ x: 0, y: 0, shape: { kind: 'box', hw: 0.5, hh: 0.5 }, density: 0 });
    let prev = anchor;
    const links = [];
    for (let i = 0; i < 8; i++) {
      const l = w.add({ x: i * 2 + 1, y: 0, shape: { kind: 'box', hw: 1, hh: 0.3 } });
      w.join(prev, l, i * 2, 0);
      prev = l;
      links.push(l);
    }
    for (let i = 0; i < 1200; i++) w.step(1 / 60);
    for (const j of w.joints) {
      const [a, b] = j.anchors();
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.05);
    }
    // Hanging (swinging) below the pin, not flying off.
    expect(links[7]!.y).toBeGreaterThan(5);
    expect(Math.hypot(links[7]!.x, links[7]!.y)).toBeLessThan(16.5);
    // Removing a body takes its joints with it.
    w.remove(links[3]!);
    expect(w.joints).toHaveLength(6);
  });
});

describe('stacking', () => {
  it('a tower of twelve crates stands and falls asleep', () => {
    const { world } = buildScene(0);
    const crates = world.bodies.filter((b) => b.tag === 'crate');
    const start = crates.map((b) => b.x);
    for (let i = 0; i < 600; i++) world.step(1 / 60);
    crates.forEach((b, i) => expect(Math.abs(b.x - start[i]!)).toBeLessThan(0.2));
    expect(crates.every((b) => b.asleep)).toBe(true);
  });

  it('friction sorts the crates: low friction slides off the slope, high friction holds', () => {
    const { world } = buildScene(SCENES.findIndex((s) => s.name === 'Friction'));
    const crates = world.bodies.filter((b) => b.tag?.startsWith('f'));
    const x0 = crates.map((b) => b.x);
    for (let i = 0; i < 240; i++) world.step(1 / 60);
    expect(crates[0]!.x - x0[0]!).toBeLessThan(0.5); // friction .8 holds
    expect(crates[4]!.x - x0[4]!).toBeGreaterThan(10); // 0 slides
  });
});

describe('physdraw', () => {
  it('maps world to cells and back', () => {
    const v = new PhysicsView({ left: 2, top: 1, cols: 40, rows: 20 });
    expect(v.cellX(10)).toBe(12);
    expect(v.cellY(10)).toBe(6);
    expect(v.worldX(12)).toBe(10);
    expect(v.worldY(6)).toBe(10);
    expect(v.worldH).toBe(40);
  });

  it('draws edges by their angle on screen', () => {
    expect(edgeGlyph(1, 0)).toBe('-');
    expect(edgeGlyph(0, 1)).toBe('|');
    expect(edgeGlyph(1, 2)).toBe('\\');
    expect(edgeGlyph(1, -2)).toBe('/');
    const buf = new CellBuffer(20, 10);
    const w = new RigidWorld();
    w.add({ x: 10, y: 10, shape: { kind: 'box', hw: 4, hh: 4 } });
    drawBodies(buf, new PhysicsView({ cols: 20, rows: 10 }), w, { style: () => ({ color: 0xffffffff, fill: ':' }) });
    expect(buf.toText().split('\n').slice(3, 7).map((r) => r.trim())).toEqual(['+------+', '|::::::|', '|::::::|', '+------+']);
  });
});

describe('physics testbed', () => {
  it('builds every scene', () => {
    expect(SCENES).toHaveLength(9);
    for (let i = 0; i < SCENES.length; i++) expect(buildScene(i).world.bodies.length).toBeGreaterThan(3);
  });

  it('switches scenes from the keyboard and the panel, and single steps', () => {
    const { g, loop } = headless({ cols: 80, rows: 45, seed: 1 }, physicsTestbed);
    loop.step(2);
    expect(g.buffer.toText()).toContain('>1 Vertical stack');
    g.input.keyDown('Digit6');
    loop.step(1);
    g.input.keyUp('Digit6');
    loop.step(1);
    expect(g.buffer.toText()).toContain('>6 Bridge');
    g.pointer.press(62, 3 + 1 + 0.5);
    loop.step(1);
    g.pointer.release();
    loop.step(1);
    expect(g.buffer.toText()).toContain('>2 Pyramid');
    g.input.keyDown('KeyN');
    loop.step(1);
    g.input.keyUp('KeyN');
    loop.step(1);
    expect(g.buffer.toText()).toContain('paused');
  });
});
