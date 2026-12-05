import type { GridMap, Point } from '../physics/grid';

/**
 * Pathfinding on a GridMap: breadth-first flow fields that many walkers can
 * share, single paths, and paths to the nearest free side of a building.
 */

/**
 * Breadth-first distances (in 4-way steps) from cell (cx, cy) to every open
 * cell; -1 where unreachable. One field lets many walkers home in on the same
 * target: each steps to its neighbor with the smallest distance (see downhill()).
 */
export function flowField(map: GridMap, cx: number, cy: number, out?: Int32Array): Int32Array {
  return flowFieldFrom(map, map.solidCell(cx, cy) ? [] : [cy * map.w + cx], out);
}

/**
 * A flow field with several targets at once: distances to the nearest of the
 * seed cells (given as indices, y * w + x). Solid seeds are skipped. Use it to
 * walk to whichever side of a building or ore vein is closest.
 */
export function flowFieldFrom(map: GridMap, seeds: Iterable<number>, out?: Int32Array): Int32Array {
  const field = out ?? new Int32Array(map.w * map.h);
  field.fill(-1);
  const queue = new Int32Array(map.w * map.h);
  let head = 0;
  let tail = 0;
  for (const i of seeds) {
    if (i < 0 || i >= map.w * map.h || map.cells[i] !== 0 || field[i] !== -1) continue;
    field[i] = 0;
    queue[tail++] = i;
  }
  while (head < tail) {
    const i = queue[head++]!;
    const x = i % map.w;
    const y = (i - x) / map.w;
    const d = field[i]! + 1;
    const visit = (nx: number, ny: number) => {
      if (map.solidCell(nx, ny)) return;
      const j = ny * map.w + nx;
      if (field[j] !== -1) return;
      field[j] = d;
      queue[tail++] = j;
    };
    visit(x + 1, y);
    visit(x - 1, y);
    visit(x, y + 1);
    visit(x, y - 1);
  }
  return field;
}

/** Indices of the open cells inside or touching (8-way) the rectangle of cells x, y, w, h. */
export function cellsAround(map: GridMap, x: number, y: number, w = 1, h = 1): number[] {
  const out: number[] = [];
  for (let cy = y - 1; cy <= y + h; cy++) {
    for (let cx = x - 1; cx <= x + w; cx++) if (!map.solidCell(cx, cy)) out.push(cy * map.w + cx);
  }
  return out;
}

/**
 * Waypoints from (fx, fy) to the nearest open cell inside or touching the
 * rectangle of cells (x, y, w, h), such as a tree, a building or a spot on
 * the map. Empty when already there; undefined when no side can be reached.
 */
export function findPathNear(map: GridMap, fx: number, fy: number, x: number, y: number, w = 1, h = 1): Point[] | undefined {
  const field = flowFieldFrom(map, cellsAround(map, x, y, w, h));
  const startD = field[Math.floor(fy) * map.w + Math.floor(fx)] ?? -1;
  if (startD < 0) return undefined;
  const path: Point[] = [];
  let p: Point | undefined = { x: fx, y: fy };
  while ((p = downhill(map, field, p.x, p.y))) path.push(p);
  return path;
}

const NEIGHBORS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
] as const;

/**
 * The neighboring cell (8-way, no cutting wall corners) one step closer to the
 * field's target, as a world point at its center. Undefined at the target or
 * when unreachable.
 */
export function downhill(map: GridMap, field: Int32Array, x: number, y: number): Point | undefined {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const here = field[cy * map.w + cx] ?? -1;
  if (here <= 0) return undefined;
  let best: Point | undefined;
  let bestD = here;
  for (const [ox, oy] of NEIGHBORS) {
    const nx = cx + ox;
    const ny = cy + oy;
    if (map.solidCell(nx, ny)) continue;
    if (ox !== 0 && oy !== 0 && (map.solidCell(cx + ox, cy) || map.solidCell(cx, cy + oy))) continue;
    const d = field[ny * map.w + nx]!;
    if (d >= 0 && d < bestD) {
      bestD = d;
      best = { x: nx + 0.5, y: ny + 0.5 };
    }
  }
  return best;
}

/** Cell-center waypoints from (fx, fy) to (tx, ty), excluding the start; undefined if unreachable. */
export function findPath(map: GridMap, fx: number, fy: number, tx: number, ty: number): Point[] | undefined {
  const field = flowField(map, Math.floor(tx), Math.floor(ty));
  const startD = field[Math.floor(fy) * map.w + Math.floor(fx)] ?? -1;
  if (startD < 0) return undefined;
  const path: Point[] = [];
  let p: Point | undefined = { x: fx, y: fy };
  while ((p = downhill(map, field, p.x, p.y))) path.push(p);
  return path;
}
