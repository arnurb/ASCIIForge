import { describe, expect, it } from 'vitest';
import { Random } from '../src';
import {
  build,
  CORE_HP,
  costOf,
  cpuControls,
  newRingward,
  type RingControls,
  type RingState,
  slotAngle,
  slotUnderPaddle,
  spawnFoe,
  stepRingward,
  TOWER_COST,
  WAVES,
  waveSpawns,
} from '../examples/sketches/ringward';

const DT = 1 / 60;
const still: RingControls = { turn: 0, push: 0, strike: false, build: null, call: false };

/** A play state in the middle of a wave with nothing queued, so foes placed by hand are all there is. */
function arena(): RingState {
  const s = newRingward(80, 90, 'play');
  s.phase = 'wave';
  s.queue = [{ t: 999, kind: 'mite', a: 0 }];
  return s;
}

/** Put a foe at angle a, distance r from the core, walking straight in. */
function foeAt(s: RingState, kind: Parameters<typeof spawnFoe>[1], a: number, r: number) {
  return spawnFoe(s, kind, s.cx + Math.cos(a) * r, s.cy + Math.sin(a) * r);
}

function run(s: RingState, steps: number, c: RingControls = still, seed = 1) {
  const r = new Random(seed);
  const events: string[] = [];
  for (let i = 0; i < steps; i++) events.push(...stepRingward(s, c, DT, r));
  return events;
}

describe('ringward rules', () => {
  it('bats a foe that walks into the paddle back out, and it leaves the screen', () => {
    const s = arena();
    const f = foeAt(s, 'mite', s.paddle.a, 26);
    const events = run(s, 60 * 4);
    expect(events).toContain('deflect');
    expect(events).toContain('out');
    expect(s.foes).not.toContain(f);
    expect(s.core.hp).toBe(CORE_HP);
  });

  it('lets a foe past where the paddle is not, and it bites the core', () => {
    const s = arena();
    foeAt(s, 'mite', s.paddle.a + Math.PI, 26);
    const events = run(s, 60 * 5);
    expect(events).toContain('core');
    expect(s.core.hp).toBe(CORE_HP - 1);
  });

  it('a flung foe smashes the foes it hits', () => {
    const s = arena();
    const a = s.paddle.a;
    const flung = foeAt(s, 'mite', a, 20);
    flung.vx = Math.cos(a) * 40;
    flung.vy = Math.sin(a) * 40;
    flung.flung = 2;
    const victim = foeAt(s, 'mite', a, 27);
    const events = run(s, 30);
    expect(events).toContain('smash');
    expect(s.foes).not.toContain(victim);
    expect(s.combo).toBeGreaterThan(0);
  });

  it('a strike flings harder and hurts what it hits; brutes barely move', () => {
    const s = arena();
    const brute = foeAt(s, 'brute', s.paddle.a, 22);
    const hp = brute.hp;
    const events = run(s, 90, { ...still, strike: true });
    expect(events).toContain('strike');
    expect(brute.hp).toBe(hp - 1);
    // Heavy: knocked back far less than a mite would be, so it comes again.
    expect(Math.hypot(brute.vx, brute.vy)).toBeLessThan(20);
  });

  it('splitters break into two mites', () => {
    const s = arena();
    const sp = foeAt(s, 'splitter', 1, 30);
    sp.hp = 1;
    const shot = foeAt(s, 'mite', 1, 24);
    shot.vx = Math.cos(1) * 40;
    shot.vy = Math.sin(1) * 40;
    shot.flung = 2;
    run(s, 20);
    expect(s.foes.filter((f) => f.kind === 'splitter')).toHaveLength(0);
    expect(s.foes.filter((f) => f.kind === 'mite').length).toBeGreaterThanOrEqual(2);
  });

  it('spitters stop at range and spit, and spit can be batted back', () => {
    const s = arena();
    const a = s.paddle.a;
    foeAt(s, 'spitter', a, 40);
    const events = run(s, 60 * 10);
    expect(events).toContain('spit');
    expect(events).toContain('deflect');
  });

  it('builds on the slot under the paddle, upgrades the same kind and refuses the rest', () => {
    const s = newRingward(80, 90, 'play');
    s.paddle.a = slotAngle(3) + 0.1;
    expect(slotUnderPaddle(s)).toBe(3);
    s.shards = 200;
    expect(build(s, 'bolt')).toBe(true);
    expect(s.towers[3]).toMatchObject({ kind: 'bolt', level: 1 });
    expect(s.shards).toBe(200 - TOWER_COST.bolt);
    expect(costOf(s, 'pulse')).toBeUndefined();
    expect(build(s, 'pulse')).toBe(false);
    expect(build(s, 'bolt')).toBe(true);
    expect(s.towers[3]!.level).toBe(2);
    s.shards = 0;
    const events: string[] = [];
    expect(build(s, 'frost', events as never)).toBe(false);
    expect(events).toEqual(['deny']);
    expect(costOf(s, 'repair')).toBeUndefined(); // core is whole
  });

  it('bolt towers shoot foes on their own', () => {
    const s = arena();
    s.paddle.a = slotAngle(0) + Math.PI; // paddle away from the action
    s.towers[2] = { kind: 'bolt', level: 3, cooldown: 0, flash: 0 };
    const f = foeAt(s, 'mite', slotAngle(2), 30);
    const events = run(s, 60 * 4);
    expect(events).toContain('bolt');
    expect(s.foes).not.toContain(f);
  });

  it('waves grow and bring in new kinds', () => {
    const r = new Random(3);
    const one = waveSpawns(1, r);
    const ten = waveSpawns(10, r);
    expect(ten.length).toBeGreaterThan(one.length * 2);
    expect(new Set(one.map((x) => x.kind))).toEqual(new Set(['mite']));
    expect(new Set(ten.map((x) => x.kind))).toEqual(new Set(['mite', 'dart', 'brute', 'splitter', 'spitter']));
  });

  it('the CPU pilot holds all ten waves with towers, but the paddle alone falls', () => {
    const play = (towers: boolean) => {
      const s = newRingward(80, 90, 'play');
      const r = new Random(1);
      for (let t = 0; t < 60 * 900 && s.phase !== 'over' && s.phase !== 'won'; t++) {
        const c = cpuControls(s);
        if (!towers) c.build = null;
        c.call = s.phase === 'build' && s.timer < 4;
        stepRingward(s, c, DT, r);
      }
      return s;
    };
    const full = play(true);
    expect(full.phase).toBe('won');
    expect(full.wave).toBe(WAVES);
    expect(full.towers.filter(Boolean).length).toBeGreaterThan(4);
    const bare = play(false);
    expect(bare.phase).toBe('over');
  });
});
