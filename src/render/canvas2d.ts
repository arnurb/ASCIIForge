import { CellBuffer } from '../core/cell-buffer';
import { type Color, alpha, named, toCss } from '../core/color';

export interface Canvas2DOptions {
  /** CSS font family; must be monospace. */
  fontFamily?: string;
  /** Font size in CSS pixels. Cell size is derived from it. */
  fontSize?: number;
  /** Background for cells whose bg alpha is 0. */
  clearColor?: Color;
}

/**
 * Presents a CellBuffer on a 2D canvas, redrawing only cells that changed since
 * the last present. Cell size comes from measuring the font.
 */
export class Canvas2DRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly cellWidth: number;
  readonly cellHeight: number;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly previous: CellBuffer;
  private readonly font: string;
  private readonly clearColor: Color;
  private readonly baseline: number;
  private forceFull = true;
  /** Cells redrawn on the last present, for the profiler overlay. */
  lastDirtyCount = 0;

  constructor(
    private readonly buffer: CellBuffer,
    canvas: HTMLCanvasElement,
    options: Canvas2DOptions = {},
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    const size = options.fontSize ?? 16;
    this.font = `${size}px ${options.fontFamily ?? '"JetBrains Mono", "Fira Code", Menlo, Consolas, monospace'}`;
    this.clearColor = options.clearColor ?? named.black;

    ctx.font = this.font;
    const m = ctx.measureText('M');
    this.cellWidth = Math.ceil(m.width);
    this.cellHeight = Math.ceil(size * 1.2);
    this.baseline = Math.round(this.cellHeight * 0.8);

    const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
    canvas.width = buffer.cols * this.cellWidth * dpr;
    canvas.height = buffer.rows * this.cellHeight * dpr;
    canvas.style.width = `${buffer.cols * this.cellWidth}px`;
    canvas.style.height = `${buffer.rows * this.cellHeight}px`;
    ctx.scale(dpr, dpr);

    this.previous = new CellBuffer(buffer.cols, buffer.rows);
  }

  /** Redraw every cell on the next present (after a resize or context loss). */
  invalidate(): void {
    this.forceFull = true;
  }

  present(): void {
    const { buffer, previous, ctx, cellWidth: cw, cellHeight: ch } = this;
    ctx.font = this.font;
    ctx.textBaseline = 'alphabetic';
    let dirty = 0;
    let lastFill = -1;
    for (let i = 0; i < buffer.size; i++) {
      if (!this.forceFull && !buffer.cellDiffers(previous, i)) continue;
      dirty++;
      const x = (i % buffer.cols) * cw;
      const y = Math.floor(i / buffer.cols) * ch;
      const bg = buffer.bg[i]!;
      const bgColor = alpha(bg) === 0 ? this.clearColor : bg;
      if (bgColor !== lastFill) {
        ctx.fillStyle = toCss(bgColor);
        lastFill = bgColor;
      }
      ctx.fillRect(x, y, cw, ch);
      const glyph = buffer.glyph[i]!;
      if (glyph !== 32) {
        const fg = buffer.fg[i]!;
        ctx.fillStyle = toCss(fg);
        lastFill = fg;
        if (!drawBlock(ctx, glyph, x, y, cw, ch)) ctx.fillText(String.fromCodePoint(glyph), x, y + this.baseline);
      }
    }
    previous.copyFrom(buffer);
    this.forceFull = false;
    this.lastDirtyCount = dirty;
  }
}

/**
 * Block elements drawn as rectangles instead of font glyphs, so half-block pixels
 * tile with no seams whatever the font's line height. Returns false for other glyphs.
 */
function drawBlock(ctx: CanvasRenderingContext2D, glyph: number, x: number, y: number, w: number, h: number): boolean {
  switch (glyph) {
    case 0x2588: // █
      ctx.fillRect(x, y, w, h);
      return true;
    case 0x2580: // ▀
      ctx.fillRect(x, y, w, Math.ceil(h / 2));
      return true;
    case 0x2584: // ▄
      ctx.fillRect(x, y + Math.floor(h / 2), w, h - Math.floor(h / 2));
      return true;
    case 0x258c: // ▌
      ctx.fillRect(x, y, Math.ceil(w / 2), h);
      return true;
    case 0x2590: // ▐
      ctx.fillRect(x + Math.floor(w / 2), y, w - Math.floor(w / 2), h);
      return true;
    default:
      return false;
  }
}
