import { describe, expect, it } from 'vitest';
import { CellBuffer, Debris, named, Random, sweepAll } from '../src';

describe('debris', () => {
  it('bursts, falls and expires', () => {
    const d = new Debris();
    d.gravity = 10;
    d.burst(5, 5, new Random(1), { count: 4, life: 0.5, glyphs: '*' });
    expect(d.bits).toHaveLength(4);
    const buf = new CellBuffer(10, 10);
    d.draw(buf, [named.white]);
    expect(buf.toText()).toContain('*');
    for (let i = 0; i < 60; i++) d.step(1 / 60);
    expect(d.bits).toHaveLength(0);
  });
});

describe('sweepAll', () => {
  it('returns the earliest hit and skips what it is told to', () => {
    const mover = { x: 0, y: 0, w: 1, h: 1 };
    const targets = [
      { x: 8, y: 0, w: 1, h: 1 },
      { x: 4, y: 0, w: 1, h: 1 },
    ];
    expect(sweepAll(mover, 10, 0, targets)?.index).toBe(1);
    expect(sweepAll(mover, 10, 0, targets, (_, i) => i === 1)?.index).toBe(0);
    expect(sweepAll(mover, 0, 10, targets)).toBeUndefined();
  });
});
