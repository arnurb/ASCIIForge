import { describe, expect, it } from 'vitest';
import { newAutoplayer, stepAutoplayer } from '../examples/sketches/runestead/ai';
import { BUILDINGS, DEFAULT_MAP, START, UNITS } from '../examples/sketches/runestead/data';
import {
  addBuilding,
  buildBlock,
  buildings,
  canPlace,
  Ground,
  hallOf,
  newRts,
  parseMap,
  placeBuilding,
  popCap,
  research,
  smartOrder,
  stepRts,
  techBlock,
  train,
  units,
} from '../examples/sketches/runestead/rules';

const DT = 1 / 30;
const run = (s: ReturnType<typeof newRts>, seconds: number, ai = false) => {
  const pilot = newAutoplayer();
  for (let i = 0; i < seconds / DT && s.phase === 'play'; i++) {
    if (ai) stepAutoplayer(s, pilot, DT);
    stepRts(s, DT);
  }
};

describe('runestead', () => {
  it('parses the default map: one hall, one camp, wood and ore', () => {
    const m = parseMap(DEFAULT_MAP);
    expect(m.w).toBe(60);
    expect(m.h).toBe(43);
    expect(m.hall).toEqual({ x: 6, y: 32 });
    expect(m.camp).toEqual({ x: 49, y: 5 });
    expect([...m.ground].filter((g) => g === Ground.Ore).length).toBeGreaterThan(20);
  });

  it('starts with a hall, four workers and the starting bank', () => {
    const s = newRts();
    expect(hallOf(s)).toBeDefined();
    expect(units(s, 'player').map((u) => u.type)).toEqual(['worker', 'worker', 'worker', 'worker']);
    expect(s.bank.toJSON()).toEqual(START);
    expect(popCap(s)).toBe(6);
  });

  it('workers ordered onto trees haul wood back to the hall', () => {
    const s = newRts();
    const order = smartOrder(s, units(s, 'player'), 3, 38);
    expect(order).toBe('gather');
    run(s, 40);
    expect(s.bank.count('wood')).toBeGreaterThan(START.wood + 30);
    expect(s.stats.wood).toBeGreaterThan(30);
  });

  it('ore is mined from veins', () => {
    const s = newRts();
    expect(smartOrder(s, units(s, 'player'), 16, 32)).toBe('gather');
    run(s, 40);
    expect(s.stats.ore).toBeGreaterThan(20);
  });

  it('buildings need flat open ground and enough resources', () => {
    const s = newRts();
    const h = hallOf(s)!;
    expect(canPlace(s, 'hut', h.x, h.y)).toBe(false); // on the hall
    expect(canPlace(s, 'hut', 29, 20)).toBe(false); // river
    expect(canPlace(s, 'hut', 12, 34)).toBe(true);
    s.bank.set('wood', 10);
    expect(buildBlock(s, 'hut')).toBe('not enough');
    expect(placeBuilding(s, 'hut', 12, 34, units(s, 'player'))).toBeUndefined();
  });

  it('a placed hut is raised by workers and adds housing', () => {
    const s = newRts();
    const b = placeBuilding(s, 'hut', 12, 34, units(s, 'player').slice(0, 2))!;
    expect(b).toBeDefined();
    expect(s.bank.count('wood')).toBe(START.wood - BUILDINGS.hut.cost.wood!);
    expect(popCap(s)).toBe(6);
    run(s, BUILDINGS.hut.time);
    expect(b.progress).toBe(1);
    expect(popCap(s)).toBe(11);
  });

  it('the tech tree gates tier 2 behind the Keep, and the Keep behind the Forge', () => {
    const s = newRts();
    s.bank.set('wood', 2000);
    s.bank.set('ore', 2000);
    const hall = hallOf(s)!;
    expect(buildBlock(s, 'tower')).toBe('needs Keep');
    expect(buildBlock(s, 'archery')).toBe('needs Keep');
    expect(techBlock(s, 'keep')).toBe('needs Forge');
    expect(research(s, hall, 'keep')).toBe(false);
    const forge = addBuilding(s, 'forge', 'player', 12, 34, 1);
    expect(techBlock(s, 'blades')).toBe('needs Keep');
    expect(research(s, forge, 'axes')).toBe(true);
    expect(research(s, hall, 'keep')).toBe(true);
    run(s, 30);
    expect(s.techs.has('keep')).toBe(true);
    expect(s.techs.has('axes')).toBe(true);
    expect(buildBlock(s, 'tower')).toBeUndefined();
    expect(techBlock(s, 'blades')).toBeUndefined();
  });

  it('training costs resources and waits for housing', () => {
    const s = newRts();
    s.bank.set('ore', 1000);
    const hall = hallOf(s)!;
    for (let i = 0; i < 4; i++) expect(train(s, hall, 'worker')).toBe(true);
    expect(s.bank.count('ore')).toBe(1000 - 4 * UNITS.worker.cost.ore!);
    run(s, UNITS.worker.time * 4 + 2);
    // 4 + 2 fit in the hall's 6; the rest wait.
    expect(units(s, 'player').length).toBe(6);
    expect(hall.queue.length).toBe(2);
  });

  it('raids arrive and attack the stead if it has no army', () => {
    const s = newRts();
    run(s, 60 * 6);
    expect(s.wave).toBeGreaterThan(0);
    expect(s.phase).toBe('lost');
  });

  for (const seed of [3, 8, 21]) {
    it(`the autoplayer can win a whole game (seed ${seed})`, () => {
      const s = newRts(DEFAULT_MAP, seed);
      run(s, 60 * 20, true);
      expect(s.phase).toBe('won');
      expect(s.time).toBeLessThan(60 * 14);
      expect(s.techs.has('keep')).toBe(true);
      expect(buildings(s, 'player').some((b) => b.type === 'archery')).toBe(true);
    });
  }
});
