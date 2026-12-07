import { Random } from '../core/random';
import { createOffscreenCanvas } from '../platform/canvas';
import { FONT_5X7 } from './font5x7';
import { PAGE_DEFAULTS, type PageSetup, type PrintLine, lineStyle, lineText } from './page';

/**
 * A dot-matrix font: every character is a grid of pins, fired or not, 7 wide
 * and 9 tall like a 9-pin printer's draft mode. The built-in one is the 5x7
 * ASCII font in font5x7.ts; characters it lacks print as '?'.
 */
export class DotFont {
  readonly cols = 7;
  readonly rows = 9;
  private readonly glyphs = new Map<string, Uint8Array>();

  constructor(table: ReadonlyArray<readonly [string, string]> = FONT_5X7) {
    for (const [ch, art] of table) {
      const g = new Uint8Array(this.cols * this.rows);
      art.split(' ').forEach((row, r) => {
        const pad = (this.cols - row.length) >> 1;
        for (let c = 0; c < row.length; c++) if (row[c] === '#') g[r * this.cols + pad + c] = 1;
      });
      this.glyphs.set(ch, g);
    }
    this.glyphs.set(' ', new Uint8Array(this.cols * this.rows));
  }

  /** cols * rows flags, row by row, top first. */
  glyph(ch: string): Uint8Array {
    return this.glyphs.get(ch) ?? this.glyphs.get('?')!;
  }

  /** Pins as text ('#' fired, '.' not), for tests and debugging. */
  art(ch: string): string[] {
    const g = this.glyph(ch);
    return Array.from({ length: this.rows }, (_, r) => Array.from(g.subarray(r * this.cols, (r + 1) * this.cols), (b) => (b ? '#' : '.')).join(''));
  }
}

export interface FanfoldStyle {
  /** Pixels per inch. Default 150; 200 or more for printing. */
  dpi?: number;
  paper?: string;
  ink?: string;
  /** Pale green bands every half inch, like computer paper. Default true. */
  greenbar?: boolean;
  /** Seed for the ink's unevenness. */
  seed?: number;
}

/** Tractor strip width on each side, inches. */
const STRIP = 0.5;
/** Blank space between the strip and the first column, inches. */
const GUTTER = 0.25;

/** Size of one fanfold page in pixels: 9.5 x 11 inches for 80 columns. */
export function fanfoldPageSize(setup: PageSetup = {}, style: FanfoldStyle = {}): { width: number; height: number } {
  const { cols, pageLines } = { ...PAGE_DEFAULTS, ...setup };
  const dpi = style.dpi ?? 150;
  return { width: Math.round((cols / 10 + 2 * GUTTER + 2 * STRIP) * dpi), height: Math.round((pageLines / 6) * dpi) };
}

/**
 * Draw pages onto a 2D context as one continuous fanfold strip, from y = 0
 * down: paper with green bars, tractor holes and perforations, and the text
 * struck as round ink dots (bold lines struck twice, half a dot apart; wide
 * lines with every dot column doubled).
 */
export function drawFanfold(ctx: CanvasRenderingContext2D, pages: readonly PrintLine[][], font: DotFont, setup: PageSetup = {}, style: FanfoldStyle = {}): void {
  const { pageLines } = { ...PAGE_DEFAULTS, ...setup };
  const dpi = style.dpi ?? 150;
  const { width, height } = fanfoldPageSize(setup, style);
  const lineH = dpi / 6;
  const charW = dpi / 10;
  const pitch = dpi / 72;
  const radius = pitch * 0.62;
  const rand = new Random(style.seed ?? 1);
  const ink = style.ink ?? '#26232e';

  pages.forEach((page, p) => {
    const top = p * height;
    // Paper.
    ctx.fillStyle = style.paper ?? '#f7f4ea';
    ctx.fillRect(0, top, width, height);
    if (style.greenbar !== false) {
      ctx.fillStyle = 'rgba(150, 205, 160, 0.33)';
      for (let l = 0; l < pageLines; l += 6) ctx.fillRect(STRIP * dpi, top + l * lineH, width - 2 * STRIP * dpi, 3 * lineH);
    }
    // Tractor strips: holes every half inch, and the perforation to tear them off.
    ctx.fillStyle = '#d9d5c6';
    ctx.strokeStyle = '#b8b3a2';
    ctx.lineWidth = Math.max(1, dpi / 150);
    for (let y = 0.25; y < pageLines / 6; y += 0.5) {
      for (const x of [STRIP / 2, width / dpi - STRIP / 2]) {
        ctx.beginPath();
        ctx.arc(x * dpi, top + y * dpi, 0.078 * dpi, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.setLineDash([dpi * 0.03, dpi * 0.03]);
    ctx.beginPath();
    for (const x of [STRIP * dpi, width - STRIP * dpi]) {
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + height);
    }
    if (p > 0) {
      ctx.moveTo(0, top);
      ctx.lineTo(width, top);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Text, as dots.
    ctx.fillStyle = ink;
    const left = (STRIP + GUTTER) * dpi;
    page.forEach((line, row) => {
      const text = lineText(line);
      if (!text) return;
      const { bold, wide } = lineStyle(line);
      const strength = 0.78 + rand.next() * 0.2;
      const y0 = top + row * lineH + (lineH - font.rows * pitch) / 2 + pitch / 2;
      const strikes = bold ? [0, pitch * 0.5] : [0];
      const xs = wide ? 2 : 1;
      for (let i = 0; i < text.length; i++) {
        const g = font.glyph(text[i]!);
        const x0 = left + i * charW * xs;
        for (let r = 0; r < font.rows; r++) {
          for (let c = 0; c < font.cols; c++) {
            if (!g[r * font.cols + c]) continue;
            for (let k = 0; k < xs; k++) {
              for (const dx of strikes) {
                ctx.globalAlpha = Math.min(1, strength * (0.8 + rand.next() * 0.25));
                ctx.beginPath();
                ctx.arc(x0 + (c * xs + k) * pitch + dx + pitch / 2, y0 + r * pitch, radius, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }
      }
    });
    ctx.globalAlpha = 1;
  });
}

/**
 * Pages as canvases: one per page (for printing a sheet per page), or one
 * continuous strip (for saving an image to share).
 */
export function renderFanfold(pages: readonly PrintLine[][], font: DotFont, setup: PageSetup = {}, style: FanfoldStyle = {}, strip = false): HTMLCanvasElement[] {
  const { width, height } = fanfoldPageSize(setup, style);
  const groups = strip ? [pages] : pages.map((p) => [p]);
  return groups.map((g) => {
    const canvas = createOffscreenCanvas(width, height * g.length);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    drawFanfold(ctx, g, font, setup, style);
    return canvas;
  });
}
