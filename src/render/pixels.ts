import type { CellBuffer } from './cell-buffer';
import { alpha, type Color, named } from '../core/color';

/**
 * Half-block pixels: each cell holds two square pixels, top and bottom, drawn
 * with '▀' (fg = top, bg = bottom), '█' or a space. With cells about twice as
 * tall as wide, this doubles vertical resolution and gives square pixels.
 * Pixel space is cols x (rows * 2).
 */
const UPPER = 0x2580; // ▀
const LOWER = 0x2584; // ▄
const FULL = 0x2588; // █
const SPACE = 32;

/** Top and bottom pixel colors of a cell, reading any half-block encoding. */
function readCell(buffer: CellBuffer, i: number): [Color, Color] {
  const g = buffer.glyph[i]!;
  const fg = buffer.fg[i]!;
  const bg = buffer.bg[i]!;
  if (g === UPPER) return [fg, bg];
  if (g === LOWER) return [bg, fg];
  if (g === FULL) return [fg, fg];
  return [bg, bg];
}

function writeCell(buffer: CellBuffer, i: number, top: Color, bottom: Color): void {
  if (top === bottom) {
    if (alpha(top) === 0) {
      buffer.glyph[i] = SPACE;
      buffer.bg[i] = top;
    } else {
      buffer.glyph[i] = FULL;
      buffer.fg[i] = top;
      buffer.bg[i] = named.transparent;
    }
    return;
  }
  if (alpha(top) === 0) {
    buffer.glyph[i] = LOWER;
    buffer.fg[i] = bottom;
    buffer.bg[i] = top;
    return;
  }
  buffer.glyph[i] = UPPER;
  buffer.fg[i] = top;
  buffer.bg[i] = bottom;
}

/** Set one half-block pixel. Coordinates are floored; out of range is ignored. */
export function setPixel(buffer: CellBuffer, x: number, y: number, color: Color): void {
  const px = Math.floor(x);
  const py = Math.floor(y);
  if (px < 0 || py < 0 || px >= buffer.cols || py >= buffer.rows * 2) return;
  const i = (py >> 1) * buffer.cols + px;
  const [top, bottom] = readCell(buffer, i);
  if (py & 1) writeCell(buffer, i, top, color);
  else writeCell(buffer, i, color, bottom);
}

/** Color of one half-block pixel, or transparent when out of range or not a block cell. */
export function getPixel(buffer: CellBuffer, x: number, y: number): Color {
  const px = Math.floor(x);
  const py = Math.floor(y);
  if (px < 0 || py < 0 || px >= buffer.cols || py >= buffer.rows * 2) return named.transparent;
  const [top, bottom] = readCell(buffer, (py >> 1) * buffer.cols + px);
  return py & 1 ? bottom : top;
}

/** Fill a rectangle of half-block pixels. */
export function fillPixels(buffer: CellBuffer, x: number, y: number, w: number, h: number, color: Color): void {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.floor(x + w);
  const y1 = Math.floor(y + h);
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) setPixel(buffer, px, py, color);
}
