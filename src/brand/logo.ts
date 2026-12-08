import { type Color, rgb } from '../core/color';
import { Random } from '../core/random';
import { FONT_5X7 } from '../print/font5x7';
import type { CellBuffer } from '../render/cell-buffer';

/**
 * The ASCIIForge logo, drawn with the engine in real characters: an ASCII
 * shaded cube, a hammer that swings down onto it and throws sparks, a dotted
 * floor glow, and the wordmark "ASCII" (pale blue) "Forge" (amber) in a
 * dot-matrix font whose dots are letters.
 *
 * Every frame is a pure function of `time` (seconds since the logo started),
 * so the same time always draws the same frame: no wall clock, no hidden
 * state. Tests and golden frames pass a fixed time.
 */

/** Cells are about twice as tall as they are wide; geometry is worked out in square units. */
const ASPECT = 2;
/** Seconds per hammer cycle: lift, wind up, strike, rest. */
export const LOGO_PERIOD = 3.2;
/** When in each cycle the hammer lands. */
export const LOGO_STRIKE_AT = 1.4;

type RGB = readonly [number, number, number];

const EDGE: RGB = [205, 232, 245];
const LEFT: RGB = [150, 178, 198];
const RIGHT: RGB = [96, 110, 128];
const TOP: RGB = [120, 134, 150];
const STEEL: RGB = [222, 226, 236];
const HANDLE: RGB = [170, 150, 128];
const FLOOR: RGB = [92, 112, 128];
export const LOGO_ICE: RGB = [196, 234, 246];
export const LOGO_AMBER: RGB = [255, 192, 92];

/** Heat in [0, 1]: dull red, orange, yellow, near white. */
const HEAT: [number, number, number, number][] = [
  [0, 110, 30, 12],
  [0.35, 225, 85, 25],
  [0.65, 255, 165, 50],
  [0.85, 255, 220, 120],
  [1, 255, 250, 228],
];

function heat(h: number): RGB {
  const k = Math.min(1, Math.max(0, h));
  for (let i = 1; i < HEAT.length; i++) {
    const [t1, r1, g1, b1] = HEAT[i]!;
    if (k <= t1) {
      const [t0, r0, g0, b0] = HEAT[i - 1]!;
      const f = (k - t0) / (t1 - t0);
      return [r0 + (r1 - r0) * f, g0 + (g1 - g0) * f, b0 + (b1 - b0) * f];
    }
  }
  return [255, 250, 228];
}

function mix(a: RGB, b: RGB, k: number): RGB {
  const f = Math.min(1, Math.max(0, k));
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

function col(c: RGB, k = 1): Color {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return rgb(f(c[0]), f(c[1]), f(c[2]));
}

/** Stable per-cell noise in [0, 1), so shading has texture that does not flicker. */
function hash(x: number, y: number, s = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function pick(ramp: string, b: number): string {
  const k = Math.min(ramp.length - 1, Math.max(0, Math.floor(b * ramp.length)));
  return ramp[k]!;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------- wordmark

const GLYPHS = new Map(FONT_5X7.map(([ch, rows]) => [ch, rows.split(' ')]));
/** Characters the wordmark's dots are made of, picked per dot. */
const DOT_GLYPHS = '##%%@&8$';

/** Width in cells of the wordmark at a horizontal scale (each dot is `scaleX` cells wide). */
export function wordmarkWidth(scaleX = 2): number {
  return 'ASCIIForge'.length * 6 * scaleX - scaleX;
}
/** Height in cells: 7 rows of capitals plus 2 for the descender of the g. */
export const WORDMARK_ROWS = 9;
/** Rows of the stacked wordmark: ASCII, a blank row, then Forge. */
export const WORDMARK_STACKED_ROWS = 17;

/** Width of the stacked wordmark ("ASCII" over "Forge"), half as wide as one line. */
export function stackedWordmarkWidth(scaleX = 2): number {
  return 5 * 6 * scaleX - scaleX;
}

export interface WordmarkOptions {
  /** Cells per dot across. Default 2, which makes the dots about square. */
  scaleX?: number;
  /** Logo time in seconds; the glow drifts and flares after each strike. Default 0. */
  time?: number;
  /** How many letters are showing, for a typing-in reveal. Default all. */
  letters?: number;
  /** 0..1 brightness, for fades. Default 1. */
  fade?: number;
  /** "ASCII" above "Forge" instead of one line, for narrow screens. Default false. */
  stacked?: boolean;
}

/** "ASCII" in pale blue and "Forge" in amber, each dot of the 5x7 font a character. */
export function drawWordmark(buf: CellBuffer, x: number, y: number, o: WordmarkOptions = {}): void {
  const sx = o.scaleX ?? 2;
  const t = o.time ?? 0;
  const fade = o.fade ?? 1;
  const word = 'ASCIIForge';
  const shown = Math.min(word.length, o.letters ?? word.length);
  const width = o.stacked ? stackedWordmarkWidth(sx) : wordmarkWidth(sx);
  const since = sinceStrike(t);
  for (let li = 0; li < shown; li++) {
    const rows = GLYPHS.get(word[li]!)!;
    const base = li < 5 ? LOGO_ICE : LOGO_AMBER;
    const second = o.stacked && li >= 5;
    const lx = x + (second ? li - 5 : li) * 6 * sx;
    const ly = second ? y + 8 : y;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r]!;
      for (let c = 0; c < row.length; c++) {
        if (row[c] !== '#') continue;
        for (let k = 0; k < sx; k++) {
          const cx = lx + c * sx + k;
          const cy = ly + r;
          // A slow shimmer, plus a flare that sweeps left to right after each strike.
          const across = (cx - x) / width;
          const sweep = since < 1.2 ? Math.exp(-((across - since * 1.1) ** 2) / 0.006) : 0;
          const shimmer = 0.86 + 0.1 * Math.sin(cx * 0.21 + cy * 0.7 + t * 1.7) + 0.06 * hash(cx, cy, 3);
          const tone = li < 5 ? mix(base, [255, 255, 255], sweep * 0.6) : mix(base, heat(1), sweep * 0.8);
          buf.set(cx, cy, DOT_GLYPHS[Math.floor(hash(cx, cy, 7) * DOT_GLYPHS.length)]!, col(tone, shimmer * fade));
        }
      }
    }
  }
}

// ---------------------------------------------------------------- the mark

/** Seconds since the most recent strike (from the previous cycle before this one's). */
function sinceStrike(t: number): number {
  const p = ((t % LOGO_PERIOD) + LOGO_PERIOD) % LOGO_PERIOD;
  return p >= LOGO_STRIKE_AT ? p - LOGO_STRIKE_AT : p + LOGO_PERIOD - LOGO_STRIKE_AT;
}

/** The hammer's swing, 0 = resting on the cube, 1 = raised. */
export function hammerLift(t: number): number {
  const p = ((t % LOGO_PERIOD) + LOGO_PERIOD) % LOGO_PERIOD;
  const s = LOGO_STRIKE_AT;
  if (p < 0.65) return smooth(p / 0.65); // lift off the cube
  if (p < s - 0.16) return 1 + 0.12 * smooth((p - 0.65) / (s - 0.81)); // wind up a little further
  if (p < s) {
    const k = (p - (s - 0.16)) / 0.16;
    return 1.12 * (1 - k * k); // swing down, accelerating
  }
  const after = p - s;
  return after < 0.22 ? 0.09 * Math.sin((after / 0.22) * Math.PI) : 0; // bounce, then rest
}

export interface MarkOptions {
  /** Half the cube's width in cells; everything else scales with it. */
  size: number;
  /** Logo time in seconds. Default 0 (hammer lifting off after a strike). */
  time?: number;
  /** Brightness: 0..1 for fades, a little over 1 to brighten (icons). Default 1. */
  fade?: number;
  /** Draw the dotted floor glow. Default true. */
  floor?: boolean;
  /** Draw the hammer. Default true. */
  hammer?: boolean;
  /** Draw the sparks thrown by each strike. Default true. */
  sparks?: boolean;
  /** Draw the starburst where the hammer lands. Default true. */
  burst?: boolean;
  /** Draw the embers drifting up around the mark. Default true. */
  embers?: boolean;
  /** Seed for the spark pattern. Default 1. */
  seed?: number;
}

/** Where the parts of the mark sit, in cells, for a given size and anchor. */
export interface MarkLayout {
  /** The cube's front-top corner. */
  cx: number;
  cy: number;
  /** Bounding box of everything the mark can draw (hammer raised included), in cells. */
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Size the mark so its bounding box fits at (x, y): returns the layout with
 * the anchor worked out. The box covers the raised hammer and the floor glow.
 */
export function markLayout(x: number, y: number, size: number): MarkLayout {
  const g = geometry(0, 0, size);
  // Measured once in square units; see geometry() for the shape.
  const left = Math.floor(g.ox - 2.15 * size);
  const right = Math.ceil(g.ox + 2.3 * size);
  const top = Math.floor((g.oy - 2.75 * size) / ASPECT);
  const bottom = Math.ceil((g.oy + g.H + 0.55 * size) / ASPECT);
  return { cx: x - left, cy: y - top, left: x, top: y, width: right - left, height: bottom - top };
}

function geometry(cx: number, cy: number, u: number) {
  const ox = cx;
  const oy = cy * ASPECT;
  const w = u;
  const a = 0.42 * u;
  const H = 1.15 * u;
  // The hammer pivots about its grip, up and to the right of the cube.
  const px = ox + 1.75 * u;
  const py = oy - 1.7 * u;
  // Struck face lands on the middle of the top face.
  const hitX = ox + 0.05 * u;
  const hitY = oy - a - 0.08 * u;
  const headHalf = 0.62 * u;
  const headThick = 0.48 * u;
  const reach = Math.hypot(hitX - px, hitY - py) - headThick;
  const hitAngle = Math.atan2(hitY - py, hitX - px);
  return { ox, oy, w, a, H, px, py, hitX, hitY, headHalf, headThick, reach, hitAngle };
}

/** The cube, hammer, sparks and floor, with the cube's front-top corner at cell (cx, cy). */
export function drawMark(buf: CellBuffer, cx: number, cy: number, o: MarkOptions): void {
  const u = o.size;
  const t = o.time ?? 0;
  const fade = o.fade ?? 1;
  const g = geometry(cx, cy, u);
  const since = sinceStrike(t);
  const flash = Math.exp(-since * 3.2);
  const strike = Math.floor((t - LOGO_STRIKE_AT) / LOGO_PERIOD);

  const put = (x: number, y: number, ch: string, c: RGB, k = 1) => buf.set(x, y, ch, col(c, k * fade));

  // Floor: a grid of dots in an ellipse under the cube, brighter near it.
  if (o.floor ?? true) {
    const fx = g.ox;
    const fy = g.oy + g.H - 0.25 * u;
    const rx = 2.1 * u;
    const ry = 0.75 * u;
    for (let y = Math.floor((fy - ry) / ASPECT); y <= Math.ceil((fy + ry) / ASPECT); y++) {
      for (let x = Math.floor(fx - rx); x <= Math.ceil(fx + rx); x++) {
        const dx = (x + 0.5 - fx) / rx;
        const dy = ((y + 0.5) * ASPECT - fy) / ry;
        const d = Math.hypot(dx, dy);
        if (d >= 1 || (x + y) % 2 !== 0) continue;
        const k = (1 - d) ** 1.4;
        if (k < 0.08 + 0.12 * hash(x, y, 11)) continue;
        put(x, y, k > 0.55 ? ':' : '.', mix(FLOOR, heat(0.6), flash * 0.5 * k), 0.45 + 0.6 * k);
      }
    }
  }

  // Faces of the cube.
  const yTop = Math.floor((g.oy - 2 * g.a) / ASPECT);
  const yBot = Math.ceil((g.oy + g.H) / ASPECT);
  for (let y = yTop; y <= yBot; y++) {
    for (let x = Math.floor(g.ox - g.w); x <= Math.ceil(g.ox + g.w); x++) {
      const px = x + 0.5 - g.ox;
      const py = (y + 0.5) * ASPECT - g.oy;
      const n = hash(x, y, 1) - 0.5;
      // Top face: parameters along its two edges.
      const r = ((px + g.w) / g.w + (py + g.a) / g.a) / 2;
      const s = ((px + g.w) / g.w - (py + g.a) / g.a) / 2;
      if (r >= 0 && r <= 1 && s >= 0 && s <= 1) {
        const d = Math.hypot(px - (g.hitX - g.ox), (py - (g.hitY - g.oy)) * 1.3) / u;
        const glow = Math.exp(-d * d * 3) * (0.35 + 0.65 * flash);
        const b = 0.35 + 0.2 * r + 0.08 * n + glow * 0.6;
        put(x, y, pick(' .:-=+*#', b), mix(TOP, heat(0.55 + 0.45 * glow), glow * 1.2), 0.7 + 0.4 * b);
        continue;
      }
      if (px < 0 && px >= -g.w) {
        const sl = (px + g.w) / g.w;
        const tl = (py + g.a - sl * g.a) / g.H;
        if (tl >= 0 && tl <= 1) {
          // Lit face: dense glyphs, brighter toward the top and the front edge.
          const b = 0.62 + 0.25 * (1 - tl) + 0.12 * sl + 0.12 * n;
          const warm = Math.max(0, 0.6 - tl) * flash * 0.5;
          put(x, y, pick('.:-=+*#%@@', b), mix(LEFT, heat(0.6), warm), 0.55 + 0.5 * b);
        }
        continue;
      }
      if (px >= 0 && px <= g.w) {
        const sr = px / g.w;
        const tr = (py + sr * g.a) / g.H;
        if (tr >= 0 && tr <= 1) {
          // Shadow face: sparser, with an orange rim near the top from the sparks.
          const b = 0.42 + 0.22 * (1 - tr) - 0.12 * sr + 0.16 * n;
          const warm = Math.max(0, 0.45 - tr) * (0.3 + 0.7 * flash);
          put(x, y, pick(' .:-+=$#%', b), mix(RIGHT, heat(0.7), warm * 1.4), 0.55 + 0.6 * b);
        }
      }
    }
  }

  // Edges, drawn with glyphs chosen by where the line crosses each cell.
  const C: [number, number] = [g.ox, g.oy];
  const T: [number, number] = [g.ox, g.oy - 2 * g.a];
  const UL: [number, number] = [g.ox - g.w, g.oy - g.a];
  const UR: [number, number] = [g.ox + g.w, g.oy - g.a];
  const Cb: [number, number] = [g.ox, g.oy + g.H];
  const ULb: [number, number] = [g.ox - g.w, g.oy - g.a + g.H];
  const URb: [number, number] = [g.ox + g.w, g.oy - g.a + g.H];
  const edges: [number, number][][] = [
    [UL, T],
    [T, UR],
    [UL, C],
    [C, UR],
    [UL, ULb],
    [UR, URb],
    [C, Cb],
    [ULb, Cb],
    [Cb, URb],
  ];
  for (const [p0, p1] of edges) edge(buf, p0!, p1!, col(EDGE, (0.8 + 0.2 * flash) * fade));

  // Embers drifting up around the mark, on loops of their own.
  const seed = o.seed ?? 1;
  const embers = (o.embers ?? true) ? Math.round(6 + u * 0.6) : 0;
  for (let i = 0; i < embers; i++) {
    const life = 2.5 + 2 * hash(i, 1, seed);
    const phase = ((t + hash(i, 2, seed) * life) % life) / life;
    const ex = g.ox + (hash(i, 3, seed) * 2 - 1) * 2.1 * u + Math.sin(t * 1.3 + i) * 0.4;
    const ey = g.oy - 0.3 * u - phase * 1.9 * u;
    const k = Math.sin(phase * Math.PI);
    if (k < 0.15) continue;
    put(Math.floor(ex), Math.floor(ey / ASPECT), k > 0.8 ? '+' : k > 0.5 ? '*' : '.', heat(0.4 + 0.5 * k), 0.4 + 0.6 * k);
  }

  // Sparks from the latest strike: ballistic arcs with dotted tails.
  const count = (o.sparks ?? true) ? Math.round(14 + u * 1.4) : 0;
  const rand = new Random(1000 + strike * 7919 + seed);
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + rand.range(-1.45, 1.45);
    const speed = u * rand.range(1.2, 3.6);
    const vx = Math.cos(angle) * speed * 1.25;
    const vy = Math.sin(angle) * speed;
    const life = rand.range(0.5, 1.5);
    if (since > life) continue;
    for (let tail = 3; tail >= 0; tail--) {
      const tt = since - tail * 0.035;
      if (tt < 0) continue;
      const sx = g.hitX + vx * tt;
      const sy = g.hitY + vy * tt + 0.5 * 3.2 * u * tt * tt;
      const k = 1 - tt / life;
      const ch = tail > 0 ? (tail === 1 ? "'" : '.') : k > 0.7 ? '*' : k > 0.35 ? '+' : '.';
      put(Math.floor(sx), Math.floor(sy / ASPECT), ch, heat(0.35 + 0.65 * k), tail > 0 ? 0.5 : 1);
    }
  }

  // The hammer goes on top, sparks behind it, so it stands clear of everything.
  // Hammer: a steel head on a handle, rotating about the grip.
  if (o.hammer ?? true) {
    const lift = hammerLift(t);
    const ang = g.hitAngle + lift * 0.62;
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    const handleW = Math.max(0.6, 0.09 * u);
    const headStart = g.reach;
    const headEnd = g.reach + 2 * g.headThick;
    const halo = Math.min(1.2, 0.18 * u);
    const reachMax = headEnd + halo + 0.1;
    const pad = g.headHalf + halo + 1;
    const x0 = Math.floor(Math.min(g.px, g.px + ux * reachMax) - pad);
    const x1 = Math.ceil(Math.max(g.px, g.px + ux * reachMax) + pad);
    const y0 = Math.floor((Math.min(g.py, g.py + uy * reachMax) - pad) / ASPECT);
    const y1 = Math.ceil((Math.max(g.py, g.py + uy * reachMax) + pad) / ASPECT);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - g.px;
        const dy = (y + 0.5) * ASPECT - g.py;
        const along = dx * ux + dy * uy;
        const across = -dx * uy + dy * ux;
        const n = hash(x, y, 5) - 0.5;
        const inHead = along >= headStart && along <= headEnd && Math.abs(across) <= g.headHalf;
        if (!inHead && along >= headStart - halo && along <= headEnd + halo && Math.abs(across) <= g.headHalf + halo) {
          // A dark gap around the head keeps it apart from the cube behind it.
          buf.set(x, y, ' ', 0);
          continue;
        }
        if (inHead) {
          // Rounded shading across the head; the striking face catches the spark light.
          const k = across / g.headHalf;
          const face = (along - headStart) / (headEnd - headStart);
          const b = 0.62 + 0.38 * Math.cos(k * 1.4) - 0.12 * face + 0.08 * n;
          const edgeCell = Math.abs(across) > g.headHalf - 0.9 || along < headStart + 0.9 || along > headEnd - 0.9;
          const hot = Math.max(0, 1 - Math.abs(along - headEnd) / (0.5 * u)) * (0.25 + 0.75 * flash);
          const tone = mix(STEEL, heat(0.75), hot * 0.8);
          put(x, y, edgeCell ? (Math.abs(across) > g.headHalf - 0.9 ? '#' : '=') : pick('-=+X$#@W', b), tone, 0.7 + 0.4 * b);
        }
      }
    }
    // The handle: two thin lines from the grip to the head.
    const nx = -uy;
    const ny = ux;
    for (const side of [-1, 1]) {
      const ox = nx * handleW * side;
      const oy = ny * handleW * side;
      edge(buf, [g.px - ux * 0.2 * u + ox, g.py - uy * 0.2 * u + oy], [g.px + ux * headStart + ox, g.py + uy * headStart + oy], col(HANDLE, fade));
    }
  }

  // The starburst where the hammer lands, right after the strike, over the head's striking face.
  if ((o.burst ?? true) && since < 0.45) {
    const hx = Math.floor(g.hitX);
    const hy = Math.floor(g.hitY / ASPECT);
    const k = 1 - since / 0.45;
    const r = Math.max(1, Math.round(u * 0.35 * (0.4 + since * 2.5)));
    put(hx, hy, '*', heat(1));
    for (let i = 1; i <= r; i++) {
      const c = heat(0.5 + 0.5 * k * (1 - i / (r + 1)));
      put(hx - i, hy, '-', c);
      put(hx + i, hy, '-', c);
      if (i <= r / 2) {
        put(hx, hy - i, '|', c);
        put(hx - i, hy - i, '\\', c);
        put(hx + i, hy - i, '/', c);
      }
    }
  }
}

/** Draw a line in square units with characters that follow it: | / \ and ' - . for shallow runs. */
function edge(buf: CellBuffer, p0: [number, number], p1: [number, number], c: Color): void {
  const [x0, y0] = p0;
  const [x1, y1] = p1;
  const cy0 = y0 / ASPECT;
  const cy1 = y1 / ASPECT;
  const dxCells = Math.abs(x1 - x0);
  const dyCells = Math.abs(cy1 - cy0);
  if (dxCells < 0.5) {
    const x = Math.floor(x0);
    for (let y = Math.floor(Math.min(cy0, cy1)); y <= Math.floor(Math.max(cy0, cy1) - 0.3); y++) buf.set(x, y, '|', c);
    return;
  }
  if (dyCells > dxCells * 0.6) {
    const ch = (x1 - x0) * (cy1 - cy0) > 0 ? '\\' : '/';
    const steps = Math.ceil(dyCells * 2);
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      buf.set(Math.floor(x0 + (x1 - x0) * k), Math.floor(cy0 + (cy1 - cy0) * k), ch, c);
    }
    return;
  }
  // Shallow: one cell per column, the glyph's height in the cell tracks the line.
  const xa = Math.min(x0, x1);
  const xb = Math.max(x0, x1);
  for (let x = Math.floor(xa); x <= Math.floor(xb - 0.01); x++) {
    const k = (x + 0.5 - x0) / (x1 - x0);
    const y = cy0 + (cy1 - cy0) * Math.min(1, Math.max(0, k));
    const f = y - Math.floor(y);
    buf.set(x, Math.floor(y), f < 0.3 ? "'" : f < 0.62 ? '-' : '.', c);
  }
}

// ---------------------------------------------------------------- full logo

export interface LogoOptions {
  /** Cube half-width in cells. */
  size: number;
  time?: number;
  fade?: number;
  /** Cells per wordmark dot across. Default 2. */
  wordScale?: number;
  /** Rows between the floor and the wordmark. Default 1. */
  gap?: number;
  seed?: number;
}

/** Size in cells of the stacked logo: the mark over the wordmark. */
export function logoSize(o: Pick<LogoOptions, 'size' | 'wordScale' | 'gap'>): { width: number; height: number } {
  const m = markLayout(0, 0, o.size);
  return { width: Math.max(m.width, wordmarkWidth(o.wordScale ?? 2)), height: m.height + (o.gap ?? 1) + WORDMARK_ROWS };
}

/** The whole logo with its top-left corner at (x, y): mark centred over the wordmark. */
export function drawLogo(buf: CellBuffer, x: number, y: number, o: LogoOptions): void {
  const { width } = logoSize(o);
  const m = markLayout(0, 0, o.size);
  const mx = x + Math.floor((width - m.width) / 2);
  drawMark(buf, mx + m.cx, y + m.cy, o);
  const ww = wordmarkWidth(o.wordScale ?? 2);
  drawWordmark(buf, x + Math.floor((width - ww) / 2), y + m.height + (o.gap ?? 1), { scaleX: o.wordScale, time: o.time, fade: o.fade });
}
