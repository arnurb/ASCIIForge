import { describe, expect, it } from 'vitest';
import { controls, fill, jars, LEVELS, newDrift, SONGS, stepDrift } from '../examples/sketches/driftchord';
import { parsePattern } from '../src';

const DT = 1 / 60;
const run = (level: number, solved: boolean, seconds = 25) => {
  const s = newDrift(level, 'play', solved);
  let cleared = -1;
  for (let i = 0; i < seconds * 60; i++) if (stepDrift(s, DT).includes('clear') && cleared < 0) cleared = s.time;
  return { s, cleared };
};

describe('driftchord', () => {
  for (const [i, l] of LEVELS.entries()) {
    it(`level ${i + 1} ${l.name}: the known solution clears it`, () => {
      const { cleared, s } = run(i, true);
      expect(cleared).toBeGreaterThan(0);
      expect(cleared).toBeLessThan(20);
      expect(s.phase).toBe('clear');
    });

    it(`level ${i + 1} ${l.name}: the starting layout does not`, () => {
      const { cleared, s } = run(i, false, 12);
      expect(cleared).toBe(-1);
      for (const j of jars(s)) expect(fill(j)).toBeLessThan(0.5);
    });
  }

  it('streams thousands of motes', () => {
    const { s } = run(3, true, 6);
    expect(s.particles.count).toBeGreaterThan(2000);
  });

  it('colored jars take only their color', () => {
    const s = newDrift(2, 'play');
    s.particles.emitters[0]!.active = false;
    const ember = jars(s)[0]!;
    const p = s.particles.pool;
    p.spawn(ember.x + 3, ember.y + 3, 0, 0, 10, 0xffffffff, 0); // undyed
    p.spawn(ember.x + 4, ember.y + 3, 0, 0, 10, 0xff0000ff, 2); // azure
    p.spawn(ember.x + 5, ember.y + 3, 0, 0, 10, 0xff0000ff, 1); // ember
    stepDrift(s, DT);
    expect(ember.sink.absorbed).toBe(1);
    expect(s.particles.count).toBe(2);
  });

  it('jars drain when the stream moves away', () => {
    const { s } = run(0, true, 8);
    const j = jars(s)[0]!;
    expect(j.full).toBe(true);
    controls(s)[0]!.x = 10;
    controls(s)[0]!.y = 10;
    const events: string[] = [];
    for (let i = 0; i < 1200; i++) events.push(...stepDrift(s, DT));
    expect(events).toContain('lost');
    expect(fill(j)).toBe(0);
  });

  it('songs parse and every jar stem exists', () => {
    for (const song of SONGS) for (const st of song.stems) expect(parsePattern(st.pattern).length).toBeGreaterThan(0);
    for (const l of LEVELS) {
      const names = SONGS[l.song]!.stems.map((s) => s.name);
      for (const j of l.jars) for (const st of j.stems) expect(names).toContain(st);
    }
  });
});
