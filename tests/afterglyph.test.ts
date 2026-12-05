import { describe, expect, it } from 'vitest';
import { headless } from '../src';
import { afterglyphKind } from '../examples/editor/kinds';
import { cropRows, makeAfterglyph } from '../examples/sketches/afterglyph';
import { LEVELS } from '../examples/sketches/afterglyph/levels';
import { type AState, forecast, parseLevel, play, ruleStatus, ruleText, solve, step, toRows } from '../examples/sketches/afterglyph/rules';

const active = (s: AState) => [...s.active].sort();
const level = (name: string) => LEVELS.find((l) => l.name === name)!;
const swap = (rows: string[], from: string, to: string) => rows.map((r) => r.split(from).join(to));

describe('afterglyph: glyph rules', () => {
  it('reads sentences across and down, with names, IS and properties or names', () => {
    const s = parseLevel(['a0Y.h', '....0', 'h0P.w', '.....', '@#...']);
    expect(s.written.map(ruleText).sort()).toEqual(['[#] IS PUSH', '[#] IS [~]', '[@] IS YOU']);
  });

  it('applies a rule to every thing drawn with the symbol', () => {
    const s = parseLevel(['a0Y.h0S', '.......', '@#.....', '.......', '...#...']);
    expect(step(s, 'right')).toEqual(['bump']);
    const t = parseLevel(['a0Y.h0P', '.......', '@#.....', '.......', '...#...']);
    step(t, 'right');
    expect(toRows(t)[2]).toBe('.@#....');
  });

  it('rewrites one symbol into another, all at once', () => {
    const s = parseLevel(['a0Y.....', '........', '@.~~.#..', '........', 'w0h.h0w.']);
    // [~] IS [#] and [#] IS [~] together swap them.
    expect(toRows(s)[2]).toBe('@.##.~..');
  });

  it('sinks things into SINK, but rule tiles float', () => {
    const s = parseLevel(['a0Y.w0K.c0P', '...........', '@+~........', '...........', '@P~........']);
    step(s, 'right');
    // The crate and the water are gone; the P tile floats on the other water.
    expect(toRows(s)[2]).toBe('.@.........');
    expect(toRows(s)[4]).toBe('.@P........');
  });

  it('wins when YOU shares a cell with WIN, and lets you wait with nothing to move', () => {
    const s = parseLevel(['a0Y.s0W', '.......', '@*.....']);
    expect(step(s, 'right')).toContain('win');
    const t = parseLevel(['s0W....', '.......', '@*.....']);
    expect(step(t, 'right')).toContain('wait');
    expect(t.t).toBe(1);
  });
});

describe('afterglyph: echo rules', () => {
  it('brings a new rule in after its delay, counting down', () => {
    // Push the P under h2 to form [#] IS 2 PUSH.
    const s = parseLevel(['a0Y...', '..h...', '..2...', '.P....', '@.....']);
    step(s, 'up'); // to (0,3)
    step(s, 'right'); // P to (2,3): formed now
    expect(s.written.map(ruleText)).toContain('[#] IS 2 PUSH');
    expect(active(s)).toEqual(['@0YOU']);
    expect(forecast(s, '#2PUSH')).toEqual([false, true]);
    expect(ruleStatus(s).find((r) => r.key === '#2PUSH')).toEqual({ key: '#2PUSH', on: false, change: 2 });
    step(s, 'wait');
    expect(active(s)).toEqual(['@0YOU']);
    step(s, 'wait');
    expect(active(s)).toEqual(['#2PUSH', '@0YOU']);
  });

  it('keeps a broken rule working for its delay, then lets it go', () => {
    const s = parseLevel(['a0Y.....', '........', '.h3S....', '@.......', '........']);
    expect(active(s)).toContain('#3STOP');
    // Walk under S and push it up out of the sentence.
    play(s, 'RRR');
    expect(step(s, 'up')).toContain('unrule');
    expect(s.written).toHaveLength(1);
    expect(ruleStatus(s).find((r) => r.key === '#3STOP')).toEqual({ key: '#3STOP', on: true, change: 3 });
    play(s, 'WW');
    expect(active(s)).toContain('#3STOP');
    expect(step(s, 'wait')).toContain('fade');
    expect(active(s)).not.toContain('#3STOP');
  });

  it('YOU lingers after you break it, then any key just waits', () => {
    const s = parseLevel(['.....', 'a2Y..', '.....', '@....']);
    play(s, 'RU');
    expect(step(s, 'up')).toContain('unrule');
    expect(s.written).toHaveLength(0);
    expect(step(s, 'right')).toContain('move');
    const ev = step(s, 'right');
    expect(ev).toContain('move');
    expect(ev).toContain('lost');
    expect(step(s, 'right')).toEqual(['wait', 'lost']);
  });
});

describe('afterglyph: levels', () => {
  it('has eight levels that fit the screen', () => {
    expect(LEVELS).toHaveLength(8);
    for (const l of LEVELS) {
      const s = parseLevel(l.rows);
      expect(s.w * 4, l.name).toBeLessThanOrEqual(78);
      expect(s.h * 2, l.name).toBeLessThanOrEqual(26);
      expect(l.rows.every((r) => r.length === s.w), l.name).toBe(true);
    }
  });

  it('every level is solved by its stored solution, and not one move sooner', () => {
    for (const l of LEVELS) {
      const s = parseLevel(l.rows);
      const ev = play(s, l.solution!);
      expect(s.won, l.name).toBe(true);
      expect(ev.filter((e) => e === 'win'), l.name).toHaveLength(1);
      const short = parseLevel(l.rows);
      play(short, l.solution!.slice(0, -1));
      expect(short.won, l.name).toBe(false);
    }
  });

  it('the solver agrees on the small levels', () => {
    for (const name of ['Hash marks', 'Afterimage', 'Become the star']) {
      const sol = solve(parseLevel(level(name).rows), 100000);
      expect(sol, name).toBeDefined();
      const s = parseLevel(level(name).rows);
      play(s, sol!);
      expect(s.won, name).toBe(true);
    }
  });

  it('Become the star leans on YOU lingering after the swap', () => {
    const l = level('Become the star');
    const s = parseLevel(l.rows);
    // Swap the s tile in for Y: [@] IS 4 [*] forms and [@] IS 4 YOU breaks.
    expect(play(s, 'RUUR')).toContain('unrule');
    // Four more moves of YOU are left to finish [*] IS 4 YOU across the same IS.
    expect(play(s, 'DRRU')).toContain('rule');
    expect(s.things.find((t) => t.ch === '*')).toBeDefined();
    // With IS 0 the swap leaves nothing that can move. (A full search of
    // that board, about 700k states, also finds no solution.)
    const t = parseLevel(swap(l.rows, '4', '0'));
    play(t, 'RUUR');
    expect(step(t, 'down')).toContain('wait');
  });

  it('Two jobs needs PUSH to linger after its IS is taken', () => {
    const l = level('Two jobs');
    // Pushing the IS out while PUSH is in force works.
    const s = parseLevel(l.rows);
    play(s, 'RDDDRRRRDRUULUU');
    expect(active(s)).toContain('#2PUSH');
    expect(step(s, 'right')).toContain('push');
    // With IS 0 the PUSH goes the moment the IS leaves, and the plugs stop it.
    const t = parseLevel(swap(l.rows, '2', '0'));
    play(t, 'RDDDRRRRDRUULUU');
    expect(step(t, 'right')).toContain('push');
    expect(step(t, 'right')).toEqual(['bump']);
  });
});

describe('afterglyph: sketch and editor', () => {
  it('plays its attract demo headlessly', () => {
    let last: AState | undefined;
    const { g, loop } = headless({ cols: 80, rows: 45, seed: 1 }, makeAfterglyph({ onState: (s) => (last = s) }));
    loop.step(60 * 6);
    expect(last).toBeDefined();
    expect(last!.moves).toBeGreaterThan(0);
    expect(g.buffer.toText()).toContain('Every rule arrives late');
  });

  it('plays an editor level, cropped to its content', () => {
    const map = afterglyphKind.empty();
    expect(map).toHaveLength(afterglyphKind.h);
    expect(afterglyphKind.check(map)).toEqual([]);
    expect(cropRows(['......', '.#@a0.', '......'])).toEqual(['#@a0']);
    let last: AState | undefined;
    const { loop } = headless({ cols: 80, rows: 45 }, makeAfterglyph({ map, onState: (s) => (last = s) }));
    loop.step(5);
    expect(last!.w).toBeGreaterThan(10);
  });

  it('the editor flags a level with nothing to move or no way to win', () => {
    expect(afterglyphKind.check(['#####', '#...#', '#####'])).toEqual(['no YOU tile: nothing can move', 'no WIN tile: there is no way to win']);
    for (const b of afterglyphKind.builtins!) expect(afterglyphKind.check(b.rows), b.name).toEqual([]);
  });
});
