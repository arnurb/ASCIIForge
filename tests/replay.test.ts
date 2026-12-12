import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Random } from '../src';
import { GAMES } from '../rl/js/games';
import { parseReplay, type Replay, ReplayPlayer } from '../examples/replay/player';

/** Record a replay in JS the same way the Python recorder does (same runner semantics). */
function record(game: string, seed: number, steps: number, actionSeed = 1): Replay {
  const spec = GAMES[game]!;
  const env = spec.create(seed);
  const r = new Random(actionSeed);
  let actions = '';
  let total = 0;
  for (let k = 0; k < steps && !env.done(); k++) {
    const a = r.int(0, spec.actions.length - 1);
    for (let f = 0; f < 4 && !env.done(); f++) total += env.tick(a);
    actions += String(a);
  }
  return { format: 'natyalipi-replay', version: 1, env_id: game, game, seed, frameskip: 4, length: actions.length, total_reward: total, actions };
}

describe('agent replays', () => {
  for (const game of ['volley', 'bricksmith']) {
    it(`${game}: plays back to the recorded return, and seeking matches playing`, () => {
      const rep = record(game, 9, 800);
      const p = new ReplayPlayer(rep);
      expect(p.trace.verified).toBe(true);
      while (p.frame());
      expect(p.total).toBeCloseTo(rep.total_reward, 9);
      const mid = Math.floor(rep.length / 2);
      expect(mid).toBeGreaterThan(20);
      const ref = new ReplayPlayer(rep);
      ref.seek(mid);
      const obsA = [...ref.observation()];
      p.seek(mid); // backwards: re-simulates from the start
      expect([...p.observation()]).toEqual(obsA);
      expect(p.total).toBeCloseTo(ref.trace.returns[mid - 1]!, 9);
    });
  }

  it('flags a replay that does not reproduce', () => {
    const rep = record('volley', 3, 600);
    expect(new ReplayPlayer({ ...rep, total_reward: rep.total_reward + 1 }).trace.verified).toBe(false);
    expect(new ReplayPlayer({ ...rep, seed: 4 }).trace.verified).toBe(false);
  });

  it('rejects malformed files', () => {
    const good = JSON.stringify(record('volley', 1, 10));
    expect(() => parseReplay('{')).toThrow(/JSON/);
    expect(() => parseReplay('{"format":"x"}')).toThrow(/natyalipi-replay/);
    expect(() => parseReplay(good.replace('"game":"volley"', '"game":"nope"'))).toThrow(/unknown game/);
    expect(() => parseReplay(good.replace(/"actions":"\d+"/, '"actions":"12x"'))).toThrow(/action/);
    expect(parseReplay(good).game).toBe('volley');
  });

  it('every shipped sample replay, recorded in Python, reproduces exactly in JS', () => {
    const dir = 'public/replays';
    const index = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8')) as { file: string }[];
    expect(index.length).toBeGreaterThan(0);
    const files = readdirSync(dir).filter((f) => f !== 'index.json');
    expect(files.sort()).toEqual(index.map((s) => s.file).sort());
    for (const { file } of index) {
      const rep = parseReplay(readFileSync(`${dir}/${file}`, 'utf8'));
      expect(new ReplayPlayer(rep).trace.verified, file).toBe(true);
    }
  });
});
