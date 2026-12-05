import type { CellBuffer } from '../render/cell-buffer';
import { type Color, named, rgb, shade } from '../core/color';

/**
 * Drawing helpers for interface chrome: framed boxes, bars and wrapped text,
 * all made of characters.
 */

/** Corner and edge characters for a box: tl, tr, bl, br, horizontal, vertical. */
export interface BoxStyle {
  tl: string;
  tr: string;
  bl: string;
  br: string;
  h: string;
  v: string;
}

export const boxStyles = {
  /** Plain ASCII: +--+ and |. */
  ascii: { tl: '+', tr: '+', bl: '+', br: '+', h: '-', v: '|' },
  single: { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│' },
  double: { tl: '╔', tr: '╗', bl: '╚', br: '╝', h: '═', v: '║' },
  round: { tl: '╭', tr: '╮', bl: '╰', br: '╯', h: '─', v: '│' },
  heavy: { tl: '┏', tr: '┓', bl: '┗', br: '┛', h: '━', v: '┃' },
} satisfies Record<string, BoxStyle>;

export type BoxStyleName = keyof typeof boxStyles;

/** Colors shared by widgets. Make your own with { ...defaultTheme, accent: ... }. */
export interface Theme {
  fg: Color;
  dim: Color;
  accent: Color;
  disabled: Color;
  /** Panel fill. */
  bg: Color;
  /** Fill behind the hovered or selected item. */
  hoverBg: Color;
  border: Color;
  box: BoxStyleName | BoxStyle;
}

export const defaultTheme: Theme = {
  fg: rgb(215, 221, 228),
  dim: rgb(125, 135, 148),
  accent: rgb(126, 231, 135),
  disabled: rgb(70, 76, 86),
  bg: rgb(12, 15, 20),
  hoverBg: rgb(30, 52, 38),
  border: rgb(70, 84, 100),
  box: 'single',
};

export interface FrameOptions {
  style?: BoxStyleName | BoxStyle;
  fg?: Color;
  /** Fill the inside with this background (and blank it). Omit to leave the inside alone. */
  fill?: Color;
  title?: string;
  titleFg?: Color;
}

/** Draw a box outline (w and h include the border), with an optional title in the top edge. */
export function drawFrame(buf: CellBuffer, x: number, y: number, w: number, h: number, options: FrameOptions = {}): void {
  if (w < 2 || h < 2) return;
  const s = typeof options.style === 'object' ? options.style : boxStyles[options.style ?? 'single'];
  const fg = options.fg ?? named.white;
  const bg = options.fill;
  if (bg !== undefined) buf.rect(x + 1, y + 1, w - 2, h - 2, ' ', fg, bg);
  for (let i = 1; i < w - 1; i++) {
    buf.set(x + i, y, s.h, fg, bg);
    buf.set(x + i, y + h - 1, s.h, fg, bg);
  }
  for (let j = 1; j < h - 1; j++) {
    buf.set(x, y + j, s.v, fg, bg);
    buf.set(x + w - 1, y + j, s.v, fg, bg);
  }
  buf.set(x, y, s.tl, fg, bg);
  buf.set(x + w - 1, y, s.tr, fg, bg);
  buf.set(x, y + h - 1, s.bl, fg, bg);
  buf.set(x + w - 1, y + h - 1, s.br, fg, bg);
  if (options.title) {
    const t = ` ${options.title} `.slice(0, Math.max(0, w - 4));
    buf.text(x + 2, y, t, options.titleFg ?? fg, bg);
  }
}

export interface BarOptions {
  fill?: string;
  empty?: string;
  fg?: Color;
  emptyFg?: Color;
  bg?: Color;
}

/** A horizontal meter, e.g. [=====-----]. `frac` is 0..1; partial cells round down. */
export function drawBar(buf: CellBuffer, x: number, y: number, w: number, frac: number, options: BarOptions = {}): void {
  const n = Math.max(0, Math.min(w, Math.floor(w * Math.max(0, Math.min(1, frac)) + 1e-9)));
  const fg = options.fg ?? named.white;
  for (let i = 0; i < w; i++) {
    if (i < n) buf.set(x + i, y, options.fill ?? '=', fg, options.bg);
    else buf.set(x + i, y, options.empty ?? '-', options.emptyFg ?? fg, options.bg);
  }
}

/** Split text into lines no wider than `w`, breaking at spaces where it can. Keeps explicit newlines. */
export function wrapText(str: string, w: number): string[] {
  const out: string[] = [];
  for (const para of str.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      let rest = word;
      while (rest.length > w) {
        if (line) out.push(line);
        out.push(rest.slice(0, w));
        rest = rest.slice(w);
        line = '';
      }
      if (!line) line = rest;
      else if (line.length + 1 + rest.length <= w) line += ` ${rest}`;
      else {
        out.push(line);
        line = rest;
      }
    }
    out.push(line);
  }
  return out;
}

/** Draw wrapped text in a column `w` wide. Returns the number of rows used (capped at maxRows). */
export function drawWrapped(buf: CellBuffer, x: number, y: number, w: number, str: string, fg?: Color, maxRows = Infinity): number {
  const lines = wrapText(str, w).slice(0, maxRows);
  lines.forEach((l, i) => buf.text(x, y + i, l, fg));
  return lines.length;
}

/** Draw text centered on column cx. */
export function drawCentered(buf: CellBuffer, cx: number, y: number, str: string, fg?: Color, bg?: Color): void {
  buf.text(Math.floor(cx - str.length / 2), y, str, fg, bg);
}

/**
 * Darken everything already drawn (or one rectangle of it), for the backdrop
 * behind a pause menu or dialog. k = 0.4 keeps 40% of the brightness.
 */
export function dimBuffer(buf: CellBuffer, k: number, x = 0, y = 0, w = buf.cols, h = buf.rows): void {
  for (let j = Math.max(0, y); j < Math.min(buf.rows, y + h); j++) {
    for (let i = Math.max(0, x); i < Math.min(buf.cols, x + w); i++) {
      const n = j * buf.cols + i;
      buf.fg[n] = shade(buf.fg[n]!, k);
      buf.bg[n] = shade(buf.bg[n]!, k);
    }
  }
}
