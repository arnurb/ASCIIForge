import type { CellBuffer } from './cell-buffer';
import type { Color } from '../core/color';
import { setPixel } from './pixels';

/**
 * A 3x5 pixel font for scores and titles, drawn with half-block pixels.
 * Each glyph is five rows of three bits, top row first.
 */
const GLYPHS: Record<string, string> = {
  '0': '111 101 101 101 111',
  '1': '010 110 010 010 111',
  '2': '111 001 111 100 111',
  '3': '111 001 011 001 111',
  '4': '101 101 111 001 001',
  '5': '111 100 111 001 111',
  '6': '111 100 111 101 111',
  '7': '111 001 010 010 010',
  '8': '111 101 111 101 111',
  '9': '111 101 111 001 111',
  A: '010 101 111 101 101',
  B: '110 101 110 101 110',
  C: '011 100 100 100 011',
  D: '110 101 101 101 110',
  E: '111 100 110 100 111',
  F: '111 100 110 100 100',
  G: '011 100 101 101 011',
  H: '101 101 111 101 101',
  I: '111 010 010 010 111',
  J: '001 001 001 101 010',
  K: '101 101 110 101 101',
  L: '100 100 100 100 111',
  M: '101 111 111 101 101',
  N: '110 101 101 101 101',
  O: '010 101 101 101 010',
  P: '111 101 111 100 100',
  Q: '010 101 101 110 011',
  R: '110 101 110 101 101',
  S: '011 100 010 001 110',
  T: '111 010 010 010 010',
  U: '101 101 101 101 111',
  V: '101 101 101 101 010',
  W: '101 101 111 111 101',
  X: '101 101 010 101 101',
  Y: '101 101 010 010 010',
  Z: '111 001 010 100 111',
  '!': '010 010 010 000 010',
  '-': '000 000 111 000 000',
  ':': '000 010 000 010 000',
  '.': '000 000 000 000 010',
  ' ': '000 000 000 000 000',
};

const BITMAPS = new Map<string, boolean[]>(
  Object.entries(GLYPHS).map(([ch, rows]) => [ch, [...rows.replace(/ /g, '')].map((b) => b === '1')]),
);

export const PIXEL_FONT_WIDTH = 3;
export const PIXEL_FONT_HEIGHT = 5;

/** Width in pixels of `str` at `scale`, with one scaled pixel between glyphs. */
export function pixelTextWidth(str: string, scale = 1): number {
  return str.length === 0 ? 0 : (str.length * (PIXEL_FONT_WIDTH + 1) - 1) * scale;
}

/** Draw `str` in pixel space (cols x rows*2). Unknown characters draw as blanks. */
export function pixelText(buffer: CellBuffer, x: number, y: number, str: string, color: Color, scale = 1): void {
  let cx = Math.floor(x);
  const cy = Math.floor(y);
  for (const ch of str.toUpperCase()) {
    const bits = BITMAPS.get(ch);
    if (bits) {
      for (let r = 0; r < PIXEL_FONT_HEIGHT; r++) {
        for (let c = 0; c < PIXEL_FONT_WIDTH; c++) {
          if (!bits[r * PIXEL_FONT_WIDTH + c]) continue;
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) setPixel(buffer, cx + c * scale + sx, cy + r * scale + sy, color);
          }
        }
      }
    }
    cx += (PIXEL_FONT_WIDTH + 1) * scale;
  }
}

export interface BannerOptions {
  /**
   * Character drawn for each lit bit. Default '#'. Pass 'self' to build each
   * letter out of itself (a 'P' made of P's).
   */
  ink?: string;
  /** Cells per bit horizontally. Default 1. */
  scaleX?: number;
  /** Cells per bit vertically. Default 1. */
  scaleY?: number;
}

/** Width in cells of `str` drawn with banner(). */
export function bannerWidth(str: string, options: BannerOptions = {}): number {
  return pixelTextWidth(str, 1) * (options.scaleX ?? 1);
}

/**
 * ASCII-art banner text: the 3x5 font drawn in whole cells with a character,
 * like old terminal title screens. Unknown characters draw as blanks.
 */
export function banner(buffer: CellBuffer, x: number, y: number, str: string, fg: Color, options: BannerOptions = {}): void {
  const { ink = '#', scaleX = 1, scaleY = 1 } = options;
  let cx = Math.floor(x);
  const cy = Math.floor(y);
  for (const raw of str) {
    const ch = raw.toUpperCase();
    const bits = BITMAPS.get(ch);
    const glyph = ink === 'self' ? ch : ink;
    if (bits) {
      for (let r = 0; r < PIXEL_FONT_HEIGHT; r++) {
        for (let c = 0; c < PIXEL_FONT_WIDTH; c++) {
          if (!bits[r * PIXEL_FONT_WIDTH + c]) continue;
          for (let sy = 0; sy < scaleY; sy++) {
            for (let sx = 0; sx < scaleX; sx++) buffer.set(cx + c * scaleX + sx, cy + r * scaleY + sy, glyph, fg);
          }
        }
      }
    }
    cx += (PIXEL_FONT_WIDTH + 1) * scaleX;
  }
}
