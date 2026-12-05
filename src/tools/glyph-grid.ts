import type { CellBuffer } from '../render/cell-buffer';
import type { Color } from '../core/color';

/**
 * A grid of characters with an optional color per cell: the document type for
 * maps (where each character is a tile) and sprites (where each character is
 * art). Painting operations work on it directly and are what the editor uses,
 * but they are plain functions any tool or game can call.
 *
 * Color 0 means "no color": the reader picks one (a map's legend, a sprite's
 * team color).
 */
export class GlyphGrid {
  w: number;
  h: number;
  chars: string[];
  colors: Uint32Array;

  constructor(w: number, h: number, fill = ' ') {
    this.w = w;
    this.h = h;
    this.chars = new Array<string>(w * h).fill(fill);
    this.colors = new Uint32Array(w * h);
  }

  /** From text rows; short rows are padded with `pad`. */
  static fromRows(rows: readonly string[], pad = ' ', colors?: readonly number[]): GlyphGrid {
    const h = rows.length;
    const w = Math.max(1, ...rows.map((r) => [...r].length));
    const g = new GlyphGrid(w, h, pad);
    rows.forEach((r, y) => [...r].forEach((ch, x) => (g.chars[y * w + x] = ch)));
    if (colors) for (let i = 0; i < Math.min(colors.length, g.colors.length); i++) g.colors[i] = colors[i]! >>> 0;
    return g;
  }

  toRows(): string[] {
    const out: string[] = [];
    for (let y = 0; y < this.h; y++) out.push(this.chars.slice(y * this.w, (y + 1) * this.w).join(''));
    return out;
  }

  clone(): GlyphGrid {
    const g = new GlyphGrid(this.w, this.h);
    g.chars = this.chars.slice();
    g.colors = this.colors.slice();
    return g;
  }

  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  get(x: number, y: number): string {
    return this.inside(x, y) ? this.chars[y * this.w + x]! : '';
  }

  color(x: number, y: number): Color {
    return this.inside(x, y) ? this.colors[y * this.w + x]! : 0;
  }

  /** Set a cell. Returns false when outside or unchanged. */
  set(x: number, y: number, ch: string, color: Color = 0): boolean {
    if (!this.inside(x, y)) return false;
    const i = y * this.w + x;
    if (this.chars[i] === ch && this.colors[i] === color) return false;
    this.chars[i] = ch;
    this.colors[i] = color;
    return true;
  }

  /** Count cells holding `ch`. */
  count(ch: string): number {
    let n = 0;
    for (const c of this.chars) if (c === ch) n++;
    return n;
  }

  /** Cells holding `ch`, in reading order. */
  find(ch: string): { x: number; y: number }[] {
    const out: { x: number; y: number }[] = [];
    this.chars.forEach((c, i) => c === ch && out.push({ x: i % this.w, y: Math.floor(i / this.w) }));
    return out;
  }

  /** A copy resized to w x h, keeping the top-left content. */
  resized(w: number, h: number, fill = ' '): GlyphGrid {
    const g = new GlyphGrid(w, h, fill);
    for (let y = 0; y < Math.min(h, this.h); y++) for (let x = 0; x < Math.min(w, this.w); x++) g.set(x, y, this.get(x, y), this.color(x, y));
    return g;
  }

  /** Draw onto a cell buffer, using `colorOf` for cells without their own color. */
  draw(buf: CellBuffer, ox: number, oy: number, colorOf: (ch: string) => Color, bg?: Color): void {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = y * this.w + x;
        buf.set(ox + x, oy + y, this.chars[i]!, this.colors[i] || colorOf(this.chars[i]!), bg);
      }
    }
  }
}

/** Cells on a line between two points (Bresenham), endpoints included. */
export function lineCells(x0: number, y0: number, x1: number, y1: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    out.push({ x, y });
    if (x === x1 && y === y1) return out;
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

/** Cells of a rectangle between two corners, outline only or filled. */
export function rectCells(x0: number, y0: number, x1: number, y1: number, filled: boolean): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const [ax, bx] = x0 < x1 ? [x0, x1] : [x1, x0];
  const [ay, by] = y0 < y1 ? [y0, y1] : [y1, y0];
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) if (filled || x === ax || x === bx || y === ay || y === by) out.push({ x, y });
  return out;
}

/** Flood fill (4-way) from (x, y) over cells matching its character and color. Returns cells changed. */
export function floodFill(g: GlyphGrid, x: number, y: number, ch: string, color: Color = 0): number {
  if (!g.inside(x, y)) return 0;
  const from = g.get(x, y);
  const fromColor = g.color(x, y);
  if (from === ch && fromColor === color) return 0;
  const stack = [y * g.w + x];
  const seen = new Uint8Array(g.w * g.h);
  let n = 0;
  while (stack.length) {
    const i = stack.pop()!;
    if (seen[i]) continue;
    seen[i] = 1;
    if (g.chars[i] !== from || g.colors[i] !== fromColor) continue;
    g.chars[i] = ch;
    g.colors[i] = color;
    n++;
    const cx = i % g.w;
    const cy = (i - cx) / g.w;
    if (cx > 0) stack.push(i - 1);
    if (cx < g.w - 1) stack.push(i + 1);
    if (cy > 0) stack.push(i - g.w);
    if (cy < g.h - 1) stack.push(i + g.w);
  }
  return n;
}
