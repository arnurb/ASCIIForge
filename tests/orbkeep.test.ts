import { describe, expect, it } from 'vitest';
import { Random } from '../src';
import { BOLT_DAMAGE, HUSK_HP, newOrbkeep, orbsLeft, PLAYER_HP, stepOrbkeep } from '../examples/sketches/orbkeep';

const DT = 1 / 60;
const idle = { move: 0, strafe: 0, turn: 0, fire: false };

function playing() {
  const s = newOrbkeep('play');
  return { s, r: new Random(1) };
}

describe('orbkeep rules', () => {
  it('starts with six orbs, four husks and full health', () => {
    const { s } = playing();
    expect(s.orbs).toHaveLength(6);
    expect(s.husks).toHaveLength(4);
    expect(s.player.hp).toBe(PLAYER_HP);
  });

  it('walls stop the player', () => {
    const { s, r } = playing();
    s.player.angle = Math.PI; // face the west wall
    for (let i = 0; i < 120; i++) stepOrbkeep(s, { ...idle, move: 1 }, DT, r);
    expect(s.player.x).toBeGreaterThan(1.2);
    expect(s.player.x).toBeLessThan(1.3);
  });

  it('walking onto an orb picks it up', () => {
    const { s, r } = playing();
    const orb = s.orbs[0]!;
    s.player.x = orb.x - 0.4;
    s.player.y = orb.y;
    expect(stepOrbkeep(s, idle, DT, r)).toContain('orb');
    expect(orb.taken).toBe(true);
    expect(orbsLeft(s)).toBe(5);
  });

  it('gathering the last orb wins', () => {
    const { s, r } = playing();
    s.orbs.forEach((o, i) => (o.taken = i > 0));
    const orb = s.orbs[0]!;
    s.player.x = orb.x;
    s.player.y = orb.y;
    expect(stepOrbkeep(s, idle, DT, r)).toContain('won');
    expect(s.phase).toBe('won');
  });

  it(`a husk takes ${HUSK_HP} hits from the staff`, () => {
    const { s, r } = playing();
    const h = s.husks[0]!;
    s.player.x = h.x - 3;
    s.player.y = h.y;
    s.player.angle = 0;
    s.husks.forEach((o) => o !== h && (o.state = 'dead'));
    const events: string[] = [];
    for (let i = 0; i < 60 * 3 && h.state !== 'dead'; i++) events.push(...stepOrbkeep(s, { ...idle, fire: true }, DT, r));
    expect(events.filter((e) => e === 'hit')).toHaveLength(HUSK_HP - 1);
    expect(events).toContain('kill');
    expect(s.kills).toBe(1);
  });

  it('missing does nothing to a husk', () => {
    const { s, r } = playing();
    const h = s.husks[0]!;
    s.player.x = h.x - 3;
    s.player.y = h.y;
    s.player.angle = Math.PI / 4;
    stepOrbkeep(s, { ...idle, fire: true }, DT, r);
    expect(h.hp).toBe(HUSK_HP);
  });

  it('a husk that sees the player throws bolts that hurt', () => {
    const { s, r } = playing();
    const h = s.husks[0]!;
    s.player.x = h.x - 4;
    s.player.y = h.y;
    const events: string[] = [];
    for (let i = 0; i < 60 * 4 && !events.includes('hurt'); i++) events.push(...stepOrbkeep(s, idle, DT, r));
    expect(events).toContain('alert');
    expect(events).toContain('bolt');
    expect(events).toContain('hurt');
    expect(s.player.hp).toBe(PLAYER_HP - BOLT_DAMAGE);
  });

  it('running out of health ends the game', () => {
    const { s, r } = playing();
    s.player.hp = 1;
    s.bolts.push({ x: s.player.x + 0.2, y: s.player.y, dx: -1, dy: 0, life: 1 });
    expect(stepOrbkeep(s, idle, DT, r)).toContain('dead');
    expect(s.phase).toBe('dead');
  });

  it('husks out of sight find their way to the player', () => {
    const { s, r } = playing();
    const h = s.husks[0]!; // in the brick crypt, through a doorway from the hall
    h.state = 'chase';
    s.husks.forEach((o) => o !== h && (o.state = 'dead'));
    s.god = true;
    const start = Math.hypot(h.x - s.player.x, h.y - s.player.y);
    for (let i = 0; i < 60 * 20; i++) stepOrbkeep(s, idle, DT, r);
    expect(Math.hypot(h.x - s.player.x, h.y - s.player.y)).toBeLessThan(Math.min(start, 7.5));
  });

  it('the CPU gathers every orb on its own', () => {
    const s = newOrbkeep('attract');
    const r = new Random(3);
    for (let i = 0; i < 60 * 120 && s.phase === 'play'; i++) stepOrbkeep(s, undefined, DT, r);
    expect(s.phase).toBe('won');
  });
});
