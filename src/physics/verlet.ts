/**
 * Verlet points and sticks: ropes, chains, cloth and soft things. Each point
 * remembers where it was last step, so velocity is implicit and constraints
 * can simply move points. Sticks keep two points at a set distance; pinned
 * points stay put. Sticks stretched past their tear limit break, so cloth
 * can be cut or torn.
 *
 * Use the same square world units as RigidWorld (a row is 2 units) so a
 * cloth hangs the same on screen in every direction. y grows downward.
 */

export interface VerletPoint {
  x: number;
  y: number;
  px: number;
  py: number;
  pinned: boolean;
  /** 1 / mass; heavier points (weights on a rope) swing the rest. */
  invMass: number;
  /** Anything the game wants: a letter for cloth, a link glyph for chains. */
  tag?: string;
}

export interface Stick {
  a: VerletPoint;
  b: VerletPoint;
  length: number;
  /** Stretch ratio past which the stick breaks; Infinity never tears. */
  tear: number;
  /** 1 = rigid, lower = springy. */
  stiffness: number;
}

export interface Circle {
  x: number;
  y: number;
  r: number;
}

export interface VerletOptions {
  gravity?: number;
  /** Constraint passes per step: more makes ropes less stretchy. Default 8. */
  iterations?: number;
  /** Fraction of velocity kept each step. Default 0.995. */
  damping?: number;
  /** Points are kept inside this box when set. */
  bounds?: { x: number; y: number; w: number; h: number };
}

export interface ClothOptions {
  /** Columns and rows of points. */
  cols: number;
  rows: number;
  /** Spacing between points across and down. */
  dx: number;
  dy: number;
  /** Which points in the top row are pinned. Default every point in the top row. */
  pin?: (col: number, row: number) => boolean;
  tear?: number;
  /** Letter on each point, for drawing cloth out of text. */
  letter?: (col: number, row: number) => string;
}

export class VerletWorld {
  points: VerletPoint[] = [];
  sticks: Stick[] = [];
  gravity: number;
  iterations: number;
  damping: number;
  bounds: { x: number; y: number; w: number; h: number } | undefined;
  /** A force field added to every free point each step, such as wind: (point, time) => [ax, ay]. */
  force: ((p: VerletPoint, time: number) => [number, number]) | undefined;
  /** Circles points cannot enter (boulders, the mouse ball, rigid bodies). */
  colliders: Circle[] = [];
  time = 0;

  constructor(options: VerletOptions = {}) {
    this.gravity = options.gravity ?? 30;
    this.iterations = options.iterations ?? 8;
    this.damping = options.damping ?? 0.995;
    this.bounds = options.bounds;
  }

  addPoint(x: number, y: number, options: { pinned?: boolean; mass?: number; tag?: string } = {}): VerletPoint {
    const p: VerletPoint = { x, y, px: x, py: y, pinned: options.pinned ?? false, invMass: 1 / (options.mass ?? 1), tag: options.tag };
    this.points.push(p);
    return p;
  }

  addStick(a: VerletPoint, b: VerletPoint, options: { tear?: number; stiffness?: number; length?: number } = {}): Stick {
    const s: Stick = { a, b, length: options.length ?? Math.hypot(b.x - a.x, b.y - a.y), tear: options.tear ?? Infinity, stiffness: options.stiffness ?? 1 };
    this.sticks.push(s);
    return s;
  }

  /**
   * A rope of `segments` links from (x, y) hanging along (dx, dy) per link.
   * The first point is pinned; an optional weight hangs on the last one.
   */
  rope(x: number, y: number, segments: number, dx: number, dy: number, options: { weight?: number; tear?: number; tag?: string } = {}): VerletPoint[] {
    const pts: VerletPoint[] = [this.addPoint(x, y, { pinned: true, tag: options.tag })];
    for (let i = 1; i <= segments; i++) {
      const last = i === segments;
      const p = this.addPoint(x + dx * i, y + dy * i, { mass: last ? (options.weight ?? 1) : 1, tag: options.tag });
      this.addStick(pts[i - 1]!, p, { tear: options.tear });
      pts.push(p);
    }
    return pts;
  }

  /** A grid of points joined across and down, pinned along the top by default. Returns points by row. */
  cloth(x: number, y: number, o: ClothOptions): VerletPoint[][] {
    const grid: VerletPoint[][] = [];
    for (let r = 0; r < o.rows; r++) {
      const row: VerletPoint[] = [];
      for (let c = 0; c < o.cols; c++) {
        const pinned = o.pin ? o.pin(c, r) : r === 0;
        const p = this.addPoint(x + c * o.dx, y + r * o.dy, { pinned, tag: o.letter?.(c, r) });
        if (c > 0) this.addStick(row[c - 1]!, p, { tear: o.tear });
        if (r > 0) this.addStick(grid[r - 1]![c]!, p, { tear: o.tear });
        row.push(p);
      }
      grid.push(row);
    }
    return grid;
  }

  /** The free point nearest (x, y) within `radius`, for grabbing with the mouse. */
  nearest(x: number, y: number, radius = Infinity, includePinned = false): VerletPoint | undefined {
    let best: VerletPoint | undefined;
    let bestD = radius;
    for (const p of this.points) {
      if (p.pinned && !includePinned) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** Remove every stick whose middle lies within `radius` of (x, y): cutting with a blade. Returns how many broke. */
  cut(x: number, y: number, radius: number): number {
    const before = this.sticks.length;
    this.sticks = this.sticks.filter((s) => Math.hypot((s.a.x + s.b.x) / 2 - x, (s.a.y + s.b.y) / 2 - y) > radius);
    return before - this.sticks.length;
  }

  /** Remove points (and their sticks) that match. */
  removePoints(match: (p: VerletPoint) => boolean): void {
    const gone = new Set(this.points.filter(match));
    if (!gone.size) return;
    this.points = this.points.filter((p) => !gone.has(p));
    this.sticks = this.sticks.filter((s) => !gone.has(s.a) && !gone.has(s.b));
  }

  step(dt: number): void {
    this.time += dt;
    const dt2 = dt * dt;
    for (const p of this.points) {
      if (p.pinned) {
        p.px = p.x;
        p.py = p.y;
        continue;
      }
      let ax = 0;
      let ay = this.gravity;
      if (this.force) {
        const [fx, fy] = this.force(p, this.time);
        ax += fx;
        ay += fy;
      }
      const vx = (p.x - p.px) * this.damping;
      const vy = (p.y - p.py) * this.damping;
      p.px = p.x;
      p.py = p.y;
      p.x += vx + ax * dt2;
      p.y += vy + ay * dt2;
    }
    for (let it = 0; it < this.iterations; it++) {
      for (const s of this.sticks) {
        const dx = s.b.x - s.a.x;
        const dy = s.b.y - s.a.y;
        const d = Math.hypot(dx, dy) || 1e-9;
        const wa = s.a.pinned ? 0 : s.a.invMass;
        const wb = s.b.pinned ? 0 : s.b.invMass;
        const w = wa + wb;
        if (w === 0) continue;
        const diff = ((d - s.length) / d) * s.stiffness;
        s.a.x += dx * diff * (wa / w);
        s.a.y += dy * diff * (wa / w);
        s.b.x -= dx * diff * (wb / w);
        s.b.y -= dy * diff * (wb / w);
      }
      this.collide();
    }
    // Tear sticks that ended the step stretched too far.
    if (this.sticks.some((s) => s.tear !== Infinity)) {
      this.sticks = this.sticks.filter((s) => s.tear === Infinity || Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) <= s.length * s.tear);
    }
  }

  private collide(): void {
    const bb = this.bounds;
    for (const p of this.points) {
      if (p.pinned) continue;
      for (const c of this.colliders) {
        const dx = p.x - c.x;
        const dy = p.y - c.y;
        const d = Math.hypot(dx, dy);
        if (d < c.r && d > 1e-9) {
          p.x = c.x + (dx / d) * c.r;
          p.y = c.y + (dy / d) * c.r;
        }
      }
      if (bb) {
        if (p.x < bb.x) p.x = bb.x;
        if (p.x > bb.x + bb.w) p.x = bb.x + bb.w;
        if (p.y < bb.y) p.y = bb.y;
        if (p.y > bb.y + bb.h) {
          p.y = bb.y + bb.h;
          // Floor friction: lose most sideways motion.
          p.px = p.x - (p.x - p.px) * 0.5;
        }
      }
    }
  }
}
