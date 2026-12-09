import { describe, expect, it } from 'vitest';
import { AUTOPILOT, GAMES } from '../rl/js/games';

/**
 * The RL adapters (rl/js) wrap game rules for the optional Python package.
 * These checks keep them honest when a game's rules change: observation
 * layout, determinism per seed, and that the built-in CPU still plays.
 */
describe('rl adapters', () => {
  for (const spec of Object.values(GAMES)) {
    const roll = (seed: number, steps: number, action: (t: number) => number) => {
      const env = spec.create(seed);
      const obs = new Float32Array(spec.obsSize);
      let total = 0;
      const trace: number[] = [];
      for (let t = 0; t < steps && !env.done(); t++) {
        total += env.tick(action(t));
        env.observe(obs, 0);
        trace.push(...obs);
      }
      return { total, trace, score: env.score() };
    };

    it(`${spec.id}: names every observation entry and stays finite`, () => {
      expect(spec.obsNames).toHaveLength(spec.obsSize);
      const { trace } = roll(3, 2000, (t) => t % spec.actions.length);
      expect(trace.every(Number.isFinite)).toBe(true);
      expect(Math.max(...trace.map(Math.abs))).toBeLessThanOrEqual(2);
    });

    it(`${spec.id}: same seed and actions replay exactly`, () => {
      const a = roll(11, 3000, (t) => (t >> 4) % spec.actions.length);
      const b = roll(11, 3000, (t) => (t >> 4) % spec.actions.length);
      expect(a.trace).toEqual(b.trace);
      expect(a.total).toBe(b.total);
    });

    it(`${spec.id}: built-in CPU earns more than standing still`, () => {
      const cpu = roll(1, 20000, () => AUTOPILOT);
      const idle = roll(1, 20000, () => 0);
      expect(cpu.total).toBeGreaterThan(idle.total);
    });
  }
});
