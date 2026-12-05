import { type Color, named } from '../core/color';

const SPACE = 32;

/**
 * The engine's single render target: a fixed grid of character cells stored as
 * typed arrays. Every renderer writes here; only backends turn it into pixels.
 */
export class CellBuffer {
  readonly cols: number;
  readonly rows: number;
  readonly size: number;
  /** Unicode code point per cell. */
  readonly glyph: Uint32Array;
  /** Foreground color per cell, packed RGBA. */
  readonly fg: Uint32Array;
  /** Background color per cell, packed RGBA. Alpha 0 means "use the clear color". */
  readonly bg: Uint32Array;
  /** Depth per cell; smaller is closer. Cleared to +Infinity. */
  readonly depth: Float32Array;

  constructor(cols: number, rows: number) {
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0) {
      throw new Error(`CellBuffer size must be positive integers, got ${cols} x ${rows}`);
    }
    this.cols = cols;
    this.rows = rows;
    this.size = cols * rows;
    this.glyph = new Uint32Array(this.size);
    this.fg = new Uint32Array(this.size);
    this.bg = new Uint32Array(this.size);
    this.depth = new Float32Array(this.size);
    this.clear();
  }

  clear(glyph = SPACE, fg: Color = named.white, bg: Color = named.transparent): void {
    this.glyph.fill(glyph);
    this.fg.fill(fg);
    this.bg.fill(bg);
    this.depth.fill(Infinity);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
  }

  /** Index of the cell containing (x, y) after rounding, or -1 when outside. */
  index(x: number, y: number): number {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    return cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows ? cy * this.cols + cx : -1;
  }

  /** Write one cell. `ch` is a string (first code point used) or a code point. */
  set(x: number, y: number, ch: string | number, fg: Color = named.white, bg?: Color): void {
    const i = this.index(x, y);
    if (i < 0) return;
    this.glyph[i] = typeof ch === 'number' ? ch : (ch.codePointAt(0) ?? SPACE);
    this.fg[i] = fg;
    if (bg !== undefined) this.bg[i] = bg;
  }

  /** Write one cell only if `z` is closer than what is already there. */
  setDepth(x: number, y: number, z: number, ch: string | number, fg: Color, bg?: Color): boolean {
    const i = this.index(x, y);
    if (i < 0 || !(z < this.depth[i]!)) return false;
    this.depth[i] = z;
    this.glyph[i] = typeof ch === 'number' ? ch : (ch.codePointAt(0) ?? SPACE);
    this.fg[i] = fg;
    if (bg !== undefined) this.bg[i] = bg;
    return true;
  }

  getGlyph(x: number, y: number): string {
    const i = this.index(x, y);
    return i < 0 ? '' : String.fromCodePoint(this.glyph[i]!);
  }

  /** Draw a string left to right; newlines start a new row at the same x. */
  text(x: number, y: number, str: string, fg: Color = named.white, bg?: Color): void {
    let cx = Math.floor(x);
    let cy = Math.floor(y);
    for (const ch of str) {
      if (ch === '\n') {
        cx = Math.floor(x);
        cy++;
        continue;
      }
      this.set(cx++, cy, ch, fg, bg);
    }
  }

  /** Fill a rectangle with one glyph. */
  rect(x: number, y: number, w: number, h: number, ch: string | number, fg: Color = named.white, bg?: Color): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.cols, Math.floor(x + w));
    const y1 = Math.min(this.rows, Math.floor(y + h));
    const code = typeof ch === 'number' ? ch : (ch.codePointAt(0) ?? SPACE);
    for (let cy = y0; cy < y1; cy++) {
      for (let cx = x0; cx < x1; cx++) {
        const i = cy * this.cols + cx;
        this.glyph[i] = code;
        this.fg[i] = fg;
        if (bg !== undefined) this.bg[i] = bg;
      }
    }
  }

  /** Bresenham line between two cell positions. */
  line(x0: number, y0: number, x1: number, y1: number, ch: string | number, fg: Color = named.white, bg?: Color): void {
    let x = Math.floor(x0);
    let y = Math.floor(y0);
    const tx = Math.floor(x1);
    const ty = Math.floor(y1);
    const dx = Math.abs(tx - x);
    const dy = -Math.abs(ty - y);
    const sx = x < tx ? 1 : -1;
    const sy = y < ty ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x, y, ch, fg, bg);
      if (x === tx && y === ty) return;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }

  copyFrom(other: CellBuffer): void {
    if (other.cols !== this.cols || other.rows !== this.rows) throw new Error('CellBuffer size mismatch');
    this.glyph.set(other.glyph);
    this.fg.set(other.fg);
    this.bg.set(other.bg);
    this.depth.set(other.depth);
  }

  /** True when cell i differs from the same cell in `other` (used for dirty-cell redraws). */
  cellDiffers(other: CellBuffer, i: number): boolean {
    return this.glyph[i] !== other.glyph[i] || this.fg[i] !== other.fg[i] || this.bg[i] !== other.bg[i];
  }

  /** The glyphs as plain text, one line per row. Used by tests and the DOM backend. */
  toText(): string {
    const lines: string[] = [];
    for (let y = 0; y < this.rows; y++) {
      let line = '';
      for (let x = 0; x < this.cols; x++) line += String.fromCodePoint(this.glyph[y * this.cols + x]!);
      lines.push(line);
    }
    return lines.join('\n');
  }

  /** FNV-1a hash of glyphs and colors: a compact fingerprint for golden-frame tests. */
  hash(): string {
    let h = 0x811c9dc5;
    const mix = (arr: Uint32Array) => {
      for (let i = 0; i < arr.length; i++) {
        h = Math.imul(h ^ arr[i]!, 0x01000193) >>> 0;
      }
    };
    mix(this.glyph);
    mix(this.fg);
    mix(this.bg);
    return h.toString(16).padStart(8, '0');
  }
}
