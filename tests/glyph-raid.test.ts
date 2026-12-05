import { describe, expect, it } from 'vitest';
import { Random } from '../src';
import {
  aliveCount,
  BUNKER_ROW,
  FORM_COLS,
  FORM_ROWS,
  marchInterval,
  newGlyphRaid,
  raiderX,
  raiderY,
  SHIP_ROW,
  stepGlyphRaid,
} from '../examples/sketches/glyph-raid';

const DT = 1 / 60;
const idle = { move: 0, fire: false };

function playing(seed = 1) {
  const s = newGlyphRaid(80, 'play');
  s.phase = 'play';
  return { s, r: new Random(seed) };
}

describe('glyph raid rules', () => {
  it('starts with a full formation and four bunkers', () => {
    const s = newGlyphRaid(80, 'play');
    expect(aliveCount(s)).toBe(FORM_COLS * FORM_ROWS);
    expect(s.bunkers.size).toBe(4 * 16);
  });

  it('a shot destroys the raider above it and scores its points', () => {
    const { s, r } = playing();
    const target = s.raiders.find((x) => x.row === FORM_ROWS - 1 && x.col === 5)!;
    s.ship.x = raiderX(s, target) - 1; // ship center lines up with the raider's middle
    s.bunkers.clear();
    s.raiders.forEach((x) => (x.alive = x === target));
    s.stepTimer = 1e9; // hold the formation still
    // Keep firing: a falling bomb can cancel a shot on the way up.
    let events: string[] = [];
    for (let i = 0; i < 600 && !events.includes('hit'); i++) events = stepGlyphRaid(s, { move: 0, fire: true }, DT, r);
    expect(events).toContain('hit');
    expect(target.alive).toBe(false);
    expect(s.score).toBe(10);
  });

  it('allows one shot on screen at a time', () => {
    const { s, r } = playing();
    expect(stepGlyphRaid(s, { move: 0, fire: true }, DT, r)).toContain('fire');
    expect(stepGlyphRaid(s, { move: 0, fire: true }, DT, r)).not.toContain('fire');
  });

  it('bunker cells wear down before breaking', () => {
    const { s, r } = playing();
    const [key, wear] = [...s.bunkers.entries()].find(([k]) => k.endsWith(`,${BUNKER_ROW + 2}`))!;
    const x = Number(key.split(',')[0]);
    s.ship.x = x - 2;
    stepGlyphRaid(s, { move: 0, fire: true }, DT, r);
    for (let i = 0; i < 30 && s.shot; i++) stepGlyphRaid(s, idle, DT, r);
    expect(s.bunkers.get(key)).toBe(wear - 1);
  });

  it('the formation marches, drops at the edge and speeds up as it thins', () => {
    const { s, r } = playing();
    const full = marchInterval(s);
    const fy = s.fy;
    for (let i = 0; i < 60 * 30 && s.fy === fy; i++) {
      s.bombs = []; // keep the ship alive
      stepGlyphRaid(s, idle, DT, r);
    }
    expect(s.fy).toBe(fy + 1);
    s.raiders.forEach((x, i) => (x.alive = i === 0));
    expect(marchInterval(s)).toBeLessThan(full / 5);
  });

  it('a bomb on the ship costs a life', () => {
    const { s, r } = playing();
    s.bombs.push({ x: Math.round(s.ship.x) + 2, y: SHIP_ROW - 0.1, style: 0 });
    expect(stepGlyphRaid(s, idle, DT, r)).toContain('die');
    expect(s.lives).toBe(2);
    expect(s.phase).toBe('dying');
  });

  it('raiders reaching the ship row end the game', () => {
    const { s, r } = playing();
    s.fy = SHIP_ROW - raiderY(s, s.raiders[s.raiders.length - 1]!) + s.fy;
    stepGlyphRaid(s, idle, DT, r);
    for (let i = 0; i < 200; i++) stepGlyphRaid(s, idle, DT, r);
    expect(s.phase).toBe('over');
  });

  it('the CPU clears a wave on its own', () => {
    const s = newGlyphRaid(80, 'attract');
    const r = new Random(5);
    let steps = 0;
    while (s.wave === 0 && steps < 60 * 60 * 5) {
      stepGlyphRaid(s, { move: undefined, fire: false }, DT, r);
      steps++;
    }
    expect(s.wave).toBe(1);
  });
});
