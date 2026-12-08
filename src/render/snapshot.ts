import { rgb } from '../core/color';
import type { CellBuffer } from './cell-buffer';

/**
 * A compact, text-only copy of part of a CellBuffer: the glyphs as a string
 * and the colors packed to 15 bits, run-length coded. A 160 x 54 picture is a
 * few kilobytes, small enough to keep many in localStorage or send to a server
 * as plain JSON, and it redraws exactly as characters (no image file).
 */
export interface Snapshot {
  cols: number;
  rows: number;
  /** One character per cell, row by row. */
  glyphs: string;
  /** Foreground then background colors: see encodeColors. */
  colors: string;
}

const DIGITS = '0123456789abcdefghijklmnopqrstuv';
const enc3 = (v: number) => DIGITS[(v >> 10) & 31]! + DIGITS[(v >> 5) & 31]! + DIGITS[v & 31]!;
const dec = (s: string, i: number, n: number) => {
  let v = 0;
  for (let k = 0; k < n; k++) {
    const d = DIGITS.indexOf(s[i + k]!);
    if (d < 0) throw new Error('bad snapshot color data');
    v = v * 32 + d;
  }
  return v;
};

/** 8-bit-per-channel color to 15 bits (5 per channel). */
const q5 = (v: number) => Math.round((v * 31) / 255);
const pack15 = (c: number) => (q5((c >>> 24) & 255) << 10) | (q5((c >>> 16) & 255) << 5) | q5((c >>> 8) & 255);
const unpack15 = (v: number) => {
  const ch = (x: number) => Math.round((x * 255) / 31);
  return rgb(ch((v >> 10) & 31), ch((v >> 5) & 31), ch(v & 31));
};

/**
 * Colors as text: each color is three base-32 digits (5 bits per channel); a
 * run of 2..1023 equal colors is '*' + two digits of count + the color.
 */
export function encodeColors(values: ArrayLike<number>): string {
  let out = '';
  let i = 0;
  while (i < values.length) {
    const v = pack15(values[i]!);
    let n = 1;
    while (i + n < values.length && n < 1023 && pack15(values[i + n]!) === v) n++;
    out += n > 1 ? `*${DIGITS[n >> 5]}${DIGITS[n & 31]}${enc3(v)}` : enc3(v);
    i += n;
  }
  return out;
}

export function decodeColors(text: string, count: number): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < text.length && out.length < count) {
    let n = 1;
    if (text[i] === '*') {
      n = dec(text, i + 1, 2);
      i += 3;
    }
    const c = unpack15(dec(text, i, 3));
    i += 3;
    for (let k = 0; k < n && out.length < count; k++) out.push(c);
  }
  if (out.length !== count) throw new Error('snapshot color data is short');
  return out;
}

/** Copy a region of a buffer (default all of it). */
export function takeSnapshot(buf: CellBuffer, x = 0, y = 0, w = buf.cols, h = buf.rows): Snapshot {
  let glyphs = '';
  const fg: number[] = [];
  const bg: number[] = [];
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      const i = yy * buf.cols + xx;
      const code = buf.glyph[i]!;
      glyphs += code < 32 || code > 0xffff ? ' ' : String.fromCharCode(code);
      fg.push(buf.fg[i]!);
      bg.push(buf.bg[i]!);
    }
  }
  return { cols: w, rows: h, glyphs, colors: `${encodeColors(fg)}|${encodeColors(bg)}` };
}

/** Check a snapshot from storage or the network before drawing it. */
export function isSnapshot(s: unknown): s is Snapshot {
  const o = s as Snapshot;
  return (
    !!o &&
    Number.isInteger(o.cols) &&
    Number.isInteger(o.rows) &&
    o.cols > 0 &&
    o.rows > 0 &&
    o.cols * o.rows <= 20000 &&
    typeof o.glyphs === 'string' &&
    o.glyphs.length === o.cols * o.rows &&
    typeof o.colors === 'string' &&
    o.colors.includes('|')
  );
}

/** Draw a snapshot with its top-left at (x, y). Throws on corrupt color data. */
export function drawSnapshot(buf: CellBuffer, s: Snapshot, x = 0, y = 0): void {
  const n = s.cols * s.rows;
  const [f, b] = s.colors.split('|');
  const fg = decodeColors(f ?? '', n);
  const bg = decodeColors(b ?? '', n);
  for (let i = 0; i < n; i++) {
    const cx = x + (i % s.cols);
    const cy = y + Math.floor(i / s.cols);
    buf.set(cx, cy, s.glyphs.charCodeAt(i), fg[i], bg[i]);
  }
}
