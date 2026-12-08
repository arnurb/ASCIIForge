import { newShapeCell, type Sdf, type ShapeCell, shapeCell } from '../../../src';

/**
 * The ShutterByte lens: renders a generative scene through a camera into a
 * grid of glyph cells, one ray per cell, like a pinhole camera. Layers sit at
 * real depths, so walking gives parallax, a long lens compresses the range,
 * and focus blurs what is nearer or farther than the focus distance (bright
 * points open into o and O bokeh). Water mirrors everything beyond it.
 *
 * Colors are linear floats (1 = white at 0 EV) so exposure can push or pull
 * them before they are packed into the cell buffer.
 */

export type RGB = [number, number, number];

export interface Cam {
  /** Sideways position, world units (metres). Moving sideways shifts near things more than far ones. */
  x: number;
  /** Eye height above the ground or water plane. */
  h: number;
  /** How far forward the camera has moved from the start (metres): everything at depth d is d - z away. */
  z?: number;
  /** Look direction, radians: right and up are positive. */
  yaw: number;
  pitch: number;
  /** 1 = wide (35 mm), up to 6 (210 mm). */
  zoom: number;
  /** Tilt of the horizon in radians (hand shake). */
  roll: number;
  /** Focus distance, metres. */
  focus: number;
  /** Exposure in stops. */
  ev: number;
  /** Depth-of-field strength (default 1): a macro lens close up blurs far more. */
  aperture?: number;
}

/** Cells per radian at zoom 1 (vertical); a cell is half as wide as it is tall. */
export const BASE_F = 64;
/** Blur in cells per unit of |1/d - 1/focus| at zoom 1 (a fast lens). */
export const APERTURE = 24;

export const lensMm = (zoom: number) => Math.round(35 * zoom);

/** Nearest distance anything is drawn at: things the camera has walked past vanish. */
export const NEAR = 0.35;

/** Distance from the camera to something placed at scene depth d (Infinity stays Infinity). */
export const distOf = (cam: Cam, d: number) => (d === Infinity ? Infinity : d - (cam.z ?? 0));

/** Everything a layer needs while drawing. */
export interface Ctx {
  cam: Cam;
  t: number;
  /** Eye height for this pass: negative in the mirror pass. */
  h: number;
  /** Drawing the reflection (what water mirrors). */
  mirror: boolean;
}

export interface Layer {
  /** Sort key: drawn far to near. Infinity for the sky. */
  readonly depth: number;
  /** Shows up in water reflections. Default true. */
  readonly reflects?: boolean;
  draw(f: Frame, c: Ctx): void;
}

/** A subject's box on screen in cells (not clipped), for scoring. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * One rendered view: per cell glyph, colors, depth, which subject (if any)
 * the cell shows, and whether it is a point light (for bokeh).
 */
export class Frame {
  readonly size: number;
  /** View angles at each cell centre. */
  readonly a: Float32Array;
  readonly v: Float32Array;
  readonly glyph: Uint32Array;
  /** Background and ink colors, linear floats, 3 per cell. */
  readonly bg: Float32Array;
  readonly fg: Float32Array;
  readonly depth: Float32Array;
  /** Subject id + 1 shown in the cell, or 0. */
  readonly id: Uint8Array;
  readonly light: Uint8Array;
  /** Angular size of one cell. */
  da = 0;
  dv = 0;
  /** Subject boxes by id, filled as subjects draw. */
  boxes = new Map<number, Box>();
  /** Horizon row at the frame's centre column (may be off-frame), and its tilt in rows per column. */
  horizonY = 0;
  /** First cell layers need to draw (the mirror pass skips rows above the water line). */
  start = 0;
  cam!: Cam;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.size = w * h;
    this.a = new Float32Array(this.size);
    this.v = new Float32Array(this.size);
    this.glyph = new Uint32Array(this.size);
    this.bg = new Float32Array(this.size * 3);
    this.fg = new Float32Array(this.size * 3);
    this.depth = new Float32Array(this.size);
    this.id = new Uint8Array(this.size);
    this.light = new Uint8Array(this.size);
  }

  /** Point the frame through a camera: fills the per-cell view angles. */
  aim(cam: Cam, mirror = false): void {
    this.cam = cam;
    const f = BASE_F * cam.zoom;
    const cos = Math.cos(cam.roll);
    const sin = Math.sin(cam.roll);
    for (let y = 0, i = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++, i++) {
        const ux = (x + 0.5 - this.w / 2) * 0.5;
        const uy = y + 0.5 - this.h / 2;
        const rx = ux * cos - uy * sin;
        const ry = ux * sin + uy * cos;
        this.a[i] = cam.yaw + rx / f;
        const v = cam.pitch - ry / f;
        this.v[i] = mirror ? -v : v;
      }
    }
    this.da = 0.5 / f;
    this.dv = 1 / f;
    this.start = 0;
    if (mirror) {
      // Only rows that look down at the water (mirrored v > 0 somewhere) matter.
      let row = this.h;
      for (let y = 0; y < this.h && row === this.h; y++) {
        for (let x = 0; x < this.w; x += 8) if (this.v[y * this.w + x]! > -0.002) row = Math.max(0, y - 1);
        if (this.v[y * this.w + this.w - 1]! > -0.002) row = Math.min(row, Math.max(0, y - 1));
      }
      this.start = row * this.w;
    }
    // Row where v = 0 at the centre column.
    this.horizonY = this.h / 2 + (cam.pitch * f) / Math.cos(cam.roll) - 0.5;
    this.glyph.fill(32);
    this.bg.fill(0);
    this.fg.fill(0);
    this.depth.fill(Infinity);
    this.id.fill(0);
    this.light.fill(0);
    this.boxes.clear();
  }

  /** Cell position (fractional) of a view direction. */
  toCell(a: number, v: number): [number, number] {
    const cam = this.cam;
    const f = BASE_F * cam.zoom;
    const rx = (a - cam.yaw) * f;
    const ry = -(v - cam.pitch) * f;
    const cos = Math.cos(cam.roll);
    const sin = Math.sin(cam.roll);
    const ux = rx * cos + ry * sin;
    const uy = -rx * sin + ry * cos;
    return [ux / 0.5 + this.w / 2 - 0.5, uy + this.h / 2 - 0.5];
  }

  setBg(i: number, c: RGB, k = 1): void {
    this.bg[i * 3] = c[0] * k;
    this.bg[i * 3 + 1] = c[1] * k;
    this.bg[i * 3 + 2] = c[2] * k;
  }

  setFg(i: number, c: RGB, k = 1): void {
    this.fg[i * 3] = c[0] * k;
    this.fg[i * 3 + 1] = c[1] * k;
    this.fg[i * 3 + 2] = c[2] * k;
  }

  /** Blend the background toward a color by t. */
  mixBg(i: number, c: RGB, t: number): void {
    const j = i * 3;
    const b = this.bg;
    b[j] = b[j]! + (c[0] - b[j]!) * t;
    b[j + 1] = b[j + 1]! + (c[1] - b[j + 1]!) * t;
    b[j + 2] = b[j + 2]! + (c[2] - b[j + 2]!) * t;
  }

  mixFg(i: number, c: RGB, t: number): void {
    const j = i * 3;
    const b = this.fg;
    b[j] = b[j]! + (c[0] - b[j]!) * t;
    b[j + 1] = b[j + 1]! + (c[1] - b[j + 1]!) * t;
    b[j + 2] = b[j + 2]! + (c[2] - b[j + 2]!) * t;
  }

  /** Perceived brightness of a cell: its background plus a share of its ink. */
  lum(i: number): number {
    const j = i * 3;
    const ink = this.glyph[i] === 32 ? 0 : inkOf(this.glyph[i]!);
    const r = this.bg[j]! * (1 - ink) + this.fg[j]! * ink;
    const g = this.bg[j + 1]! * (1 - ink) + this.fg[j + 1]! * ink;
    const b = this.bg[j + 2]! * (1 - ink) + this.fg[j + 2]! * ink;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
}

/** Roughly how much of a cell a glyph inks, 0..1. */
const INK = new Map<number, number>();
const inkTable: [string, number][] = [
  ['.,\'`', 0.06],
  ['-_:;~"^', 0.12],
  ['=+!|/\\()<>*ivrcl', 0.2],
  ['oxzunetsjy?7', 0.26],
  ['O0QDUCGAVXYZwmkhbdpq', 0.34],
  ['#%&@$8BMNWH', 0.45],
];
for (const [chars, ink] of inkTable) for (const ch of chars) INK.set(ch.codePointAt(0)!, ink);
export function inkOf(code: number): number {
  return INK.get(code) ?? 0.25;
}

// ---------------------------------------------------------------- color helpers

export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scale = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
export const hexc = (h: string): RGB => {
  const n = parseInt(h.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Sample a gradient of [stop, color] pairs (stops ascending). */
export function ramp(stops: readonly (readonly [number, RGB])[], x: number): RGB {
  if (x <= stops[0]![0]) return stops[0]![1];
  for (let k = 1; k < stops.length; k++) {
    const [s1, c1] = stops[k]!;
    if (x <= s1) {
      const [s0, c0] = stops[k - 1]!;
      return mix(c0, c1, (x - s0) / (s1 - s0));
    }
  }
  return stops[stops.length - 1]![1];
}

export const G = (s: string) => s.codePointAt(0)!;
export const pickGlyph = (chars: string, x: number) => chars.codePointAt(Math.min(chars.length - 1, Math.max(0, Math.floor(x * chars.length))))!;

/**
 * Lettering on a thing: the character whose slot centre falls in this cell,
 * or 0. One glyph per letter at any zoom, because the test uses the cell size.
 * Letters run from x0 rightward, letterW apart, on a row centred at y0.
 */
export function letterAt(text: string, x: number, y: number, x0: number, y0: number, letterW: number, fine: number): number {
  const col = Math.floor((x - x0) / letterW);
  if (col < 0 || col >= text.length) return 0;
  const cx = x0 + (col + 0.5) * letterW;
  if (Math.abs(x - cx) >= fine * 0.25 || Math.abs(y - y0) >= fine * 0.5) return 0;
  const ch = text[col]!;
  return ch === ' ' ? 0 : ch.codePointAt(0)!;
}

// ---------------------------------------------------------------- layers

/** The sky: a color per view direction, plus optional glyph (stars, cloud wisps). Drawn first, at infinity. */
export class SkyLayer implements Layer {
  readonly depth = Infinity;
  constructor(readonly paint: (a: number, v: number, t: number, i: number, f: Frame) => void) {}
  draw(f: Frame, c: Ctx): void {
    for (let i = f.start; i < f.size; i++) this.paint(f.a[i]!, f.v[i]!, c.t, i, f);
  }
}

export interface RidgeStyle {
  /** World height of the crest at x. */
  height: (x: number, t: number) => number;
  /** Body color at a point `below` metres under the crest; slope is the crest's rise per metre. */
  body: (x: number, y: number, below: number, slope: number) => RGB;
  /** Ink for the crest strokes. */
  rim: RGB;
  /** Fill glyph for a body cell, or 32 for none. `fine` is the cell size in metres (texture fades as it shrinks). */
  texture?: (x: number, y: number, below: number, fine: number) => number;
  /** Ink color for texture glyphs (defaults to a lighter body). */
  ink?: (x: number, y: number, below: number) => RGB;
  /** Haze color and amount (0..1) mixed in for distance. */
  haze?: [RGB, number];
  /** Subject id + 1 for every cell of the layer (a mountain as the subject). */
  subject?: number;
  /** Lights (lit windows): return true where a body cell is a point light. */
  lit?: (x: number, y: number) => boolean;
  litColor?: RGB;
  reflects?: boolean;
}

/**
 * A silhouette at one depth: mountains, hills, a forest edge, dunes, a skyline.
 * The crest is drawn with stroke glyphs that follow its slope (_ - / \ | ^), the
 * body with a texture, and both fade into the haze with distance.
 */
export class RidgeLayer implements Layer {
  readonly reflects: boolean;
  private lut: Float32Array | undefined;
  constructor(
    readonly depth: number,
    readonly s: RidgeStyle,
  ) {
    this.reflects = s.reflects ?? true;
  }

  draw(f: Frame, c: Ctx): void {
    const d = distOf(c.cam, this.depth);
    if (d < NEAR) return;
    const s = this.s;
    const cw = f.da * d;
    const ch = f.dv * d;
    const hz = s.haze;
    // The crest is sampled once per half cell across the view, then looked up.
    const wide = Math.max(cw * 4, d * 0.01);
    let aMin = Infinity;
    let aMax = -Infinity;
    for (let i = f.start; i < f.size; i += i % f.w === 0 ? f.w - 1 : 1) {
      aMin = Math.min(aMin, f.a[i]!);
      aMax = Math.max(aMax, f.a[i]!);
    }
    if (!(aMax >= aMin)) return;
    const step = cw / 2;
    const x0 = c.cam.x + aMin * d - wide - cw * 2;
    const n = Math.ceil((c.cam.x + aMax * d + wide + cw * 2 - x0) / step) + 2;
    if (!this.lut || this.lut.length < n) this.lut = new Float32Array(n + 64);
    const lut = this.lut;
    for (let k = 0; k < n; k++) lut[k] = s.height(x0 + k * step, c.t);
    const H = (x: number) => {
      const u = (x - x0) / step;
      const k = Math.max(0, Math.min(n - 2, Math.floor(u)));
      const fr = u - k;
      return lut[k]! + (lut[k + 1]! - lut[k]!) * fr;
    };
    for (let i = f.start; i < f.size; i++) {
      if (f.depth[i]! < d) continue;
      const X = c.cam.x + f.a[i]! * d;
      const Y = c.h + f.v[i]! * d;
      const top = H(X);
      const cov = (top - (Y - ch / 2)) / ch;
      if (cov <= 0.08) continue;
      const below = top - Y;
      const l = H(X - cw / 2);
      const r = H(X + cw / 2);
      const slope = (r - l) / cw;
      // Shade by the broad slope so faces read as planes, not stripes.
      const broad = (H(X + wide) - H(X - wide)) / (2 * wide);
      let col = s.body(X, Y, Math.max(0, below), broad);
      if (hz) col = mix(col, hz[0], hz[1]);
      if (!c.mirror) f.id[i] = s.subject ?? 0;
      if (cov >= 1) {
        f.setBg(i, col);
        f.depth[i] = d;
        if (s.lit?.(X, Y)) {
          f.glyph[i] = G(s.litColor ? "'" : '.');
          f.setFg(i, s.litColor ?? [1, 0.85, 0.5]);
          f.light[i] = 1;
          continue;
        }
        const g = s.texture ? s.texture(X, Y, below, Math.max(cw, ch)) : 32;
        f.glyph[i] = g;
        if (g !== 32) {
          let ink = s.ink ? s.ink(X, Y, below) : mix(col, [1, 1, 1], 0.18);
          if (hz) ink = mix(ink, hz[0], hz[1]);
          f.setFg(i, ink);
        }
        continue;
      }
      // Crest cell: blend the body in by coverage and stroke the edge.
      f.mixBg(i, col, Math.min(1, cov * 1.1));
      f.depth[i] = d;
      const sx = (slope * cw) / ch;
      const peak = l < top && r < top && Math.abs(sx) < 3 && (top - l) / ch > 0.25 && (top - r) / ch > 0.25;
      let g: string;
      if (peak) g = '^';
      else if (Math.abs(sx) > 2.6) g = '|';
      else if (sx > 0.45) g = '/';
      else if (sx < -0.45) g = '\\';
      else g = cov < 0.45 ? '_' : cov < 0.8 ? '-' : '~';
      f.glyph[i] = G(g);
      f.setFg(i, hz ? mix(s.rim, hz[0], hz[1] * 0.8) : s.rim);
    }
  }
}

export interface PlaneStyle {
  /** Nearest and farthest distance the plane covers (numbers, or functions of x for a curving shore). */
  near: number | ((x: number) => number);
  far: number | ((x: number) => number);
  /** Sort depth (defaults to far, or 1000 when far is a function). */
  depth?: number;
  /** Mirror what lies beyond it (water). */
  mirror?: { tint: RGB; amount: number; ripple: number };
  /** Paint a plane cell at ground point (x, z); `fine` is the cell's footprint depth in metres. */
  paint: (x: number, z: number, fine: number, i: number, f: Frame, t: number, mirrored?: { bg: RGB; fg: RGB; glyph: number }) => void;
}

/**
 * The ground or a water surface: a flat plane at height 0 seen in perspective,
 * so rows of flowers or ripples converge on the horizon. Water copies the
 * mirror pass (everything beyond it, upside down) with ripples.
 */
export class PlaneLayer implements Layer {
  readonly reflects = false;
  readonly depth: number;
  constructor(
    readonly s: PlaneStyle,
    readonly reflection?: Frame,
  ) {
    this.depth = s.depth ?? (typeof s.far === 'number' ? s.far : 1000);
  }

  draw(f: Frame, c: Ctx): void {
    if (c.mirror) return;
    const s = this.s;
    const refl = this.reflection;
    const m = { bg: [0, 0, 0] as RGB, fg: [0, 0, 0] as RGB, glyph: 32 };
    for (let i = 0; i < f.size; i++) {
      const v = f.v[i]!;
      if (v >= 0) continue;
      const z = c.h / -v;
      if (z >= f.depth[i]!) continue;
      const x = c.cam.x + f.a[i]! * z;
      const zw = z + (c.cam.z ?? 0);
      const near = typeof s.near === 'number' ? s.near : s.near(x);
      const far = typeof s.far === 'number' ? s.far : s.far(x);
      if (zw < near || zw > far) continue;
      const fine = (z * f.dv) / Math.max(1e-4, -v);
      if (s.mirror && refl) {
        // Ripples shift the reflection sideways and stretch it down.
        const w = Math.sin(x * 0.7 + c.t * 1.3 + zw * 0.9) + Math.sin(x * 0.23 - c.t * 0.8 + zw * 0.37);
        const shift = Math.round(w * s.mirror.ripple * Math.min(1.5, 8 / Math.max(1, fine)));
        const col = i % f.w;
        const j = i - col + Math.min(f.w - 1, Math.max(0, col + shift));
        m.bg = [refl.bg[j * 3]!, refl.bg[j * 3 + 1]!, refl.bg[j * 3 + 2]!];
        m.fg = [refl.fg[j * 3]!, refl.fg[j * 3 + 1]!, refl.fg[j * 3 + 2]!];
        m.glyph = refl.glyph[j]!;
        if (refl.light[j]) f.light[i] = 1;
      }
      f.depth[i] = z;
      f.id[i] = 0;
      s.paint(x, zw, fine, i, f, c.t, s.mirror ? m : undefined);
    }
  }
}

/** A thing that can be photographed or that dresses the scene: drawn from a signed distance shape. */
export interface Thing {
  /** Subject id (1..) for scoring; 0 for props. */
  id: number;
  name: string;
  /** Distance from the trail. Infinity for things in the sky (sun, moon), placed by view angle. */
  depth: number;
  /** World position of the shape's origin (or view angles for sky things) at time t. */
  at: (t: number) => [number, number];
  /** Local bounds [x0, y0, x1, y1] around the origin. */
  bounds: [number, number, number, number];
  sdf: (x: number, y: number, t: number) => number;
  /** Interior cell: set glyph, colors (and light) for local point (x, y); `inside` is how deep in, `fine` the cell height. */
  paint: (x: number, y: number, inside: number, fine: number, i: number, f: Frame, t: number) => void;
  /** Outline ink. */
  rim: RGB;
  /** Outline fill blended by coverage (defaults to the interior's background). */
  edge?: RGB;
  /** Rounded outline strokes ( ) instead of |. */
  round?: boolean;
  /** Glyph when the whole thing fits in a cell or two. */
  tiny?: string;
  /** 0..1: how good a moment this is (wings up, beam toward you, tail out of the water). */
  moment?: (t: number) => number;
  reflects?: boolean;
}

const cell: ShapeCell = newShapeCell();

/** Draws things far to near, each over its own box on screen. */
export class ThingLayer implements Layer {
  readonly reflects = true;
  constructor(
    readonly depth: number,
    readonly things: Thing[],
  ) {}

  draw(f: Frame, c: Ctx): void {
    const list = [...this.things].sort((p, q) => q.depth - p.depth);
    for (const th of list) {
      if (c.mirror && th.reflects === false) continue;
      drawThing(f, c, th);
    }
  }
}

export function drawThing(f: Frame, c: Ctx, th: Thing): void {
  const sky = th.depth === Infinity;
  const dd = distOf(c.cam, th.depth);
  if (dd < NEAR) return;
  const d = sky ? 1 : dd;
  const [ox, oy] = th.at(c.t);
  const [bx0, by0, bx1, by1] = th.bounds;
  // Screen box from the four corners of the bounds. In the mirror pass the
  // frame's v is flipped and the eye is below the water, so the same formulas
  // give the reflection.
  const toCellOf = (lx: number, ly: number): [number, number] => {
    const a = sky ? ox + lx : (ox + lx - c.cam.x) / d;
    const v = sky ? oy + ly : (oy + ly - c.h) / d;
    return f.toCell(a, c.mirror ? -v : v);
  };
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [lx, ly] of [
    [bx0, by0],
    [bx1, by0],
    [bx0, by1],
    [bx1, by1],
  ] as const) {
    const [cx, cy] = toCellOf(lx, ly);
    x0 = Math.min(x0, cx);
    y0 = Math.min(y0, cy);
    x1 = Math.max(x1, cx);
    y1 = Math.max(y1, cy);
  }
  if (th.id && !c.mirror) f.boxes.set(th.id, { x0: x0 - 0.5, y0: y0 - 0.5, x1: x1 + 0.5, y1: y1 + 0.5 });
  const cx0 = Math.max(0, Math.floor(x0) - 1);
  const cy0 = Math.max(0, Math.floor(y0) - 1);
  const cx1 = Math.min(f.w - 1, Math.ceil(x1) + 1);
  const cy1 = Math.min(f.h - 1, Math.ceil(y1) + 1);
  if (cx0 > cx1 || cy0 > cy1) return;
  const cw = f.da * d;
  const ch = f.dv * d;
  const span = Math.max((bx1 - bx0) / cw, (by1 - by0) / ch);
  const sdf: Sdf = (x, y) => th.sdf(x, y, c.t);
  for (let y = cy0; y <= cy1; y++) {
    for (let x = cx0; x <= cx1; x++) {
      const i = y * f.w + x;
      if (f.depth[i]! < dd) continue;
      const lx = (sky ? f.a[i]! : c.cam.x + f.a[i]! * d) - ox;
      const yy = (sky ? f.v[i]! : c.h + f.v[i]! * d) - oy;
      if (lx < bx0 - cw * 2 || lx > bx1 + cw * 2 || yy < by0 - ch * 2 || yy > by1 + ch * 2) continue;
      if (span < 1.6 && th.tiny) {
        // Smaller than a couple of cells: one glyph at the centre cell.
        if (Math.abs(lx - (bx0 + bx1) / 2) <= cw / 2 && Math.abs(yy - (by0 + by1) / 2) <= ch / 2) {
          f.glyph[i] = G(th.tiny);
          f.setFg(i, th.rim);
          f.depth[i] = dd;
          if (!c.mirror) f.id[i] = th.id;
        }
        continue;
      }
      shapeCell(sdf, lx, yy, cw, ch, cell, th.round);
      if (cell.coverage <= 0.06) continue;
      if (cell.coverage >= 0.9) {
        th.paint(lx, yy, -cell.d, ch, i, f, c.t);
      } else {
        if (th.edge) f.mixBg(i, th.edge, cell.coverage);
        else {
          const j = i * 3;
          const keep: RGB = [f.bg[j]!, f.bg[j + 1]!, f.bg[j + 2]!];
          th.paint(lx, yy, 0, ch, i, f, c.t);
          const inside: RGB = [f.bg[j]!, f.bg[j + 1]!, f.bg[j + 2]!];
          f.setBg(i, mix(keep, inside, cell.coverage));
        }
        f.glyph[i] = cell.glyph;
        f.setFg(i, th.rim);
        f.light[i] = 0;
      }
      f.depth[i] = dd;
      if (!c.mirror) f.id[i] = th.id;
    }
  }
}

/** Per-cell overlay at one depth (rain, snow, mist, fireflies): paint returns false to leave a cell alone. */
export class SprinkleLayer implements Layer {
  constructor(
    readonly depth: number,
    readonly paint: (x: number, y: number, i: number, f: Frame, t: number, fine: number) => boolean,
    readonly reflects = false,
    /** Stays the same distance from the camera as it moves (rain, falling snow). */
    readonly follows = false,
  ) {}
  draw(f: Frame, c: Ctx): void {
    const d = this.follows ? this.depth : distOf(c.cam, this.depth);
    if (d < NEAR) return;
    const fine = f.dv * d;
    for (let i = f.start; i < f.size; i++) {
      if (f.depth[i]! < d) continue;
      const x = c.cam.x + f.a[i]! * d;
      const y = c.h + f.v[i]! * d;
      if (this.paint(x, y, i, f, c.t, fine)) {
        if (f.depth[i] === Infinity || f.depth[i]! > d * 1.5) f.depth[i] = d;
      }
    }
  }
}

// ---------------------------------------------------------------- scene and render

export interface Scene {
  layers: Layer[];
  /** Layers needing the mirror pass (water) get this frame. */
  reflection?: Frame;
  things: Thing[];
}

/** Draw every layer far to near (the mirror pass first, if the scene has water). */
export function renderScene(scene: Scene, f: Frame, cam: Cam, t: number): void {
  const layers = [...scene.layers].sort((p, q) => q.depth - p.depth);
  if (scene.reflection) {
    const m = scene.reflection;
    m.aim(cam, true);
    const ctx: Ctx = { cam, t, h: -cam.h, mirror: true };
    for (const l of layers) if (l.reflects !== false) l.draw(m, ctx);
  }
  f.aim(cam);
  const ctx: Ctx = { cam, t, h: cam.h, mirror: false };
  for (const l of layers) l.draw(f, ctx);
}

/** Blur radius in cells for something at distance d. */
export function blurAt(cam: Cam, d: number): number {
  const inv = d === Infinity ? 0 : 1 / d;
  return APERTURE * (cam.aperture ?? 1) * cam.zoom * cam.zoom * 0.5 * Math.abs(inv - 1 / cam.focus);
}

const DOT = G('.');

/**
 * Depth of field: cells far from the focus distance lose their strokes and
 * take the average color around them; small bright lights open into o / O.
 */
export function applyFocus(f: Frame, scratch: Frame): void {
  const cam = f.cam;
  const n = f.size;
  scratch.bg.set(f.bg);
  scratch.fg.set(f.fg);
  scratch.glyph.set(f.glyph);
  const blur = new Float32Array(n);
  for (let i = 0; i < n; i++) blur[i] = blurAt(cam, f.depth[i]!);
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      const i = y * f.w + x;
      const b = blur[i]!;
      if (b < 0.7) continue;
      const rx = Math.min(4, Math.round(b * 0.8));
      const ry = Math.min(2, Math.round(b * 0.4));
      let r = 0;
      let g = 0;
      let bl = 0;
      let wsum = 0;
      for (let yy = Math.max(0, y - ry); yy <= Math.min(f.h - 1, y + ry); yy++) {
        for (let xx = Math.max(0, x - rx); xx <= Math.min(f.w - 1, x + rx); xx++) {
          const j = yy * f.w + xx;
          // Only gather from cells that are themselves blurred, so sharp subjects do not bleed out.
          const w = blur[j]! >= 0.7 ? 1 : 0.25;
          const ink = scratch.glyph[j] === 32 ? 0 : inkOf(scratch.glyph[j]!) * 0.8;
          const k = j * 3;
          r += (scratch.bg[k]! * (1 - ink) + scratch.fg[k]! * ink) * w;
          g += (scratch.bg[k + 1]! * (1 - ink) + scratch.fg[k + 1]! * ink) * w;
          bl += (scratch.bg[k + 2]! * (1 - ink) + scratch.fg[k + 2]! * ink) * w;
          wsum += w;
        }
      }
      const k = i * 3;
      f.bg[k] = r / wsum;
      f.bg[k + 1] = g / wsum;
      f.bg[k + 2] = bl / wsum;
      if (b < 1.6 && f.glyph[i] !== 32) {
        // Slightly soft: keep the stroke, fade its ink toward the background.
        f.fg[k] = (f.fg[k]! + f.bg[k]!) / 2;
        f.fg[k + 1] = (f.fg[k + 1]! + f.bg[k + 1]!) / 2;
        f.fg[k + 2] = (f.fg[k + 2]! + f.bg[k + 2]!) / 2;
      } else {
        f.glyph[i] = f.glyph[i] !== 32 && b < 2.6 ? DOT : 32;
        f.fg[k] = f.bg[k]! * 1.15;
        f.fg[k + 1] = f.bg[k + 1]! * 1.15;
        f.fg[k + 2] = f.bg[k + 2]! * 1.15;
      }
    }
  }
  // Bokeh: out-of-focus point lights become discs.
  for (let i = 0; i < n; i++) {
    if (!f.light[i]) continue;
    const b = blur[i]!;
    if (b < 1.4) continue;
    const x = i % f.w;
    const y = (i - x) / f.w;
    const k = i * 3;
    const c: RGB = [scratch.fg[k]!, scratch.fg[k + 1]!, scratch.fg[k + 2]!];
    const fade = Math.min(1, 2.2 / b);
    if (b < 3.2) {
      f.glyph[i] = G('o');
      f.setFg(i, c, 0.5 + fade * 0.5);
    } else {
      // A ring: ( O ) across three cells.
      const put = (xx: number, ch: string, kk: number) => {
        if (xx < 0 || xx >= f.w) return;
        const j = y * f.w + xx;
        f.glyph[j] = G(ch);
        f.setFg(j, c, kk * (0.4 + fade * 0.6));
        f.mixBg(j, c, 0.12 * fade);
      };
      put(x - 1, '(', 0.8);
      put(x, 'O', 1);
      put(x + 1, ')', 0.8);
    }
  }
}

/** Filmic-ish shoulder so highlights roll off instead of clipping hard. */
const tone = (x: number) => (x < 0.75 ? x : 0.75 + 0.25 * (1 - Math.exp(-(x - 0.75) / 0.25)));
const to8 = (x: number) => Math.round(255 * Math.max(0, Math.min(1, tone(x))) ** (1 / 1.0));

export interface Pixel {
  glyph: number;
  fg: [number, number, number];
  bg: [number, number, number];
}

/** Glyphs from faint to dense, for cells that have only a color. */
const FILL = '.\'-:;+';
const FILL_CODES = [...FILL].map((c) => c.codePointAt(0)!);

/**
 * Final 8-bit colors for a cell after exposure. The look is ASCII first: the
 * background is a darker shade of the cell's color and a glyph from a density
 * ramp (picked by brightness, with a fixed dither per cell) carries the rest,
 * so every part of the picture is made of characters, not flat blocks.
 */
export function developCell(f: Frame, i: number, out: Pixel): Pixel {
  const k = Math.pow(2, f.cam.ev);
  const j = i * 3;
  let glyph = f.glyph[i]!;
  let fr = f.fg[j]! * k;
  let fgc = f.fg[j + 1]! * k;
  let fb = f.fg[j + 2]! * k;
  const br = f.bg[j]! * k;
  const bgc = f.bg[j + 1]! * k;
  const bb = f.bg[j + 2]! * k;
  if (glyph === 32) {
    // Film grain: a sparse scatter of soft marks, denser where it is brighter.
    const l = Math.max(0, Math.min(1, tone(0.2126 * br + 0.7152 * bgc + 0.0722 * bb)));
    const x = i % f.w;
    const y = (i - x) / f.w;
    const h = grain(x, y);
    if (h < 0.1 + 0.4 * l) {
      glyph = FILL_CODES[Math.min(FILL_CODES.length - 1, Math.floor(l * 3.2 + h * 2.5))]!;
      fr = br * 1.3 + 0.03;
      fgc = bgc * 1.3 + 0.03;
      fb = bb * 1.3 + 0.03;
    }
  }
  out.glyph = glyph;
  out.bg[0] = to8(br * BG_SHADE);
  out.bg[1] = to8(bgc * BG_SHADE);
  out.bg[2] = to8(bb * BG_SHADE);
  out.fg[0] = to8(fr);
  out.fg[1] = to8(fgc);
  out.fg[2] = to8(fb);
  return out;
}

/** How much of a cell's color its background keeps; the glyph adds the rest. */
export const BG_SHADE = 0.8;

function grain(x: number, y: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
