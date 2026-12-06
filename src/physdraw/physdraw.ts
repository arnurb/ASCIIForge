import { type Color, rgb, shade } from '../core/color';
import type { RigidBody, RigidWorld } from '../physics/rigid';
import type { VerletWorld } from '../physics/verlet';
import type { CellBuffer } from '../render/cell-buffer';

/**
 * Drawing physics in characters: rigid bodies outlined with edge glyphs that
 * follow their real angle on screen, filled with a material glyph; joints,
 * contact points and Verlet sticks on top. The ASCII cousin of a physics
 * engine's debug draw.
 *
 * A PhysicsView maps world units to cells. With the default scale a column
 * is 1 world unit and a row is 2, so shapes look right with cells that are
 * about twice as tall as wide.
 */
export class PhysicsView {
  /** Cell rectangle the view draws into. */
  left: number;
  top: number;
  cols: number;
  rows: number;
  /** World point at the view's top-left corner. */
  x0: number;
  y0: number;
  /** Columns per world unit. Rows per world unit is half this. */
  scale: number;

  constructor(o: { left?: number; top?: number; cols: number; rows: number; x0?: number; y0?: number; scale?: number }) {
    this.left = o.left ?? 0;
    this.top = o.top ?? 0;
    this.cols = o.cols;
    this.rows = o.rows;
    this.x0 = o.x0 ?? 0;
    this.y0 = o.y0 ?? 0;
    this.scale = o.scale ?? 1;
  }

  /** World size the view shows. */
  get worldW(): number {
    return this.cols / this.scale;
  }

  get worldH(): number {
    return (this.rows * 2) / this.scale;
  }

  cellX(x: number): number {
    return this.left + (x - this.x0) * this.scale;
  }

  cellY(y: number): number {
    return this.top + ((y - this.y0) * this.scale) / 2;
  }

  /** World x at a (fractional) column, e.g. the pointer's. */
  worldX(cx: number): number {
    return this.x0 + (cx - this.left) / this.scale;
  }

  worldY(cy: number): number {
    return this.y0 + ((cy - this.top) * 2) / this.scale;
  }

  inside(cx: number, cy: number): boolean {
    return cx >= this.left && cy >= this.top && cx < this.left + this.cols && cy < this.top + this.rows;
  }
}

/** A line glyph for a direction in world space, as it looks on screen with tall cells. */
export function edgeGlyph(dx: number, dy: number): string {
  const a = Math.atan2(dy / 2, dx);
  const t = (((a % Math.PI) + Math.PI) % Math.PI) / Math.PI;
  if (t < 0.125 || t >= 0.875) return '-';
  if (t < 0.375) return '\\';
  if (t < 0.625) return '|';
  return '/';
}

export interface BodyStyle {
  /** Outline color. */
  color: Color;
  /** Fill glyph; ' ' leaves the inside empty. */
  fill: string;
  /** Fill color. Default the outline color, darker. */
  fillColor?: Color;
  /** Background color for the whole shape, if any. */
  bg?: Color;
}

export interface DrawBodiesOptions {
  /** Style per body; default a gray outline for static bodies and white for the rest. */
  style?: (b: RigidBody) => BodyStyle;
  /** Draw sleeping bodies dimmer. Default true. */
  dimSleeping?: boolean;
  /** Mark the angle of circles with a spoke. Default true. */
  spokes?: boolean;
}

const STATIC_STYLE: BodyStyle = { color: rgb(120, 125, 140), fill: '#', fillColor: rgb(60, 64, 78) };
const DYNAMIC_STYLE: BodyStyle = { color: rgb(230, 230, 240), fill: ':' };

/** Draw one rigid body into the view. */
export function drawBody(buf: CellBuffer, view: PhysicsView, b: RigidBody, style: BodyStyle, options: DrawBodiesOptions = {}): void {
  const dim = (options.dimSleeping ?? true) && b.asleep ? 0.55 : 1;
  const fg = shade(style.color, dim);
  const fillFg = shade(style.fillColor ?? shade(style.color, 0.7), dim);
  const r = b.bound;
  const cx0 = Math.max(view.left, Math.floor(view.cellX(b.x - r)));
  const cx1 = Math.min(view.left + view.cols - 1, Math.floor(view.cellX(b.x + r)));
  const cy0 = Math.max(view.top, Math.floor(view.cellY(b.y - r)));
  const cy1 = Math.min(view.top + view.rows - 1, Math.floor(view.cellY(b.y + r)));
  // Edge band: about one cell wide on screen in each direction.
  const bandX = 0.85 / view.scale;
  const bandY = 1.7 / view.scale;
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const px = view.worldX(cx + 0.5);
      const py = view.worldY(cy + 0.5);
      const l = b.toLocal(px, py);
      if (b.shape.kind === 'circle') {
        const d = Math.hypot(l.x, l.y);
        const rr = b.shape.r;
        if (d > rr + 0.15 / view.scale) continue;
        // Distance to the rim measured in cells, so the outline is one cell thick all the way round.
        const ux = (px - b.x) / (d || 1);
        const uy = (py - b.y) / (d || 1);
        const band = Math.hypot(ux * bandX, uy * bandY) * 0.6;
        if (rr - d < band) {
          buf.set(cx, cy, edgeGlyph(-(py - b.y), px - b.x), fg, style.bg);
        } else if ((options.spokes ?? true) && l.x > 0 && Math.abs(l.y) < 0.35 * bandY) {
          buf.set(cx, cy, '+', fg, style.bg);
        } else if (style.fill !== ' ') buf.set(cx, cy, style.fill, fillFg, style.bg);
      } else {
        // Thin shapes are drawn at least a cell thick so a tilted plank stays one line.
        const hw = Math.max(b.shape.hw, 0.6 / view.scale);
        const hh = Math.max(b.shape.hh, 1.15 / view.scale);
        if (Math.abs(l.x) > hw + 1e-6 || Math.abs(l.y) > hh + 1e-6) continue;
        const c = Math.cos(b.angle);
        const s = Math.sin(b.angle);
        // How far from each pair of faces, in cells along the face normal.
        // Measured in cell spacings (1 column across, 1 row down), so each face gets exactly one cell of outline.
        const cellW = 1 / view.scale;
        const cellH = 2 / view.scale;
        const ex = (hw - Math.abs(l.x)) / Math.hypot(c * cellW, s * cellH);
        const ey = (hh - Math.abs(l.y)) / Math.hypot(-s * cellW, c * cellH);
        const e = 1;
        if (ex < e && ey < e) buf.set(cx, cy, '+', fg, style.bg);
        else if (ey < e) buf.set(cx, cy, edgeGlyph(c, s), fg, style.bg);
        else if (ex < e) buf.set(cx, cy, edgeGlyph(-s, c), fg, style.bg);
        else if (style.fill !== ' ') buf.set(cx, cy, style.fill, fillFg, style.bg);
      }
    }
  }
}

/** Draw every body of a world: static ones first, then the rest. */
export function drawBodies(buf: CellBuffer, view: PhysicsView, world: RigidWorld, options: DrawBodiesOptions = {}): void {
  const style = options.style ?? ((b: RigidBody) => (b.isStatic ? STATIC_STYLE : DYNAMIC_STYLE));
  for (const b of world.bodies) if (b.isStatic) drawBody(buf, view, b, style(b), options);
  for (const b of world.bodies) if (!b.isStatic) drawBody(buf, view, b, style(b), options);
}

/** Joints as 'o' pins, with a line to each body's centre when `arms` is set. */
export function drawJoints(buf: CellBuffer, view: PhysicsView, world: RigidWorld, color: Color = rgb(120, 230, 160), arms = false): void {
  for (const j of world.joints) {
    const [pa] = j.anchors();
    if (arms) {
      for (const b of [j.a, j.b]) {
        if (b.isStatic) continue;
        drawSegment(buf, view, pa.x, pa.y, b.x, b.y, shade(color, 0.5));
      }
    }
    buf.set(view.cellX(pa.x), view.cellY(pa.y), 'o', color);
  }
}

/** Contact points as '*' and a short '·' tick along each normal. */
export function drawContacts(buf: CellBuffer, view: PhysicsView, world: RigidWorld, color: Color = rgb(255, 70, 70)): void {
  for (const c of world.contacts) {
    for (const p of c.points) {
      buf.set(view.cellX(p.x + c.nx * 1.5), view.cellY(p.y + c.ny * 1.5), '·', rgb(255, 160, 70));
      buf.set(view.cellX(p.x), view.cellY(p.y), '*', color);
    }
  }
}

/** A straight segment in world space, drawn with the glyph for its direction. */
export function drawSegment(buf: CellBuffer, view: PhysicsView, ax: number, ay: number, bx: number, by: number, color: Color, glyph?: string): void {
  const x0 = view.cellX(ax);
  const y0 = view.cellY(ay);
  const x1 = view.cellX(bx);
  const y1 = view.cellY(by);
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  const g = glyph ?? edgeGlyph(bx - ax, by - ay);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t;
    if (view.inside(cx, cy)) buf.set(cx, cy, g, color);
  }
}

/** Verlet sticks as lines, optionally only those `filter` keeps. */
export function drawSticks(buf: CellBuffer, view: PhysicsView, world: VerletWorld, color: Color, filter?: (a: { tag?: string }) => boolean): void {
  for (const s of world.sticks) {
    if (filter && !filter(s.a)) continue;
    drawSegment(buf, view, s.a.x, s.a.y, s.b.x, s.b.y, color);
  }
}
