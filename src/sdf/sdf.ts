/**
 * Signed distance shapes drawn as ASCII art. A shape is a function that gives
 * the distance from a point to its edge (negative inside). Sampled once per
 * cell it gives how much of the cell the shape covers and which way its edge
 * runs, which picks a stroke glyph (_ - / \ | ( ) ^) for outline cells and
 * leaves interior cells to the caller's material. Shapes scale to any size,
 * so a subject drawn this way stays crisp under a zoom lens.
 *
 * Coordinates are y up. Distances are in the shape's own units.
 */

export type Sdf = (x: number, y: number) => number;

export function sdCircle(x: number, y: number, r: number): number {
  return Math.hypot(x, y) - r;
}

/** Axis-aligned box centred on the origin with half sizes hw, hh. */
export function sdBox(x: number, y: number, hw: number, hh: number): number {
  const dx = Math.abs(x) - hw;
  const dy = Math.abs(y) - hh;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}

/** A segment from (ax, ay) to (bx, by) with radius r: limbs, masts, beams. */
export function sdCapsule(x: number, y: number, ax: number, ay: number, bx: number, by: number, r: number): number {
  const px = x - ax;
  const py = y - ay;
  const ex = bx - ax;
  const ey = by - ay;
  const len2 = ex * ex + ey * ey;
  const h = len2 > 0 ? Math.max(0, Math.min(1, (px * ex + py * ey) / len2)) : 0;
  return Math.hypot(px - ex * h, py - ey * h) - r;
}

/** A segment whose radius goes from ra at a to rb at b: tapered trunks, necks, tails. */
export function sdTaper(x: number, y: number, ax: number, ay: number, bx: number, by: number, ra: number, rb: number): number {
  const px = x - ax;
  const py = y - ay;
  const ex = bx - ax;
  const ey = by - ay;
  const len2 = ex * ex + ey * ey;
  const h = len2 > 0 ? Math.max(0, Math.min(1, (px * ex + py * ey) / len2)) : 0;
  return Math.hypot(px - ex * h, py - ey * h) - (ra + (rb - ra) * h);
}

/** Ellipse with radii rx, ry (approximate distance, exact sign). */
export function sdEllipse(x: number, y: number, rx: number, ry: number): number {
  const k0 = Math.hypot(x / rx, y / ry);
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry));
  return k1 === 0 ? -Math.min(rx, ry) : (k0 * (k0 - 1)) / k1;
}

/** Triangle with corners a, b, c (any winding). */
export function sdTriangle(x: number, y: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  const seg = (px: number, py: number, qx: number, qy: number) => {
    const ex = qx - px;
    const ey = qy - py;
    const wx = x - px;
    const wy = y - py;
    const h = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
    const dx = wx - ex * h;
    const dy = wy - ey * h;
    return { d: dx * dx + dy * dy, s: ex * wy - ey * wx };
  };
  const e0 = seg(ax, ay, bx, by);
  const e1 = seg(bx, by, cx, cy);
  const e2 = seg(cx, cy, ax, ay);
  const d = Math.sqrt(Math.min(e0.d, e1.d, e2.d));
  const inside = (e0.s >= 0 && e1.s >= 0 && e2.s >= 0) || (e0.s <= 0 && e1.s <= 0 && e2.s <= 0);
  return inside ? -d : d;
}

/** Union that melts the two shapes together over distance k. */
export function smoothUnion(a: number, b: number, k: number): number {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return b + (a - b) * h - k * h * (1 - h);
}

/** How one cell sees a shape. */
export interface ShapeCell {
  /** Signed distance at the cell centre. */
  d: number;
  /** Fraction of the cell inside the shape, 0..1 (estimated from distance and edge direction). */
  coverage: number;
  /** Outward edge normal in screen space (x right, y up), unit length. */
  nx: number;
  ny: number;
  /** Stroke glyph for an outline cell (a code point), or 0 when the cell is fully inside or outside. */
  glyph: number;
}

const G = (s: string) => s.codePointAt(0)!;
const UNDER = G('_');
const DASH = G('-');
const BAR = G('|');
const SLASH = G('/');
const BACK = G('\\');
const OPEN = G('(');
const CLOSE = G(')');
const DOT = G('.');
const QUOTE = G("'");
const BACKTICK = G('`');
const COMMA = G(',');

/**
 * The stroke glyph for an edge with outward normal (nx, ny) in screen space
 * (y up) covering `coverage` of the cell. Flat tops sit low (_) or mid (-)
 * by coverage, flat bottoms hang (-) or (`), steep sides are | or ( ),
 * diagonals / and \.
 */
export function strokeGlyph(nx: number, ny: number, coverage: number, round = false): number {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  if (coverage < 0.2) {
    // A sliver of the shape: a light mark on the side it is on.
    if (ay > ax) return ny > 0 ? (coverage < 0.1 ? DOT : UNDER) : coverage < 0.1 ? BACKTICK : QUOTE;
    return ny > 0 ? COMMA : QUOTE;
  }
  if (ay > ax * 2.2) return ny > 0 ? (coverage < 0.55 ? UNDER : DASH) : DASH;
  if (ax > ay * 2.2) return round ? (nx > 0 ? CLOSE : OPEN) : BAR;
  // Diagonal: the tangent runs / when the normal points up-left or down-right.
  return nx * ny < 0 ? SLASH : BACK;
}

/** The glyph for a thin line whose normal (screen space, y up) is (nx, ny). */
export function lineGlyph(nx: number, ny: number): number {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  if (ax > ay * 2.2) return BAR;
  if (ay > ax * 2.2) return DASH;
  return nx * ny < 0 ? SLASH : BACK;
}

/**
 * Sample a shape over one cell centred on (x, y) whose size in shape units is
 * cw by ch. The edge normal is found by central differences and scaled into
 * screen space, so a stroke follows the edge as it looks on screen even when
 * cells are tall and narrow.
 */
export function shapeCell(sdf: Sdf, x: number, y: number, cw: number, ch: number, out: ShapeCell, round = false): ShapeCell {
  const d = sdf(x, y);
  out.d = d;
  const reach = Math.max(cw, ch);
  if (d > reach * 1.2) {
    out.coverage = 0;
    out.glyph = 0;
    out.nx = 0;
    out.ny = 1;
    return out;
  }
  const ex = cw * 0.5;
  const ey = ch * 0.5;
  // Gradient in shape units, then per cell (screen) units.
  let gx = (sdf(x + ex, y) - sdf(x - ex, y)) / (2 * ex);
  let gy = (sdf(x, y + ey) - sdf(x, y - ey)) / (2 * ey);
  if (Math.hypot(gx, gy) < 0.3) {
    // Centred on a thin part the two sides cancel: look one way instead.
    gx = (sdf(x + ex, y) - d) / ex;
    gy = (sdf(x, y + ey) - d) / ey;
  }
  let sx = gx * cw;
  let sy = gy * ch;
  const len = Math.hypot(sx, sy) || 1;
  sx /= len;
  sy /= len;
  out.nx = sx;
  out.ny = sy;
  // Half the cell's extent along the normal, in shape units.
  const glen = Math.hypot(gx, gy) || 1;
  const half = 0.5 * (Math.abs(gx / glen) * cw + Math.abs(gy / glen) * ch);
  const c = Math.max(0, Math.min(1, 0.5 - d / (2 * Math.max(half, 1e-9))));
  out.coverage = c;
  out.glyph = c >= 0.9 || c <= 0.06 ? 0 : strokeGlyph(sx, sy, c, round);
  if (out.glyph && d < half) {
    // A part thinner than the cell (a leg, a mast): both sides of the cell
    // across the edge are outside, so draw a line along it instead of an edge.
    const ux = gx / glen;
    const uy = gy / glen;
    if (sdf(x + ux * half * 1.6, y + uy * half * 1.6) > 0 && sdf(x - ux * half * 1.6, y - uy * half * 1.6) > 0) {
      out.glyph = lineGlyph(sx, sy);
      out.coverage = Math.max(out.coverage, 0.35);
    }
  }
  return out;
}

/** A fresh ShapeCell to reuse across calls. */
export const newShapeCell = (): ShapeCell => ({ d: 0, coverage: 0, nx: 0, ny: 1, glyph: 0 });
