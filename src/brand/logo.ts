import { type Color, rgb } from '../core/color';
import { FONT_5X7 } from '../print/font5x7';
import type { CellBuffer } from '../render/cell-buffer';

/**
 * The Natyalipi logo, drawn with the engine in real characters: a lekhani
 * (stylus) writing a line onto a palm-leaf manuscript. Each cycle the stylus
 * writes, lifts, and the fresh line glows as the light runs across the
 * wordmark "Natya" (palm-leaf gold) "lipi" (ink orange) in a dot-matrix font
 * whose dots are letters.
 *
 * Natyalipi: natya, the drama of the Natyashastra, and lipi, script.
 *
 * Every frame is a pure function of `time` (seconds since the logo started),
 * so the same time always draws the same frame: no wall clock, no hidden
 * state. Tests and golden frames pass a fixed time.
 */

/** Cells are about twice as tall as they are wide; geometry is worked out in square units. */
const ASPECT = 2;
/** Seconds per cycle: write a line, lift the stylus, carry it back. */
export const LOGO_PERIOD = 3.2;
/** When in each cycle the stylus lifts off the finished line: the beat the light sweeps on. */
export const LOGO_BEAT_AT = 1.6;

type RGB = readonly [number, number, number];

const LEAF: RGB = [196, 168, 112];
const LEAF_DARK: RGB = [120, 96, 58];
const INK: RGB = [150, 112, 74];
const STYLUS: RGB = [210, 214, 222];
const GRIP: RGB = [214, 160, 74];
const SHADOW: RGB = [80, 70, 60];
export const LOGO_GOLD: RGB = [236, 206, 140];
export const LOGO_INK: RGB = [255, 150, 60];

/** Lamplight on palm leaf in [0, 1]: brown, ochre, gold, near white. The banner uses it too. */
export function leafLight(h: number): RGB {
  return ramp(LIGHT, h);
}
const LIGHT: [number, number, number, number][] = [
  [0, 120, 70, 30],
  [0.4, 214, 150, 70],
  [0.7, 255, 196, 96],
  [1, 255, 246, 220],
];
/** Fresh ink: dark, then hot as the light passes over it. */
const INK_GLOW: [number, number, number, number][] = [
  [0, 60, 40, 30],
  [0.4, 150, 70, 30],
  [0.7, 255, 150, 50],
  [1, 255, 236, 180],
];

function ramp(stops: [number, number, number, number][], h: number): RGB {
  const k = Math.min(1, Math.max(0, h));
  for (let i = 1; i < stops.length; i++) {
    const [t1, r1, g1, b1] = stops[i]!;
    if (k <= t1) {
      const [t0, r0, g0, b0] = stops[i - 1]!;
      const f = (k - t0) / (t1 - t0);
      return [r0 + (r1 - r0) * f, g0 + (g1 - g0) * f, b0 + (b1 - b0) * f];
    }
  }
  const l = stops[stops.length - 1]!;
  return [l[1], l[2], l[3]];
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

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => {
  const k = clamp(t);
  return k * k * (3 - 2 * k);
};

/** Seconds since the most recent beat (from the previous cycle before this one's). */
export function sinceBeat(t: number): number {
  const p = ((t % LOGO_PERIOD) + LOGO_PERIOD) % LOGO_PERIOD;
  return p >= LOGO_BEAT_AT ? p - LOGO_BEAT_AT : p + LOGO_PERIOD - LOGO_BEAT_AT;
}

/** How bright the fresh line glows: 1 the moment the stylus lifts, fading toward 0. */
export function beatGlow(t: number): number {
  return Math.exp(-sinceBeat(t) * 2.2);
}

// ---------------------------------------------------------------- wordmark

const GLYPHS = new Map(FONT_5X7.map(([ch, rows]) => [ch, rows.split(' ')]));
/** Characters the wordmark's dots are made of, picked per dot. */
const DOT_GLYPHS = '##%%@&8$';
const WORD = 'Natyalipi';
/** "Natya" is the first five letters, "lipi" the rest. */
const SPLIT = 5;

/** Width in cells of the wordmark at a horizontal scale (each dot is `scaleX` cells wide). */
export function wordmarkWidth(scaleX = 2): number {
  return WORD.length * 6 * scaleX - scaleX;
}
/** Height in cells: 7 rows of capitals plus 2 for the descenders of y and p. */
export const WORDMARK_ROWS = 9;
/** Rows of the stacked wordmark: Natya, a blank row, then lipi. */
export const WORDMARK_STACKED_ROWS = 17;

/** Width of the stacked wordmark ("Natya" over "lipi"). */
export function stackedWordmarkWidth(scaleX = 2): number {
  return SPLIT * 6 * scaleX - scaleX;
}

export interface WordmarkOptions {
  /** Cells per dot across. Default 2, which makes the dots about square. */
  scaleX?: number;
  /** Logo time in seconds; the glow drifts and the light sweeps after each beat. Default 0. */
  time?: number;
  /** How many letters are showing, for a typing-in reveal. Default all. */
  letters?: number;
  /** 0..1 brightness, for fades. Default 1. */
  fade?: number;
  /** "Natya" above "lipi" instead of one line, for narrow screens. Default false. */
  stacked?: boolean;
}

/** "Natya" in palm-leaf gold and "lipi" in ink orange, each dot of the 5x7 font a character. */
export function drawWordmark(buf: CellBuffer, x: number, y: number, o: WordmarkOptions = {}): void {
  const sx = o.scaleX ?? 2;
  const t = o.time ?? 0;
  const fade = o.fade ?? 1;
  const shown = Math.min(WORD.length, o.letters ?? WORD.length);
  const width = o.stacked ? stackedWordmarkWidth(sx) : wordmarkWidth(sx);
  const since = sinceBeat(t);
  for (let li = 0; li < shown; li++) {
    const rows = GLYPHS.get(WORD[li]!)!;
    const second = li >= SPLIT;
    const base = second ? LOGO_INK : LOGO_GOLD;
    const lx = x + (o.stacked && second ? li - SPLIT : li) * 6 * sx;
    const ly = o.stacked && second ? y + 8 : y;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r]!;
      for (let c = 0; c < row.length; c++) {
        if (row[c] !== '#') continue;
        for (let k = 0; k < sx; k++) {
          const cx = lx + c * sx + k;
          const cy = ly + r;
          // A slow shimmer, plus a light sweeping left to right after each beat.
          const across = (cx - x) / width;
          const sweep = since < 1.2 ? Math.exp(-((across - since * 1.1) ** 2) / 0.006) : 0;
          const shimmer = 0.86 + 0.1 * Math.sin(cx * 0.21 + cy * 0.7 + t * 1.7) + 0.06 * hash(cx, cy, 3);
          const tone = mix(base, leafLight(1), sweep * 0.75);
          buf.set(cx, cy, DOT_GLYPHS[Math.floor(hash(cx, cy, 7) * DOT_GLYPHS.length)]!, col(tone, shimmer * fade));
        }
      }
    }
  }
}

// ---------------------------------------------------------------- the mark

export interface MarkOptions {
  /** Half the leaf's length is 1.7 size cells; everything else scales with it. */
  size: number;
  /** Logo time in seconds. Default 0. */
  time?: number;
  /** Brightness: 0..1 for fades, a little over 1 to brighten (icons). Default 1. */
  fade?: number;
  /** Draw the dotted shadow under the leaf. Default true. */
  shadow?: boolean;
}

/** Where the parts of the mark sit, in cells, for a given size and anchor. */
export interface MarkLayout {
  /** The middle of the leaf. */
  cx: number;
  cy: number;
  /** Bounding box of everything the mark can draw, in cells. */
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The short lines the stylus writes, one per cycle, in turn. */
export const LEAF_LINES = ['natya.lipi', 'rasa:bhava', 'lila~kala', 'nada|bindu'];

/**
 * Size the mark so its bounding box fits at (x, y): returns the layout with
 * the anchor worked out. The box covers the leaf and the raised stylus.
 */
export function markLayout(x: number, y: number, size: number): MarkLayout {
  const left = -Math.ceil(1.7 * size) - 1;
  const right = Math.ceil(1.7 * size + 0.9 * size) + 1;
  const top = Math.floor((-0.75 * size - 2.6 * size) / ASPECT) - 1;
  const bottom = Math.ceil((0.95 * size) / ASPECT) + 1;
  return { cx: x - left, cy: y - top, left: x, top: y, width: right - left + 1, height: bottom - top + 1 };
}

/** Where the stylus point is at a time: the cell it touches, and how high it is lifted (0 writing, 1 raised). */
function stylusAt(t: number, textLeft: number, lineLen: number, row: number): { x: number; y: number; lift: number } {
  const p = ((t % LOGO_PERIOD) + LOGO_PERIOD) % LOGO_PERIOD;
  const writeEnd = LOGO_BEAT_AT - 0.15;
  if (p < writeEnd) {
    // Writing: a small tap for each letter.
    const k = p / writeEnd;
    return { x: textLeft + k * lineLen, y: row, lift: 0.08 * Math.abs(Math.sin(p * 30)) };
  }
  const lift = smooth((p - writeEnd) / 0.35) * (1 - smooth((p - LOGO_PERIOD + 0.5) / 0.5));
  const back = smooth((p - writeEnd - 0.3) / (LOGO_PERIOD - writeEnd - 0.8));
  return { x: textLeft + lineLen * (1 - back), y: row, lift };
}

/** The palm leaf, its lines of writing and the stylus, with the middle of the leaf at cell (cx, cy). */
export function drawMark(buf: CellBuffer, cx: number, cy: number, o: MarkOptions): void {
  const u = o.size;
  const t = o.time ?? 0;
  const fade = o.fade ?? 1;
  const put = (x: number, y: number, ch: string, c: RGB, k = 1) => buf.set(x, y, ch, col(c, k * fade));
  const s = sinceBeat(t);
  const p = ((t % LOGO_PERIOD) + LOGO_PERIOD) % LOGO_PERIOD;
  const glow = beatGlow(t);
  const cycle = Math.floor((t - LOGO_BEAT_AT) / LOGO_PERIOD) + 1;
  const ox = cx;
  const oy = cy * ASPECT;
  const L = 1.7 * u;
  const H = 0.75 * u;

  // Shadow under the leaf.
  if (o.shadow ?? true) {
    const sy = Math.ceil((oy + H + 0.2 * u) / ASPECT);
    for (let x = Math.floor(ox - L + 1); x <= Math.ceil(ox + L - 1); x++) {
      if ((x + sy) % 2) continue;
      put(x, sy, '.', SHADOW, 0.6 + 0.3 * glow);
    }
  }

  // The leaf: a long strip with rounded ends and fibres running along it.
  const rows: number[] = [];
  for (let y = Math.floor((oy - H) / ASPECT); y <= Math.floor((oy + H) / ASPECT); y++) rows.push(y);
  const firstRow = rows[0]!;
  const lastRow = rows[rows.length - 1]!;
  const midRow = Math.floor(oy / ASPECT);
  for (const y of rows) {
    const py = (y + 0.5) * ASPECT - oy;
    const half = L * Math.sqrt(Math.max(0, 1 - (Math.max(0, Math.abs(py) - 0.2 * H) / (0.8 * H)) ** 6));
    for (let x = Math.floor(ox - half); x <= Math.ceil(ox + half) - 1; x++) {
      const px = x + 0.5 - ox;
      if (Math.abs(px) > half) continue;
      const n = hash(x, y, 2);
      const rim = Math.abs(px) > half - 1 || y === firstRow || y === lastRow;
      if (rim) put(x, y, y === firstRow ? '_' : y === lastRow ? '-' : px < 0 ? '(' : ')', mix(LEAF_DARK, LEAF, 0.4 + 0.3 * glow));
      else put(x, y, n < 0.7 ? '-' : '=', mix(LEAF_DARK, LEAF, 0.55 + 0.35 * (1 - Math.abs(py) / H) + 0.1 * n), 0.45);
    }
  }
  // The string hole, a third of the way along.
  put(Math.floor(ox - L * 0.62), midRow, 'o', [40, 30, 24]);

  // Lines of writing: the older ones dim, the newest written as the stylus moves.
  const textLeft = Math.floor(ox - L * 0.45);
  const width = Math.floor(L * 1.35);
  const lineRows = [midRow - 1, midRow, midRow + 1].filter((r) => r > firstRow && r < lastRow);
  if (lineRows.length === 0) lineRows.push(midRow);
  const writeEnd = LOGO_BEAT_AT - 0.15;
  const written = p < writeEnd ? clamp(p / writeEnd) : 1;
  let tip = { x: textLeft, y: lineRows[0]!, lift: 1 };
  for (let li = 0; li < lineRows.length; li++) {
    // The last row is this cycle's line; the ones above were written in earlier cycles.
    const age = lineRows.length - 1 - li;
    const c = cycle - age;
    const text = LEAF_LINES[((c % LEAF_LINES.length) + LEAF_LINES.length) % LEAF_LINES.length]!.slice(0, width);
    const y = lineRows[li]!;
    const shown = age === 0 ? Math.floor(written * text.length) : text.length;
    for (let i = 0; i < shown; i++) {
      if (text[i] === ' ') continue;
      if (age === 0) {
        const fresh = clamp(1 - (written * text.length - i) / 3);
        const sweep = Math.exp(-((i / text.length - s * 1.3) ** 2) / 0.02) * glow;
        put(textLeft + i, y, text[i]!, ramp(INK_GLOW, 0.15 + 0.5 * fresh + 0.85 * sweep));
      } else put(textLeft + i, y, text[i]!, INK, 1 - age * 0.15);
    }
    if (age === 0) tip = stylusAt(t, textLeft, text.length, y);
  }

  // The stylus: a steel shaft up and to the right, its point on the line, lifting after the beat.
  const x0 = tip.x + 0.3 + tip.lift * 0.2 * u;
  const y0 = (tip.y + 0.2) * ASPECT - tip.lift * 0.5 * u;
  const ang = -1.05;
  const len = 2.1 * u;
  const x1 = x0 + Math.cos(ang) * len * 0.62;
  const y1 = y0 + Math.sin(ang) * len;
  const steps = Math.ceil(Math.abs(y1 - y0) / ASPECT) * 2;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const gx = Math.floor(x0 + (x1 - x0) * k);
    const gy = Math.floor((y0 + (y1 - y0) * k) / ASPECT);
    // A brass grip two thirds of the way up.
    if (k > 0.55 && k < 0.78) put(gx, gy, '#', GRIP);
    else put(gx, gy, '/', STYLUS);
  }
  const touching = tip.lift < 0.1;
  put(Math.floor(x0), Math.floor(y0 / ASPECT), touching ? '.' : 'v', touching ? ramp(INK_GLOW, 0.8) : STYLUS);
}

/**
 * The favicon: the stylus point on a scrap of leaf, the first letters of a
 * line glowing behind it. `size` is about the icon's height in rows.
 */
export function drawIcon(buf: CellBuffer, size = 10): void {
  const rows = size;
  const cols = size * 2;
  const top = rows - 4;
  const textRow = top + 1;
  // The leaf: a strip across the bottom with rounded ends and fibres.
  for (let x = 1; x < cols - 1; x++) {
    const end = x === 1 || x === cols - 2;
    buf.set(x, top, end ? '.' : '_', col(mix(LEAF_DARK, LEAF, 0.8)));
    buf.set(x, textRow + 1, end ? "'" : '-', col(mix(LEAF_DARK, LEAF, 0.8)));
    if (!end) buf.set(x, textRow, '-', col(mix(LEAF_DARK, LEAF, 0.5), 0.5));
  }
  buf.set(1, textRow, '(', col(LEAF));
  buf.set(cols - 2, textRow, ')', col(LEAF));
  // Freshly written letters, glowing, with the stylus point on the next one.
  const word = 'nat';
  const textLeft = 3;
  for (let i = 0; i < word.length; i++) buf.set(textLeft + i, textRow, word[i]!, col(ramp(INK_GLOW, 0.7 + 0.3 * (i / (word.length - 1)))));
  const px = textLeft + word.length;
  buf.set(px, textRow, '.', col(ramp(INK_GLOW, 1)));
  // The shaft rises up and to the right, steel with a brass grip.
  for (let y = textRow - 1; y >= 0; y--) {
    const x = px + (textRow - y);
    if (x >= cols) break;
    const k = (textRow - y) / textRow;
    buf.set(x, y, '/', col(k > 0.45 && k < 0.75 ? GRIP : STYLUS));
  }
}

// ---------------------------------------------------------------- full logo

export interface LogoOptions {
  /** Mark size: the leaf is 3.4 size cells long. */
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
