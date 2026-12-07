import { describe, expect, it } from 'vitest';
import { Camera3D, CellBuffer, drawVoxels, headless, mergeCells, project, QuarterView, VoxelGrid } from '../src';
import { makeTurnstone } from '../examples/sketches/turnstone';
import { LEVELS } from '../examples/sketches/turnstone/levels';
import { newGame, playSolution, stepGame, type TState } from '../examples/sketches/turnstone/rules';

const level = (name: string) => LEVELS.find((l) => l.name === name)!;
const idle = (s: TState, steps: number) => {
  for (let i = 0; i < steps; i++) stepGame(s, { roll: 0, turn: 0 }, 1 / 60);
};

describe('voxel: quarter views', () => {
  it('turns a quarter at a time and maps back exactly', () => {
    for (let t = 0; t < 4; t++) {
      const v = new QuarterView(6, 4, t);
      const p = v.toView(1.25, 3.5);
      const back = v.toWorld(p.u, p.depth);
      expect(back.x).toBeCloseTo(1.25);
      expect(back.z).toBeCloseTo(3.5);
      expect(v.width).toBe(t % 2 ? 4 : 6);
    }
    // From the right side, what was on the right comes to the front.
    expect(new QuarterView(6, 4, 1).toView(6, 0)).toEqual({ u: 0, depth: 0 });
    expect(new QuarterView(6, 4, 3).turned(1).turn).toBe(0);
  });

  it('collapses a grid along the view: the nearest voxel wins, far blocks line up with near ones', () => {
    const g = new VoxelGrid(4, 2, 4);
    g.set(0, 0, 0, 1);
    g.set(1, 0, 3, 2);
    const front = project(g, new QuarterView(4, 4, 0));
    expect([...front.kind.slice(0, 4)]).toEqual([1, 2, 0, 0]);
    expect([...front.depth.slice(0, 4)]).toEqual([0, 3, -1, -1]);
    const side = project(g, new QuarterView(4, 4, 1));
    expect([...side.kind.slice(0, 4)]).toEqual([1, 0, 0, 2]);
  });

  it('merges filled cells into few rectangles that cover them exactly', () => {
    const g = new VoxelGrid(5, 3, 1);
    g.fill(0, 0, 0, 4, 0, 0, 1);
    g.fill(1, 1, 0, 2, 2, 0, 1);
    const p = project(g, new QuarterView(5, 1, 0));
    const rects = mergeCells(p);
    expect(rects).toEqual([
      { i: 0, j: 0, w: 5, h: 1 },
      { i: 1, j: 1, w: 2, h: 2 },
    ]);
  });

  it('draws voxel fronts on exact 4x2 cell blocks when the camera is flat', () => {
    const g = new VoxelGrid(2, 1, 1);
    g.fill(0, 0, 0, 1, 0, 0, 1);
    const buf = new CellBuffer(12, 4);
    const cam = new Camera3D();
    cam.pivot = [0, 0, 0];
    cam.screenX = 2;
    cam.screenY = 3;
    const n = drawVoxels(buf, g, cam, { style: () => ({ art: ['abcd', 'efgh'], fg: 0xffffffff }), light: () => 1 });
    expect(n).toBe(16);
    expect(buf.toText().split('\n')).toEqual(['            ', '  abcdabcd  ', '  efghefgh  ', '            ']);
  });
});

describe('turnstone', () => {
  for (const l of LEVELS) {
    it(`${l.name}: the solution lights the beacon`, () => {
      const s = playSolution(l);
      expect(s.fell).toBe(false);
      expect(s.won).toBe(true);
    });

    it(`${l.name}: waiting does nothing, and the start is not already won`, () => {
      const s = newGame(l);
      idle(s, 240);
      expect(s.won).toBe(false);
    });
  }

  it('First turn: from the front the gap is real, and rolling right falls into it', () => {
    const s = playSolution(level('First turn'), 'R90', 60);
    expect(s.won).toBe(false);
    expect(s.fell).toBe(true);
  });

  it('Far side: the marble takes the depth of the ledge it rolls onto', () => {
    const s = newGame(level('Far side'));
    expect(s.depth).toBeCloseTo(1.5);
    for (let i = 0; i < 70; i++) stepGame(s, { roll: 1, turn: 0 }, 1 / 60);
    idle(s, 20);
    expect(s.grounded).toBe(true);
    expect(s.depth).toBeCloseTo(8.5);
  });

  it('Freefall: turning is refused while the pillar would box the marble in', () => {
    const s = newGame(level('Freefall'));
    idle(s, 10);
    const ev = stepGame(s, { roll: 0, turn: 1 }, 1 / 60);
    expect(ev).toEqual(['blocked']);
    idle(s, 40);
    expect(s.view.turn).toBe(0);
  });

  it('Domino run: dominoes stand frozen from the side and fall face on, pressing the plate that builds the bridge', () => {
    const l = level('Domino run');
    const s = newGame(l);
    expect(s.props.every((p) => p.frozen)).toBe(true);
    // Roll into them from the side: nothing happens to them.
    for (let i = 0; i < 30; i++) stepGame(s, { roll: -1, turn: 0 }, 1 / 60);
    expect(s.props.every((p) => p.angle === 0)).toBe(true);
    const done = playSolution(l, '< R60 W150');
    expect(done.props.every((p) => Math.abs(p.angle) > 0.5)).toBe(true);
    expect(done.plates[0]!.pressed).toBe(true);
    expect(done.opened.has('bridge')).toBe(true);
  });

  it('Held breath: without the mid-air turn the marble just falls back', () => {
    const s = playSolution(level('Held breath'), 'R25 W10 L30 W200', 0);
    expect(s.plates[0]!.pressed).toBe(true);
    expect(s.won).toBe(false);
  });

  it('every level has a vague motto and three hints that get more specific', () => {
    for (const l of LEVELS) {
      expect(l.motto.length).toBeGreaterThan(5);
      expect(l.hints).toHaveLength(3);
      for (const h of l.hints) expect(h.length).toBeLessThan(120);
    }
  });

  it('Nudge: pushing the frozen-from-the-front iron ball off its shelf builds the bridge', () => {
    const l = level('Nudge');
    const s = newGame(l);
    expect(s.props[0]!.frozen).toBe(true);
    const done = playSolution(l, 'R40 W20 > R60 W150', 0);
    expect(done.plates[0]!.pressed).toBe(true);
    expect(done.opened.has('bridge')).toBe(true);
  });

  it('Relay: the dominoes open the trapdoor, but the weight only drops once you face its plane', () => {
    const l = level('Relay');
    const s = playSolution(l, 'R60 W150', 0);
    expect(s.opened.has('trap')).toBe(true);
    const weight = s.props.find((p) => p.def.kind === 'weight')!;
    expect(weight.frozen).toBe(true);
    expect(s.grid.h - weight.py).toBeCloseTo(11.45, 1);
    expect(s.opened.has('bridge')).toBe(false);
    const done = playSolution(l, 'R60 W150 < W60', 0);
    expect(done.opened.has('bridge')).toBe(true);
  });

  it('shows a hint on H, one more each press, and offers one when stuck', () => {
    const { g, loop } = headless({ cols: 80, rows: 45 }, makeTurnstone({ level: 0 }));
    loop.step(5);
    expect(g.buffer.toText()).toContain(LEVELS[0]!.motto);
    g.input.keyDown('KeyH');
    loop.step(1);
    g.input.keyUp('KeyH');
    loop.step(1);
    expect(g.buffer.toText()).toContain('hint 1/3');
    g.input.keyDown('KeyH');
    loop.step(1);
    g.input.keyUp('KeyH');
    loop.step(1);
    expect(g.buffer.toText()).toContain('hint 2/3');
  });

  it('plays from the title screen without input and draws a frame', () => {
    const { g, loop } = headless({ cols: 80, rows: 45 }, makeTurnstone());
    loop.step(600);
    expect(g.buffer.toText()).toContain('press Enter to play');
  });
});
