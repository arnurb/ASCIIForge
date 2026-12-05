import { describe, expect, it } from 'vitest';
import { type Entity, ObjectPool, Pointer, World } from '../src';

type Thing = Entity & { kind: 'rock' | 'ship'; x: number };

describe('world', () => {
  it('assigns ids, indexes tags and looks entities up', () => {
    const w = new World<Thing>();
    const a = w.add({ kind: 'rock', x: 1, tags: ['rock'] });
    const b = w.add({ kind: 'ship', x: 2, tags: ['ship', 'player'] });
    expect(a.id).not.toBe(b.id);
    expect(w.get(b.id)).toBe(b);
    expect(w.tagged('player')).toEqual([b]);
    expect(w.first('rock')).toBe(a);
    expect(w.count).toBe(2);
  });

  it('defers removal during a pass and runs systems in order', () => {
    const w = new World<Thing>();
    for (let i = 0; i < 5; i++) w.add({ kind: 'rock', x: i, tags: ['rock'] });
    const order: string[] = [];
    w.addSystem('move', (world, dt) => {
      order.push('move');
      world.each((e) => (e.x += dt));
    });
    w.addSystem('cull', (world) => {
      order.push('cull');
      world.each((e) => {
        if (e.x > 3) world.remove(e);
      });
      expect(world.count).toBe(5); // still there until the pass ends
    });
    const removed: number[] = [];
    w.onRemove = (e) => removed.push(e.id);
    w.update(1);
    expect(order).toEqual(['move', 'cull']);
    expect(w.count).toBe(3);
    expect(w.tagged('rock')).toHaveLength(3);
    expect(removed).toHaveLength(2);
    expect(w.systemNames).toEqual(['move', 'cull']);
  });

  it('picks the best hit, newest first on ties', () => {
    const w = new World<Thing>();
    const a = w.add({ kind: 'rock', x: 5 });
    const b = w.add({ kind: 'rock', x: 5 });
    w.add({ kind: 'rock', x: 50 });
    const hit = (e: Thing) => (Math.abs(e.x - 4) < 3 ? Math.abs(e.x - 4) : undefined);
    expect(w.pick(hit)).toBe(b);
    w.remove(b);
    expect(w.pick(hit)).toBe(a);
    w.clear();
    expect(w.pick(hit)).toBeUndefined();
  });
});

describe('object pool', () => {
  it('reuses released objects', () => {
    const pool = new ObjectPool(
      () => ({ n: 0 }),
      (o) => (o.n = 0),
    );
    const a = pool.acquire();
    a.n = 5;
    pool.release(a);
    const b = pool.acquire();
    expect(b).toBe(a);
    expect(b.n).toBe(0);
    expect(pool.created).toBe(1);
  });
});

describe('pointer', () => {
  it('tracks position and button edges per step', () => {
    const p = new Pointer();
    expect(p.inside).toBe(false);
    p.press(3.5, 7.25);
    expect(p.x).toBe(3.5);
    expect(p.down && p.pressed).toBe(true);
    p.endStep();
    expect(p.pressed).toBe(false);
    expect(p.down).toBe(true);
    p.release();
    expect(p.released).toBe(true);
    p.scroll(1);
    expect(p.wheel).toBe(1);
    p.endStep();
    expect(p.wheel).toBe(0);
  });
});
