/**
 * A tile grid for raycast worlds, plus the queries games need on it: ray casts
 * (DDA), line of sight, sliding circle movement and BFS flow fields for
 * pathfinding. World units are tiles: cell (cx, cy) covers [cx, cx+1) x [cy, cy+1),
 * x grows east and y grows south. Angles are radians, 0 = east, growing clockwise
 * on the map (toward +y).
 */

export interface Point {
  x: number;
  y: number;
}

export class GridMap {
  readonly w: number;
  readonly h: number;
  /** Code point of the wall in each cell; 0 means open floor. */
  readonly cells: Uint32Array;
  private readonly rows: readonly string[];

  constructor(w: number, h: number, cells?: Uint32Array, rows: readonly string[] = []) {
    this.w = w;
    this.h = h;
    this.cells = cells ?? new Uint32Array(w * h);
    this.rows = rows;
  }

  /**
   * Build a map from text rows. Characters in `walls` are solid and keep their
   * character as the tile (so '#' and '=' can look different); everything else
   * is open floor and can be used as a marker (see find()).
   */
  static parse(rows: readonly string[], walls = '#'): GridMap {
    const h = rows.length;
    const w = Math.max(...rows.map((r) => r.length));
    const cells = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) {
      const row = rows[y]!;
      for (let x = 0; x < w; x++) {
        const ch = row[x] ?? ' ';
        if (walls.includes(ch)) cells[y * w + x] = ch.codePointAt(0)!;
      }
    }
    return new GridMap(w, h, cells, rows);
  }

  /** Centers of every cell holding `ch` in the source rows, in reading order. */
  find(ch: string): Point[] {
    const out: Point[] = [];
    this.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === ch) out.push({ x: x + 0.5, y: y + 0.5 });
    });
    return out;
  }

  /** Wall code point at a cell; outside the map counts as a wall (-1). */
  tile(cx: number, cy: number): number {
    if (cx < 0 || cy < 0 || cx >= this.w || cy >= this.h) return -1;
    return this.cells[cy * this.w + cx]!;
  }

  /** True when the cell is a wall or outside the map. */
  solidCell(cx: number, cy: number): boolean {
    return this.tile(cx, cy) !== 0;
  }

  /** True when the world point is inside a wall. */
  solid(x: number, y: number): boolean {
    return this.solidCell(Math.floor(x), Math.floor(y));
  }
}

export interface RayHit {
  hit: boolean;
  /**
   * Distance along the ray in units of the ray direction's length. With a unit
   * direction this is Euclidean distance; with camera rays (dir + plane * x)
   * it is the perpendicular distance that keeps walls from bulging.
   */
  dist: number;
  /** Wall code point, or -1 for the map edge. */
  tile: number;
  /** 0 when the ray crossed a vertical grid line (east/west face), 1 for north/south. */
  side: 0 | 1;
  /** Where along the wall face the ray landed, 0..1. */
  u: number;
  cx: number;
  cy: number;
}

export function newRayHit(): RayHit {
  return { hit: false, dist: Infinity, tile: 0, side: 0, u: 0, cx: 0, cy: 0 };
}

/**
 * Cast a ray from (ox, oy) along (dx, dy) through the grid with DDA and report
 * the first wall. Pass `out` to avoid allocating in render loops.
 */
export function castRay(map: GridMap, ox: number, oy: number, dx: number, dy: number, maxDist = 64, out = newRayHit()): RayHit {
  let cx = Math.floor(ox);
  let cy = Math.floor(oy);
  const ddx = dx === 0 ? Infinity : Math.abs(1 / dx);
  const ddy = dy === 0 ? Infinity : Math.abs(1 / dy);
  const sx = dx < 0 ? -1 : 1;
  const sy = dy < 0 ? -1 : 1;
  let tx = dx < 0 ? (ox - cx) * ddx : (cx + 1 - ox) * ddx;
  let ty = dy < 0 ? (oy - cy) * ddy : (cy + 1 - oy) * ddy;
  let side: 0 | 1 = 0;
  let dist = 0;
  out.hit = false;
  for (let i = 0; i < 4096; i++) {
    if (tx < ty) {
      dist = tx;
      tx += ddx;
      cx += sx;
      side = 0;
    } else {
      dist = ty;
      ty += ddy;
      cy += sy;
      side = 1;
    }
    if (dist > maxDist) break;
    const t = map.tile(cx, cy);
    if (t !== 0) {
      out.hit = true;
      out.dist = dist;
      out.tile = t;
      out.side = side;
      out.cx = cx;
      out.cy = cy;
      const along = side === 0 ? oy + dist * dy : ox + dist * dx;
      let u = along - Math.floor(along);
      // Keep textures reading left to right from the viewer's side.
      if ((side === 0 && dx < 0) || (side === 1 && dy > 0)) u = 1 - u;
      out.u = u;
      return out;
    }
  }
  out.dist = Infinity;
  out.tile = 0;
  return out;
}

const scratch = newRayHit();

/** True when nothing solid lies on the straight line between two points. */
export function lineOfSight(map: GridMap, ax: number, ay: number, bx: number, by: number): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return true;
  const hit = castRay(map, ax, ay, dx / len, dy / len, len, scratch);
  return !hit.hit || hit.dist >= len;
}

/**
 * Move a circle of `radius` by (dx, dy), sliding along walls. Axes resolve
 * separately so a diagonal push into a wall keeps the parallel part.
 * Keep each step shorter than the radius. Returns true if anything blocked it.
 */
export function moveCircle(map: GridMap, p: Point, dx: number, dy: number, radius: number): boolean {
  let blocked = false;
  const fits = (x: number, y: number) =>
    !map.solid(x - radius, y - radius) &&
    !map.solid(x + radius, y - radius) &&
    !map.solid(x - radius, y + radius) &&
    !map.solid(x + radius, y + radius);
  if (dx !== 0) {
    if (fits(p.x + dx, p.y)) p.x += dx;
    else {
      // Slide flush against the wall.
      p.x = dx > 0 ? Math.floor(p.x + radius + dx) - radius - 1e-4 : Math.floor(p.x - radius + dx) + 1 + radius + 1e-4;
      if (!fits(p.x, p.y)) p.x -= dx; // fallback, should not happen with small steps
      blocked = true;
    }
  }
  if (dy !== 0) {
    if (fits(p.x, p.y + dy)) p.y += dy;
    else {
      p.y = dy > 0 ? Math.floor(p.y + radius + dy) - radius - 1e-4 : Math.floor(p.y - radius + dy) + 1 + radius + 1e-4;
      if (!fits(p.x, p.y)) p.y -= dy;
      blocked = true;
    }
  }
  return blocked;
}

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

/** Smallest signed difference b - a between two angles, in (-PI, PI]. */
export function angleDelta(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}
