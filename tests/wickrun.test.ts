import { describe, expect, it } from 'vitest';
import { wickrunKind } from '../examples/editor/kinds';
import { routeField, WickBot } from '../examples/sketches/wickrun/bot';
import { LEVELS } from '../examples/sketches/wickrun/levels';
import { embersTaken, newWickrun, stepWickrun, type WickState } from '../examples/sketches/wickrun/rules';

const DT = 1 / 60;
const idle = { x: 0, jump: false, jumpHeld: false };

function run(s: WickState, steps: number, input = idle) {
  const ev: string[] = [];
  for (let i = 0; i < steps; i++) ev.push(...stepWickrun(s, input, DT));
  return ev;
}

/** A small test level: start, a brazier, an ember, spikes, a mite, a spring and the exit. */
const TEST = [
  '##############################',
  '#............................#',
  '#............................#',
  '#............................#',
  '#............................#',
  '#............................#',
  '#.P..*..C...^...m.....S....X.#',
  '##############################',
];

describe('wickrun', () => {
  it('builds both levels with a start, an exit, braziers, lifts and mites', () => {
    for (const lvl of LEVELS) {
      expect(lvl.rows).toHaveLength(48);
      expect(lvl.rows.every((r) => r.length === 160)).toBe(true);
      const s = newWickrun([lvl]);
      expect(s.braziers.length).toBeGreaterThanOrEqual(2);
      expect(s.lifts.length).toBeGreaterThanOrEqual(1);
      expect(s.mites.length).toBeGreaterThanOrEqual(2);
      expect(s.embers.length).toBeGreaterThan(10);
    }
  });

  it('gathers embers and lights braziers, and respawns at the last one', () => {
    const s = newWickrun([{ name: 't', rows: TEST }]);
    const ev = run(s, 30, { ...idle, x: 1 });
    expect(ev).toContain('ember');
    expect(ev).toContain('checkpoint');
    expect(s.braziers[0]!.lit).toBe(true);
    expect(embersTaken(s)).toBe(1);
    const died = run(s, 60, { ...idle, x: 1 });
    expect(died).toContain('die'); // the spikes
    expect(s.deaths).toBe(1);
    run(s, 80);
    expect(s.phase).toBe('play');
    expect(Math.round(s.player.x)).toBe(8);
  });

  it('stomping a mite bounces you and puts it down; a spring launches you', () => {
    const s = newWickrun([{ name: 't', rows: TEST }]);
    // Stand above the mite and fall on it.
    s.player.x = s.mites[0]!.body.x + 0.1;
    s.player.y = 2;
    let ev: string[] = [];
    for (let i = 0; i < 60 && !ev.includes('stomp'); i++) {
      s.player.x = s.mites[0]!.body.x + 0.1;
      ev = stepWickrun(s, idle, DT);
    }
    expect(ev).toContain('stomp');
    expect(s.mites[0]!.alive).toBe(false);
    expect(s.player.vy).toBeLessThan(0);
    const t = newWickrun([{ name: 't', rows: TEST }]);
    t.player.x = t.springs[0]!.x + 0.1;
    t.player.y = 3;
    let fastest = 0;
    const spring: string[] = [];
    for (let i = 0; i < 30; i++) {
      spring.push(...stepWickrun(t, idle, DT));
      fastest = Math.min(fastest, t.player.vy);
    }
    expect(spring).toContain('spring');
    expect(fastest).toBeLessThan(-t.ctl.jumpSpeed * 1.2);
  });

  it('reaching the exit of the last level wins', () => {
    const s = newWickrun([{ name: 't', rows: TEST }]);
    s.player.x = s.exit.x;
    s.player.y = s.exit.y + 1;
    expect(stepWickrun(s, idle, DT)).toContain('won');
    expect(s.phase).toBe('won');
  });

  for (const [i, lvl] of LEVELS.entries()) {
    it(`the autoplayer finishes level ${i + 1}, ${lvl.name}, without dying`, () => {
      const s = newWickrun(LEVELS, i);
      const bot = new WickBot(routeField(s, lvl.rows));
      for (let step = 0; step < 60 * 90 && s.phase === 'play'; step++) stepWickrun(s, bot.input(s), DT);
      expect(s.deaths).toBe(0);
      expect(s.phase).toBe(i === LEVELS.length - 1 ? 'won' : 'cleared');
    });
  }

  it('the editor checks a level for a start, an exit and a route between them', () => {
    expect(wickrunKind.check(wickrunKind.empty())).toEqual([]);
    expect(wickrunKind.check(wickrunKind.empty().map((r) => r.replace('X', '.')))).toEqual(['place the exit (X)']);
    const walled = wickrunKind.empty().map((r, y) => (y > 0 && y < 44 ? r.slice(0, 80) + '#' + r.slice(81) : r));
    expect(wickrunKind.check(walled)).toEqual(['the exit looks out of reach']);
    for (const b of wickrunKind.builtins!) expect(wickrunKind.check(b.rows)).toEqual([]);
  });
});
