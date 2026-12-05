/**
 * A tile grid for top-down and raycast worlds, plus the physical queries
 * games need on it: ray casts (DDA), line of sight and sliding circle
 * movement. Pathfinding over the same grid lives in nav/. World units are tiles: cell (cx, cy) covers [cx, cx+1) x [cy, cy+1),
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
