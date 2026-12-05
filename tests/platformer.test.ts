import { describe, expect, it } from 'vitest';
import {
  Checkpoints,
  collect,
  FollowCamera,
  MovingPlatform,
  moveBody,
  newBody,
  Patroller,
  PlatformerController,
  stomp,
  Tile,
  TileMap,
} from '../src';

const DT = 1 / 60;
const idle = { x: 0, jump: false, jumpHeld: false };

function level(rows: string[]) {
  return TileMap.parse(rows);
}

/** Put a 1x2 body standing at column x on top of row `floor`. */
function standing(x: number, floor: number) {
  return newBody(x, floor - 2, 0.8, 1.8);
}

function settle(map: TileMap, b: ReturnType<typeof newBody>, c: PlatformerController, steps = 30) {
  for (let i = 0; i < steps; i++) c.step(b, map, idle, DT);
}

describe('TileMap', () => {
  it('parses tiles and markers', () => {
    const { map, markers } = level(['..P..', '#-^/\\']);
    expect(map.w).toBe(5);
    expect(map.get(0, 1)).toBe(Tile.Solid);
    expect(map.get(1, 1)).toBe(Tile.OneWay);
    expect(map.get(2, 1)).toBe(Tile.Hazard);
    expect(map.get(3, 1)).toBe(Tile.SlopeUp);
    expect(map.get(4, 1)).toBe(Tile.SlopeDown);
    expect(map.glyph(0, 1)).toBe('#');
    expect(markers).toEqual([{ ch: 'P', x: 2, y: 0 }]);
    expect(map.get(-1, 0)).toBe(Tile.Solid);
    expect(map.get(0, 9)).toBe(Tile.Empty);
    expect(map.slopeFloor(3, 1, 3.25)).toBeCloseTo(1.75);
    expect(map.slopeFloor(4, 1, 4.25)).toBeCloseTo(1.25);
  });
});

describe('moveBody and PlatformerController', () => {
  const flat = level(['..........', '..........', '..........', '..........', '..........', '##########']);

  it('falls onto the floor and stands there', () => {
    const b = newBody(3, 0, 0.8, 1.8);
    const c = new PlatformerController();
    settle(flat.map, b, c, 60);
    expect(b.onGround).toBe(true);
    expect(b.y + b.h).toBeCloseTo(5);
  });

  it('walls stop running', () => {
    const { map } = level(['......#', '......#', '......#', '#######']);
    const b = standing(1, 3);
    const c = new PlatformerController();
    for (let i = 0; i < 120; i++) c.step(b, map, { ...idle, x: 1 }, DT);
    expect(b.x + b.w).toBeCloseTo(6);
    expect(b.hitWall).toBe(1);
  });

  it('a held jump goes higher than a tapped one, and reaches the tuned height', () => {
    const peak = (holdSteps: number) => {
      const b = standing(3, 5);
      const c = new PlatformerController();
      settle(flat.map, b, c);
      const start = b.y;
      let top = b.y;
      for (let i = 0; i < 80; i++) {
        c.step(b, flat.map, { x: 0, jump: i === 0, jumpHeld: i < holdSteps }, DT);
        top = Math.min(top, b.y);
      }
      return start - top;
    };
    const full = peak(80);
    const hop = peak(3);
    expect(full).toBeGreaterThan(4.2);
    expect(full).toBeLessThan(4.8);
    expect(hop).toBeLessThan(full * 0.5);
  });

  it('coyote time: jumping just after running off a ledge still works', () => {
    const { map } = level(['..........', '..........', '..........', '..........', '####......', '..........', '..........', '..........']);
    const b = standing(2.5, 4);
    const c = new PlatformerController();
    settle(map, b, c);
    let steps = 0;
    while (b.onGround && steps++ < 200) c.step(b, map, { ...idle, x: 1 }, DT);
    expect(b.onGround).toBe(false);
    c.step(b, map, { x: 1, jump: false, jumpHeld: false }, DT);
    c.step(b, map, { x: 1, jump: true, jumpHeld: true }, DT);
    expect(b.vy).toBeLessThan(-10);
    // Too late: well past the coyote window.
    const late = standing(2.5, 4);
    const c2 = new PlatformerController();
    settle(map, late, c2);
    while (late.onGround) c2.step(late, map, { ...idle, x: 1 }, DT);
    for (let i = 0; i < 12; i++) c2.step(late, map, { ...idle, x: 1 }, DT);
    c2.step(late, map, { x: 1, jump: true, jumpHeld: true }, DT);
    expect(late.vy).toBeGreaterThan(0);
  });

  it('jump buffering: a jump pressed just before landing fires on landing', () => {
    const b = newBody(3, 0, 0.8, 1.8);
    const c = new PlatformerController();
    let pressed = false;
    let jumped = false;
    for (let i = 0; i < 120 && !jumped; i++) {
      // Press once when about 0.05 s from the floor.
      const press = !pressed && !b.onGround && b.vy > 0 && b.y + b.h > 5 - b.vy * 0.05;
      if (press) pressed = true;
      jumped = c.step(b, flat.map, { x: 0, jump: press, jumpHeld: true }, DT).jumped;
    }
    expect(pressed).toBe(true);
    expect(jumped).toBe(true);
  });

  it('ledges hold from above, let you jump up through, and drop with down + jump', () => {
    const { map } = level(['..........', '..........', '...----...', '..........', '..........', '##########']);
    const b = standing(4, 5);
    const c = new PlatformerController();
    settle(map, b, c);
    c.step(b, map, { x: 0, jump: true, jumpHeld: true }, DT);
    for (let i = 0; i < 80; i++) c.step(b, map, { x: 0, jump: false, jumpHeld: true }, DT);
    expect(b.onGround).toBe(true);
    expect(b.ground).toBe('ledge');
    expect(b.y + b.h).toBeCloseTo(2);
    expect(c.step(b, map, { x: 0, jump: true, jumpHeld: true, down: true }, DT).dropped).toBe(true);
    settle(map, b, c, 60);
    expect(b.y + b.h).toBeCloseTo(5);
  });

  it('runs up and down ramps without jumping', () => {
    const { map } = level([
      '..............',
      '..............',
      '..............',
      '...../##\\.....',
      '..../####\\....',
      '##############',
    ]);
    const b = standing(1, 5);
    const c = new PlatformerController();
    settle(map, b, c);
    let top = b.y + b.h;
    for (let i = 0; i < 90; i++) {
      c.step(b, map, { ...idle, x: 1 }, DT);
      top = Math.min(top, b.y + b.h);
    }
    expect(top).toBeCloseTo(3); // climbed to the top of the hill
    expect(b.x).toBeGreaterThan(9); // and over, down the far side
    expect(b.onGround).toBe(true);
    expect(b.y + b.h).toBeCloseTo(5);
  });

  it('lands on a long ramp from a jump and runs up it, never stuck in its footing', () => {
    const { map } = level([
      '....................',
      '....................',
      '............../#####',
      '............./######',
      '............/#######',
      '.........../########',
      '........../#########',
      '####################',
    ]);
    const b = standing(1, 7);
    const c = new PlatformerController();
    settle(map, b, c);
    let crushed = false;
    for (let i = 0; i < 120; i++) {
      c.step(b, map, { x: 1, jump: i === 10, jumpHeld: true }, DT);
      crushed ||= b.crushed;
    }
    expect(crushed).toBe(false);
    expect(b.onGround).toBe(true);
    expect(b.y + b.h).toBeCloseTo(2);
    expect(b.x).toBeGreaterThan(15);
  });

  it('a moving platform carries its rider', () => {
    const { map } = level(['....................', '....................', '....................', '....................', '....................']);
    const p = new MovingPlatform(4, 2, 4, 12, 4, { speed: 5, wait: 0 });
    const b = newBody(3, 2.2, 0.8, 1.8);
    const c = new PlatformerController();
    let offset = 0;
    for (let i = 0; i < 60; i++) {
      p.step(DT);
      c.step(b, map, idle, DT, { platforms: [p] });
      if (i === 20) offset = b.x - p.x;
    }
    expect(b.onGround).toBe(true);
    expect(b.ground).toBe('platform');
    expect(b.x - p.x).toBeCloseTo(offset, 5);
    expect(p.x).toBeGreaterThan(5);
  });

  it('platforms on rails stop at walls', () => {
    const { map } = level(['#........#', '..........']);
    const p = MovingPlatform.alongRail(map, 3, 0, 2, 'x');
    expect(p.x0).toBe(1);
    expect(p.x1).toBe(7);
  });

  it('patrollers turn at walls and ledges', () => {
    const { map } = level(['#.........', '#.........', '######....']);
    const e = new Patroller(3, 1, 1, 1, { speed: 4, dir: 1 });
    let minX = 9;
    let maxX = 0;
    for (let i = 0; i < 400; i++) {
      e.step(map, DT);
      minX = Math.min(minX, e.body.x);
      maxX = Math.max(maxX, e.body.x + e.body.w);
    }
    expect(e.body.y + e.body.h).toBeCloseTo(2);
    expect(minX).toBeCloseTo(1, 1);
    expect(maxX).toBeLessThan(6.3);
    expect(maxX).toBeGreaterThan(5.5);
  });

  it('stomps from above, hurts from the side', () => {
    const enemy = { x: 5, y: 5, w: 2, h: 1 };
    const falling = newBody(5.5, 3.3, 0.8, 1.8);
    falling.vy = 10;
    expect(stomp(falling, 4.9, enemy)).toBe('stomp');
    const side = newBody(4.5, 4.2, 0.8, 1.8);
    expect(stomp(side, 6, enemy)).toBe('hit');
    expect(stomp(newBody(0, 0, 1, 1), 1, enemy)).toBeUndefined();
  });

  it('collect and checkpoints', () => {
    const items = [{ x: 1, y: 1, w: 1, h: 1, taken: false }, { x: 5, y: 1, w: 1, h: 1, taken: false }];
    expect(collect({ x: 0.5, y: 0.5, w: 1, h: 1 }, items)).toHaveLength(1);
    expect(collect({ x: 0.5, y: 0.5, w: 1, h: 1 }, items)).toHaveLength(0);
    const cps = new Checkpoints(0, 0);
    cps.add(10, 2);
    expect(cps.spawn).toEqual({ x: 0, y: 0 });
    expect(cps.touch({ x: 10, y: 2, w: 1, h: 1 })).toBeDefined();
    expect(cps.spawn).toEqual({ x: 10, y: 2 });
  });

  it('moveBody alone resolves a fast fall without tunnelling', () => {
    const { map } = level(['.....', '.....', '.....', '.....', '#####']);
    const b = newBody(1, 0, 0.8, 1.8);
    b.vy = 300;
    moveBody(map, b, DT);
    expect(b.onGround).toBe(true);
    expect(b.y + b.h).toBeCloseTo(4);
  });
});

describe('FollowCamera', () => {
  it('stays inside the level and follows the target', () => {
    const cam = new FollowCamera(20, 10, 100, 30);
    cam.snapTo(2, 2);
    expect(cam.x).toBe(0);
    expect(cam.y).toBe(0);
    for (let i = 0; i < 300; i++) cam.follow(60, 20, DT, 1, true);
    expect(cam.x + 10).toBeGreaterThan(55);
    expect(cam.x + 10).toBeLessThan(75);
    cam.snapTo(99, 29);
    expect(cam.x).toBe(80);
    expect(cam.y).toBe(20);
  });
});
