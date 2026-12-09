import { type CellBuffer, type Color, FONT_5X7, rgb } from '../../src';

/**
 * Three candidate marks for the Natyalipi rebrand, drawn the same way the old
 * cube and hammer was: real characters, shaded by hand, every frame a pure
 * function of time. Each mark has one "beat" per cycle (like the hammer
 * landing) that the banner's light sweep and the intro's typing key off.
 */

export type RGB = readonly [number, number, number];
const ASPECT = 2;

export function hash(x: number, y: number, s = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (t: number) => {
  const k = clamp(t);
  return k * k * (3 - 2 * k);
};
export function mix(a: RGB, b: RGB, k: number): RGB {
  const f = clamp(k);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
export function col(c: RGB, k = 1): Color {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return rgb(f(c[0]), f(c[1]), f(c[2]));
}
function pick(ramp: string, b: number): string {
  return ramp[Math.min(ramp.length - 1, Math.max(0, Math.floor(b * ramp.length)))]!;
}
/** A color ramp from stops [t, r, g, b]. */
export function ramp(stops: [number, number, number, number][]): (k: number) => RGB {
  return (k) => {
    const h = clamp(k);
    for (let i = 1; i < stops.length; i++) {
      const [t1, r1, g1, b1] = stops[i]!;
      if (h <= t1) {
        const [t0, r0, g0, b0] = stops[i - 1]!;
        const f = (h - t0) / (t1 - t0);
        return [r0 + (r1 - r0) * f, g0 + (g1 - g0) * f, b0 + (b1 - b0) * f];
      }
    }
    const l = stops[stops.length - 1]!;
    return [l[1], l[2], l[3]];
  };
}

/** Lamp light: ember red, saffron, gold, white. */
const FLAME = ramp([
  [0, 110, 34, 10],
  [0.35, 230, 100, 24],
  [0.62, 255, 170, 48],
  [0.85, 255, 224, 130],
  [1, 255, 250, 230],
]);

export interface MarkOptions {
  size: number;
  time?: number;
  fade?: number;
  /** Leave out the floor glow and drifting motes (banner and icon). */
  bare?: boolean;
}

export interface Design {
  id: string;
  name: string;
  blurb: string;
  /** Seconds per cycle, and when in the cycle the beat lands. */
  period: number;
  beatAt: number;
  /** Bounding box in cells for a size, with the anchor (cx, cy) inside it. */
  layout(size: number): { cx: number; cy: number; width: number; height: number };
  draw(buf: CellBuffer, cx: number, cy: number, o: MarkOptions): void;
  /** Light for the banner letters, 0 = resting glow, 1 = the sweep's peak. */
  light: (k: number) => RGB;
  /** "Natya" and "lipi" colors in the wordmark. */
  word: [RGB, RGB];
  /** Where the favicon is cropped from: a time in the cycle. */
  iconTime: number;
}

export function since(d: Design, t: number): number {
  const p = ((t % d.period) + d.period) % d.period;
  return p >= d.beatAt ? p - d.beatAt : p + d.period - d.beatAt;
}
function phase(d: Design, t: number): number {
  return ((t % d.period) + d.period) % d.period;
}

/** A line in square units, with glyphs that follow it. */
function line(buf: CellBuffer, x0: number, y0: number, x1: number, y1: number, c: Color, steep?: string): void {
  const cy0 = y0 / ASPECT;
  const cy1 = y1 / ASPECT;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(cy1 - cy0);
  if (dx < 0.5) {
    for (let y = Math.floor(Math.min(cy0, cy1)); y <= Math.floor(Math.max(cy0, cy1)); y++) buf.set(Math.floor(x0), y, '|', c);
    return;
  }
  if (dy > dx * 0.6) {
    const ch = steep ?? ((x1 - x0) * (cy1 - cy0) > 0 ? '\\' : '/');
    const steps = Math.ceil(dy * 2);
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      buf.set(Math.floor(x0 + (x1 - x0) * k), Math.floor(cy0 + (cy1 - cy0) * k), ch, c);
    }
    return;
  }
  for (let x = Math.floor(Math.min(x0, x1)); x <= Math.floor(Math.max(x0, x1) - 0.01); x++) {
    const k = clamp((x + 0.5 - x0) / (x1 - x0));
    const y = cy0 + (cy1 - cy0) * k;
    const f = y - Math.floor(y);
    buf.set(x, Math.floor(y), f < 0.3 ? "'" : f < 0.62 ? '-' : '.', c);
  }
}

// ------------------------------------------------------------------ A. Diya

const BRASS: RGB = [214, 160, 74];
const BRASS_DARK: RGB = [96, 58, 26];
const OIL: RGB = [70, 40, 20];

/**
 * A. The lamp that lights the stage: a brass diya, its flame made of glyphs.
 * Each cycle the flame draws in, then flares, and the light runs across the name.
 */
export const diya: Design = {
  id: 'diya',
  name: 'Diya',
  blurb: 'The lamp that lights the stage. The flame draws in, flares, and its light runs across the name.',
  period: 3.2,
  beatAt: 1.4,
  light: FLAME,
  word: [
    [255, 176, 64],
    [244, 228, 196],
  ],
  iconTime: 1.45,
  layout(u) {
    const g = diyaGeom(0, 0, u);
    const left = Math.floor(-g.rx - 0.35 * u);
    const right = Math.ceil(g.wx + 0.75 * u);
    const top = Math.floor((g.wy - 2.35 * u) / ASPECT);
    const bottom = g.footRow + 2;
    return { cx: -left, cy: -top, width: right - left, height: bottom - top + 1 };
  },
  draw(buf, cx, cy, o) {
    const u = o.size;
    const t = o.time ?? 0;
    const fade = o.fade ?? 1;
    const put = (x: number, y: number, ch: string, c: RGB, k = 1) => buf.set(x, y, ch, col(c, k * fade));
    const s = since(diya, t);
    const p = phase(diya, t);
    const flare = Math.exp(-s * 2.6);
    // The flame draws in just before the beat.
    const draw = p < diya.beatAt && p > diya.beatAt - 0.5 ? smooth((p - (diya.beatAt - 0.5)) / 0.5) : 0;
    const g = diyaGeom(cx, cy, u);
    const { rx, wx, wy, rimRow, bodyRows } = g;
    const ox = cx;

    // Floor glow under the lamp.
    if (!o.bare) {
      const fy = (g.footRow + 1) * ASPECT;
      for (let y = g.footRow; y <= g.footRow + 2; y++) {
        for (let x = Math.floor(ox - 1.7 * u); x <= Math.ceil(wx + 0.6 * u); x++) {
          const d = Math.hypot((x + 0.5 - ox - 0.3 * u) / (2 * u), ((y + 0.5) * ASPECT - fy) / (0.6 * u));
          if (d >= 1 || (x + y) % 2 !== 0) continue;
          const k = (1 - d) ** 1.3;
          if (k < 0.1 + 0.12 * hash(x, y, 11)) continue;
          put(x, y, k > 0.5 ? ':' : '.', mix([90, 70, 52], FLAME(0.6), 0.3 + flare * 0.5), 0.4 + 0.6 * k);
        }
      }
    }

    // Halo of light around the flame: dotted, brighter on the flare.
    const fh = u * (1.45 + 0.4 * flare - 0.3 * draw);
    const fcx = wx;
    const fcy = wy - fh * 0.45;
    const halo = (0.2 + 0.8 * flare) * (o.bare ? 0 : 1);
    if (halo > 0.05) {
      const R = fh * 0.95;
      for (let y = Math.floor((fcy - R) / ASPECT); y <= Math.ceil((fcy + R) / ASPECT); y++) {
        for (let x = Math.floor(fcx - R); x <= Math.ceil(fcx + R); x++) {
          if ((x + y) % 2 !== 0) continue;
          const d = Math.hypot(x + 0.5 - fcx, (y + 0.5) * ASPECT - fcy) / R;
          if (d >= 1 || d < 0.5) continue;
          const k = (1 - d) * halo;
          if (k < 0.1 + 0.2 * hash(x, y, 4)) continue;
          put(x, y, '.', FLAME(0.55 + 0.3 * k), 0.35 + 0.8 * k);
        }
      }
    }

    // The bowl, row by row: rim, oil and spout, the curved body, the foot.
    const rimL = Math.floor(ox - rx);
    const rimR = Math.ceil(ox + rx);
    const tipX = Math.floor(wx);
    const hot = (x: number) => Math.exp(-(((x - wx) / (1.2 * u)) ** 2)) * (0.3 + 0.7 * flare);
    for (let x = rimL; x <= tipX - 1; x++) {
      const ch = x === rimL ? '.' : x <= rimR ? '-' : '_';
      put(x, rimRow, ch, mix(BRASS, FLAME(0.9), 0.2 + 0.6 * hot(x)), 1);
    }
    const oilRow = rimRow + 1;
    for (let x = rimL - 1; x <= tipX; x++) {
      if (x === rimL - 1) put(x, oilRow, '(', BRASS, 0.9);
      else if (x === tipX) put(x, oilRow, '>', mix(BRASS, FLAME(1), hot(x)), 1);
      else if (x > rimR) put(x, oilRow, '=', mix(BRASS, FLAME(0.9), hot(x)), 1);
      else {
        const glint = hot(x) * (hash(x, Math.floor(t * 3), 2) > 0.6 ? 1 : 0.4);
        put(x, oilRow, glint > 0.3 ? '~' : '-', mix(OIL, FLAME(0.85), glint), 0.9 + 0.3 * glint);
      }
    }
    for (let k = 1; k <= bodyRows; k++) {
      const y = oilRow + k;
      const f = k / (bodyRows + 0.4);
      const hw = rx * Math.sqrt(Math.max(0, 1 - f * f)) + 0.5;
      const xa = Math.round(ox - hw);
      const xb = Math.round(ox + hw + (k === 1 ? 0.6 * u * 0.5 : 0));
      for (let x = xa; x <= xb; x++) {
        const lit = clamp(0.35 + 0.5 * ((x - xa) / Math.max(1, xb - xa)) - 0.35 * f + 0.35 * hot(x));
        const tone = mix(BRASS_DARK, BRASS, lit + 0.15 * flare);
        if (x === xa) put(x, y, k === bodyRows ? '\\' : '\\', tone, 1);
        else if (x === xb) put(x, y, '/', tone, 1);
        else if (k === bodyRows) put(x, y, '_', tone, 1);
        else put(x, y, pick(' .:-=+*#%', lit + 0.08 * (hash(x, y, 1) - 0.5)), mix(tone, FLAME(0.7), 0.25 * hot(x)), 0.7 + 0.4 * lit);
      }
    }
    const fw = Math.max(2, Math.round(0.35 * u));
    for (let x = Math.floor(ox) - fw; x <= Math.floor(ox) + fw; x++) {
      put(x, g.footRow, x === Math.floor(ox) - fw ? '/' : x === Math.floor(ox) + fw ? '\\' : '_', mix(BRASS_DARK, BRASS, 0.45), 1);
    }

    // The flame: a teardrop that sways, pale at the core, red at the rim.
    const fwid = u * (0.3 + 0.05 * flare);
    const sway = (v: number) => (Math.sin(t * 5.3 + v * 2.6) * 0.07 + Math.sin(t * 8.9 + v * 5) * 0.03) * u * v * (1 + flare);
    const yTop = Math.floor((wy - fh - 1) / ASPECT);
    const yBot = rimRow - 1;
    for (let y = yTop; y <= yBot; y++) {
      for (let x = Math.floor(wx - fwid - 2); x <= Math.ceil(wx + fwid + 2); x++) {
        const v = (wy - (y + 0.5) * ASPECT) / fh;
        if (v < -0.1 || v > 1) continue;
        const vv = clamp(v);
        const width = fwid * Math.sin(Math.PI * Math.min(1, vv ** 0.55 + 0.08)) * (1 - vv) ** 0.3 + 0.3;
        const dx = x + 0.5 - (wx + sway(vv));
        const k = 1 - Math.abs(dx) / width;
        if (k <= 0) continue;
        const heat = clamp(0.3 + 0.5 * k + 0.2 * (1 - vv) - 0.2 * vv + 0.15 * flare);
        const ch = vv > 0.88 ? "'" : k < 0.3 ? (dx < 0 ? '(' : ')') : pick(':-=+*#%@', heat - 0.1);
        put(x, y, ch, FLAME(heat), 1);
      }
    }
    // Wick, where the flame meets the spout.
    put(tipX, rimRow, '|', mix([70, 46, 30], FLAME(0.6), flare));

    // Motes rising off the flame.
    if (!o.bare) {
      for (let i = 0; i < 6; i++) {
        const life = 1.6 + hash(i, 1, 9);
        const ph = ((t + hash(i, 2, 9) * life) % life) / life;
        const mx = wx + (hash(i, 3, 9) - 0.5) * u * 0.9 + Math.sin(t * 2 + i) * 0.5;
        const my = wy - fh - ph * 1.0 * u;
        const k = Math.sin(ph * Math.PI);
        if (k < 0.2) continue;
        put(Math.floor(mx), Math.floor(my / ASPECT), k > 0.7 ? '*' : '.', FLAME(0.5 + 0.4 * k), 0.4 + 0.6 * k);
      }
    }
  },
};

/** The diya's rows and wick, with (cx, cy) the middle of the rim. */
function diyaGeom(cx: number, cy: number, u: number) {
  const rx = 1.05 * u;
  const rimRow = cy;
  const bodyRows = Math.max(2, Math.round(0.42 * u));
  const wx = cx + rx + 0.55 * u;
  const wy = rimRow * ASPECT;
  const footRow = rimRow + 1 + bodyRows + 1;
  return { rx, rimRow, bodyRows, wx, wy, footRow };
}

// ------------------------------------------------------------------ B. Lekhani

const LEAF: RGB = [196, 168, 112];
const LEAF_DARK: RGB = [120, 96, 58];
const INK: RGB = [150, 112, 74];
const STYLUS: RGB = [210, 214, 222];
const INK_GLOW = ramp([
  [0, 60, 40, 30],
  [0.4, 150, 70, 30],
  [0.7, 255, 150, 50],
  [1, 255, 236, 180],
]);
const LINES = ['natya.lipi', 'rasa:bhava', 'lila~kala', 'nada|bindu'];

/**
 * B. The stylus and the palm leaf: a lekhani writes a line onto a palm-leaf
 * manuscript, lifts, and the fresh line glows as the light runs across the name.
 */
export const lekhani: Design = {
  id: 'lekhani',
  name: 'Lekhani',
  blurb: 'A stylus writes a line onto a palm leaf, lifts, and the fresh line glows as the light runs across the name.',
  period: 3.2,
  beatAt: 1.6,
  light: ramp([
    [0, 120, 70, 30],
    [0.4, 214, 150, 70],
    [0.7, 255, 196, 96],
    [1, 255, 246, 220],
  ]),
  word: [
    [236, 206, 140],
    [255, 150, 60],
  ],
  iconTime: 1.7,
  layout(u) {
    const left = Math.floor(-1.75 * u);
    const right = Math.ceil(1.85 * u);
    const top = Math.floor((-2.5 * u) / ASPECT);
    const bottom = Math.ceil((0.95 * u) / ASPECT);
    return { cx: -left, cy: -top, width: right - left, height: bottom - top };
  },
  draw(buf, cx, cy, o) {
    const u = o.size;
    const t = o.time ?? 0;
    const fade = o.fade ?? 1;
    const put = (x: number, y: number, ch: string, c: RGB, k = 1) => buf.set(x, y, ch, col(c, k * fade));
    const s = since(lekhani, t);
    const p = phase(lekhani, t);
    const glow = Math.exp(-s * 2.2);
    const cycle = Math.floor((t - lekhani.beatAt) / lekhani.period) + 1;
    const ox = cx;
    const oy = cy * ASPECT;
    const L = 1.7 * u;
    const H = 0.75 * u;

    // Shadow under the leaf.
    if (!o.bare) {
      const sy = Math.ceil((oy + H + 0.2 * u) / ASPECT);
      for (let x = Math.floor(ox - L + 1); x <= Math.ceil(ox + L - 1); x += 1) {
        if ((x + sy) % 2) continue;
        put(x, sy, '.', [80, 70, 60], 0.6 + 0.3 * glow);
      }
    }

    // The leaf: a long strip with rounded ends and fibres running along it.
    const rows: number[] = [];
    for (let y = Math.floor((oy - H) / ASPECT); y <= Math.floor((oy + H) / ASPECT); y++) rows.push(y);
    const midRow = Math.floor(oy / ASPECT);
    for (const y of rows) {
      const py = (y + 0.5) * ASPECT - oy;
      const half = L * Math.sqrt(Math.max(0, 1 - (Math.max(0, Math.abs(py) - 0.2 * H) / (0.8 * H)) ** 6));
      for (let x = Math.floor(ox - half); x <= Math.ceil(ox + half) - 1; x++) {
        const px = x + 0.5 - ox;
        if (Math.abs(px) > half) continue;
        const n = hash(x, y, 2);
        const rim = Math.abs(px) > half - 1 || y === rows[0] || y === rows[rows.length - 1];
        const tone = mix(LEAF_DARK, LEAF, 0.55 + 0.35 * (1 - Math.abs(py) / H) + 0.1 * n);
        if (rim) put(x, y, y === rows[0] ? '_' : y === rows[rows.length - 1] ? '-' : Math.abs(px) > 0 && px < 0 ? '(' : ')', mix(LEAF_DARK, LEAF, 0.4), 1);
        else put(x, y, n < 0.7 ? '-' : '=', tone, 0.45);
      }
    }
    // The string hole, a third of the way along.
    put(Math.floor(ox - L * 0.62), midRow, 'o', [40, 30, 24]);

    // Lines of writing: the older two dim, the current one written as the stylus moves.
    const textLeft = Math.floor(ox - L * 0.45);
    const width = Math.floor(L * 1.35);
    const lineRows = [midRow - 1, midRow, midRow + 1].filter((r) => r > rows[0]! && r < rows[rows.length - 1]!);
    const writeEnd = lekhani.beatAt - 0.15;
    const written = p < writeEnd ? clamp(p / writeEnd) : 1;
    let tipX = textLeft;
    let tipY = lineRows[0]!;
    for (let li = 0; li < lineRows.length; li++) {
      // The line being written this cycle is the last; earlier ones were written in earlier cycles.
      const age = lineRows.length - 1 - li;
      const c = cycle - age;
      const text = LINES[((c % LINES.length) + LINES.length) % LINES.length]!.slice(0, width);
      const y = lineRows[li]!;
      const shown = age === 0 ? Math.floor(written * text.length) : text.length;
      for (let i = 0; i < shown; i++) {
        if (text[i] === ' ') continue;
        const x = textLeft + i;
        if (age === 0) {
          const fresh = clamp(1 - (written * text.length - i) / 3);
          const sweep = Math.exp(-(((i / text.length) - s * 1.3) ** 2) / 0.02) * glow;
          put(x, y, text[i]!, INK_GLOW(0.15 + 0.5 * fresh + 0.85 * sweep), 1);
        } else put(x, y, text[i]!, INK, 1 - age * 0.15);
      }
      if (age === 0) {
        tipX = textLeft + written * text.length;
        tipY = y;
      }
    }

    // The stylus: a steel shaft up and to the right, its point on the line, lifting after the beat.
    const lift = p < writeEnd ? 0.08 * Math.abs(Math.sin(p * 30)) : smooth((p - writeEnd) / 0.35) * (1 - smooth((p - lekhani.period + 0.5) / 0.5));
    const back = p < writeEnd ? 0 : smooth((p - writeEnd - 0.3) / (lekhani.period - writeEnd - 0.8));
    const x0 = tipX + 0.3 - back * (tipX - textLeft) + lift * 0.2 * u;
    const y0 = (tipY + 0.2) * ASPECT - lift * 0.5 * u;
    const ang = -1.05;
    const len = 2.1 * u;
    const x1 = x0 + Math.cos(ang) * len * 0.62;
    const y1 = y0 + Math.sin(ang) * len;
    line(buf, x0, y0, x1, y1, col(STYLUS, fade));
    // Grip: a brass band two thirds up.
    for (let k = 0.55; k <= 0.75; k += 0.05) {
      const gx = Math.floor(x0 + (x1 - x0) * k);
      const gy = Math.floor((y0 + (y1 - y0) * k) / ASPECT);
      put(gx, gy, '#', [214, 160, 74]);
    }
    put(Math.floor(x0), Math.floor(y0 / ASPECT), lift < 0.1 ? '.' : 'v', lift < 0.1 ? INK_GLOW(0.8) : STYLUS);
  },
};

// ------------------------------------------------------------------ C. Rangamanch

const CRIMSON: RGB = [196, 36, 56];
const CRIMSON_DARK: RGB = [86, 14, 28];
const GOLD: RGB = [240, 188, 80];
const SPOT = ramp([
  [0, 90, 70, 40],
  [0.5, 240, 196, 110],
  [1, 255, 248, 226],
]);
const POSES = [
  [' o ', '/|\\', '/ \\'],
  ['\\o/', ' | ', '/ \\'],
  [' o/', '/| ', ' |\\'],
  ['\\o ', ' |\\', '/| '],
];

/**
 * C. The stage: a proscenium arch whose crimson curtains part, a spotlight
 * snaps on, and a glyph dancer strikes a pose as the light runs across the name.
 */
export const rangamanch: Design = {
  id: 'rangamanch',
  name: 'Rangamanch',
  blurb: 'A stage. The curtains part, the spotlight snaps on and a glyph dancer strikes a pose as the light runs across the name.',
  period: 4.8,
  beatAt: 1.2,
  light: ramp([
    [0, 110, 20, 36],
    [0.4, 210, 50, 60],
    [0.7, 250, 170, 80],
    [1, 255, 244, 210],
  ]),
  word: [
    [232, 60, 74],
    [244, 196, 96],
  ],
  iconTime: 1.6,
  layout(u) {
    const left = Math.floor(-1.75 * u);
    const right = Math.ceil(1.75 * u);
    const top = Math.floor((-2.2 * u) / ASPECT);
    const bottom = Math.ceil((1.0 * u) / ASPECT);
    return { cx: -left, cy: -top, width: right - left, height: bottom - top };
  },
  draw(buf, cx, cy, o) {
    const u = o.size;
    const t = o.time ?? 0;
    const fade = o.fade ?? 1;
    const put = (x: number, y: number, ch: string, c: RGB, k = 1) => buf.set(x, y, ch, col(c, k * fade));
    const d = rangamanch;
    const s = since(d, t);
    const p = phase(d, t);
    const flash = Math.exp(-s * 2.5);
    // 0 closed, 1 open: part before the beat, hold, close at the end.
    const open = smooth((p - 0.2) / (d.beatAt - 0.25)) * (1 - smooth((p - (d.period - 0.9)) / 0.75));
    const spot = p >= d.beatAt && p < d.period - 0.7 ? 1 : 0;
    const ox = cx;
    const oy = cy * ASPECT;
    const W = 1.45 * u;
    const topY = Math.floor((oy - 1.95 * u) / ASPECT);
    const floorY = Math.ceil((oy + 0.55 * u) / ASPECT);
    const xl = Math.floor(ox - W);
    const xr = Math.ceil(ox + W);

    // Spotlight cone and pool: drawn first, the curtains cover it where they hang.
    const beat = Math.floor((t - d.beatAt) / d.period);
    if (spot) {
      for (let y = topY + 2; y <= floorY; y++) {
        const k = (y - topY - 2) / (floorY - topY - 2);
        const half = 0.25 * u + k * 0.55 * u;
        for (let x = Math.floor(ox - half); x <= Math.ceil(ox + half); x++) {
          if ((x + y) % 2 !== 0) continue;
          const e = 1 - Math.abs(x + 0.5 - ox) / half;
          if (e <= 0 || hash(x, y, 6) > 0.35 + 0.5 * e) continue;
          put(x, y, k > 0.8 ? ':' : '.', SPOT(0.3 + 0.4 * e + 0.3 * flash), 0.35 + 0.4 * e + 0.3 * flash);
        }
      }
      // The dancer, centre stage, a new pose each beat and on the off-beats after.
      const step = Math.floor(s / 1.1);
      const pose = POSES[(((beat * 3 + step) % POSES.length) + POSES.length) % POSES.length]!;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const ch = pose[r]![c]!;
          if (ch !== ' ') put(Math.floor(ox) - 1 + c, floorY - 3 + r, ch, SPOT(0.75 + 0.25 * flash));
        }
      }
    }

    // Curtains: folds of ( | ) shaded crimson, gathered toward the pillars as they open.
    const gap = open * (W - 0.32 * u);
    for (let y = topY + 2; y < floorY; y++) {
      for (let x = xl + 2; x <= xr - 2; x++) {
        const px = x + 0.5 - ox;
        const side = px < 0 ? -1 : 1;
        const fromEdge = W - Math.abs(px);
        const covered = W - gap;
        if (fromEdge > covered) continue;
        // Fold phase squeezes as the curtain gathers.
        const squeeze = W / Math.max(1, covered);
        const ph = fromEdge * squeeze * 0.9 + (y - topY) * 0.04 * side;
        const f = Math.sin(ph * 1.6);
        const lit = 0.5 + 0.5 * f;
        const ch = f > 0.55 ? '|' : f < -0.55 ? ':' : (f > 0) === side < 0 ? '(' : ')';
        const sweep = spot ? 0.3 * flash : 0;
        put(x, y, ch, mix(CRIMSON_DARK, CRIMSON, lit * 0.8 + 0.2 + sweep), 0.7 + 0.4 * lit);
      }
    }
    // Arch: lintel, scalloped valance, pillars.
    for (let x = xl; x <= xr; x++) {
      put(x, topY, '=', mix(GOLD, [255, 250, 230], 0.5 * flash * spot));
      const k = ((x - xl) % 4) / 4;
      put(x, topY + 1, k < 0.25 ? '\\' : k < 0.5 ? '_' : k < 0.75 ? '_' : '/', CRIMSON, 1);
    }
    put(Math.floor(ox), topY - 1, '*', mix(GOLD, [255, 255, 255], flash * spot));
    put(Math.floor(ox) - 1, topY - 1, '-', GOLD);
    put(Math.floor(ox) + 1, topY - 1, '-', GOLD);
    for (let y = topY + 1; y <= floorY; y++) {
      put(xl, y, '|', GOLD, 0.85);
      put(xl + 1, y, '|', BRASS_DARK, 1);
      put(xr - 1, y, '|', BRASS_DARK, 1);
      put(xr, y, '|', GOLD, 0.85);
    }
    // Stage floor with footlights.
    for (let x = xl - 1; x <= xr + 1; x++) {
      put(x, floorY, x === xl - 1 ? '[' : x === xr + 1 ? ']' : '_', mix([120, 90, 60], GOLD, 0.3), 1);
      if (!o.bare && x > xl && x < xr && (x - xl) % 3 === 0) put(x, floorY + 1, '.', SPOT(0.4 + 0.5 * spot * (0.4 + 0.6 * flash)), 0.8);
    }
  },
};

export const DESIGNS = [diya, lekhani, rangamanch];

// ------------------------------------------------------------------ wordmark

const GLYPHS = new Map(FONT_5X7.map(([ch, rows]) => [ch, rows.split(' ')]));
const DOT_GLYPHS = '##%%@&8$';
export const WORD = 'Natyalipi';
const SPLIT = 5;
export const WORDMARK_ROWS = 9;
export const STACKED_ROWS = 17;
export const wordmarkWidth = (sx = 2) => WORD.length * 6 * sx - sx;
export const stackedWidth = (sx = 2) => SPLIT * 6 * sx - sx;

/** "Natya" and "lipi" in the design's two colors, each dot a character, the light sweeping after each beat. */
export function drawWordmark(
  buf: CellBuffer,
  d: Design,
  x: number,
  y: number,
  o: { time?: number; letters?: number; fade?: number; stacked?: boolean; sx?: number } = {},
): void {
  const sx = o.sx ?? 2;
  const t = o.time ?? 0;
  const fade = o.fade ?? 1;
  const shown = Math.min(WORD.length, o.letters ?? WORD.length);
  const width = o.stacked ? stackedWidth(sx) : wordmarkWidth(sx);
  const s = since(d, t);
  for (let li = 0; li < shown; li++) {
    const rows = GLYPHS.get(WORD[li]!)!;
    const second = li >= SPLIT;
    const base = second ? d.word[1] : d.word[0];
    const lx = x + (o.stacked && second ? li - SPLIT : li) * 6 * sx;
    const ly = o.stacked && second ? y + 8 : y;
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < rows[r]!.length; c++) {
        if (rows[r]![c] !== '#') continue;
        for (let k = 0; k < sx; k++) {
          const cx = lx + c * sx + k;
          const cy = ly + r;
          const across = (cx - x) / width;
          const sweep = s < 1.2 ? Math.exp(-((across - s * 1.1) ** 2) / 0.006) : 0;
          const shimmer = 0.86 + 0.1 * Math.sin(cx * 0.21 + cy * 0.7 + t * 1.7) + 0.06 * hash(cx, cy, 3);
          buf.set(cx, cy, DOT_GLYPHS[Math.floor(hash(cx, cy, 7) * DOT_GLYPHS.length)]!, col(mix(base, d.light(1), sweep * 0.75), shimmer * fade));
        }
      }
    }
  }
}
