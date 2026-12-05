import { describe, expect, it } from 'vitest';
import { castRay, CellBuffer, downhill, findPath, flowField, GridMap, lineOfSight, moveCircle, Raycaster, rgb } from '../src';

const ROOM = [
  '#########',
  '#.......#',
  '#..=....#',
  '#.......#',
  '#########',
];

describe('grid map', () => {
  const map = GridMap.parse(ROOM, '#=');

  it('parses walls by character and finds markers', () => {
    expect(map.w).toBe(9);
    expect(map.h).toBe(5);
    expect(map.tile(3, 2)).toBe('='.codePointAt(0));
    expect(map.solidCell(1, 1)).toBe(false);
    expect(map.solidCell(-1, 0)).toBe(true);
    expect(GridMap.parse(['#P.#'], '#').find('P')).toEqual([{ x: 1.5, y: 0.5 }]);
  });

  it('casts rays to the first wall with the right face and distance', () => {
    const east = castRay(map, 1.5, 1.5, 1, 0);
    expect(east.hit).toBe(true);
    expect(east.dist).toBeCloseTo(6.5);
    expect(east.side).toBe(0);
    expect(east.tile).toBe('#'.codePointAt(0));
    const toPillar = castRay(map, 3.5, 3.5, 0, -1);
    expect(toPillar.dist).toBeCloseTo(0.5);
    expect(toPillar.side).toBe(1);
    expect(toPillar.tile).toBe('='.codePointAt(0));
    const diag = castRay(map, 1.5, 1.5, Math.SQRT1_2, Math.SQRT1_2);
    expect(diag.dist).toBeCloseTo(2.5 * Math.SQRT2); // the south wall at y = 4
  });

  it('checks line of sight around a pillar', () => {
    expect(lineOfSight(map, 1.5, 2.5, 7.5, 2.5)).toBe(false);
    expect(lineOfSight(map, 1.5, 1.5, 7.5, 1.5)).toBe(true);
  });

  it('slides a circle along a wall instead of stopping', () => {
    const p = { x: 1.5, y: 1.4 };
    for (let i = 0; i < 20; i++) moveCircle(map, p, 0.1, -0.1, 0.25);
    expect(p.y).toBeCloseTo(1.25, 2);
    expect(p.x).toBeGreaterThan(3);
  });

  it('finds paths around walls with a flow field', () => {
    const field = flowField(map, 7, 2);
    expect(field[2 * map.w + 3]).toBe(-1); // wall
    expect(field[2 * map.w + 2]).toBe(7); // around the pillar
    const path = findPath(map, 2.5, 2.5, 7.5, 2.5)!;
    expect(path.at(-1)).toEqual({ x: 7.5, y: 2.5 });
    expect(path.every((q) => !map.solid(q.x, q.y))).toBe(true);
    expect(downhill(map, field, 7.5, 2.5)).toBeUndefined();
  });
});

describe('raycaster', () => {
  const map = GridMap.parse(ROOM, '#=');
  const view = { x: 0, y: 0, w: 40, h: 20 };

  it('draws nearer walls taller, and fills the column depth buffer', () => {
    const rc = new Raycaster();
    const buf = new CellBuffer(40, 20);
    const wallRows = (col: number) => {
      let n = 0;
      for (let y = 0; y < 20; y++) if (Number.isFinite(buf.depth[y * 40 + col]!)) n++;
      return n;
    };
    rc.render(buf, map, { x: 1.5, y: 3.5, angle: -Math.PI / 2 }, view);
    const near = wallRows(20);
    rc.render(buf, map, { x: 1.5, y: 3.5, angle: 0 }, view);
    const far = wallRows(20);
    expect(near).toBeGreaterThan(far);
    expect(rc.zbuffer[20]).toBeCloseTo(8 - 1.5, 1);
  });

  it('hides sprites behind walls and shows them in the open', () => {
    const rc = new Raycaster();
    const buf = new CellBuffer(40, 20);
    const cam = { x: 1.5, y: 2.5, angle: 0 };
    const sprite = { x: 6.5, y: 2.5, art: [['XX', 'XX']], height: 0.8, color: rgb(255, 0, 0) };
    rc.render(buf, map, cam, view);
    rc.drawSprites(buf, cam, [sprite], view);
    expect(buf.toText()).not.toContain('X'); // the '=' pillar is in the way
    const open = { ...cam, y: 1.5 };
    rc.render(buf, map, open, view);
    rc.drawSprites(buf, open, [{ ...sprite, y: 1.5 }], view);
    expect(buf.toText()).toContain('X');
  });
});
