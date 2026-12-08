import { toCss } from '../core/color';
import type { CellBuffer } from './cell-buffer';

export interface SvgOptions {
  /** Cell width in SVG units. Default 6; height is twice the width. */
  cell?: number;
  /** Background fill, a CSS color. Default none (transparent). */
  background?: string;
  /** Rounded corners for the background, in SVG units. Default 0. */
  radius?: number;
  /** CSS font-family. Default a monospace stack. */
  fontFamily?: string;
  /** CSS font-weight. Default 'bold', which keeps tiny glyphs visible. */
  fontWeight?: string;
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * A frame as a standalone SVG of text glyphs, one <text> per filled cell, laid
 * out on the cell grid. For icons, favicons and print: the glyphs stay real
 * characters, scaled by the viewer.
 */
export function bufferToSvg(buf: CellBuffer, o: SvgOptions = {}): string {
  const w = o.cell ?? 6;
  const h = w * 2;
  const W = buf.cols * w;
  const H = buf.rows * h;
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
  if (o.background) parts.push(`<rect width="${W}" height="${H}" rx="${o.radius ?? 0}" fill="${o.background}"/>`);
  const family = o.fontFamily ?? "ui-monospace, 'SF Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace";
  parts.push(`<g font-family="${family}" font-weight="${o.fontWeight ?? 'bold'}" font-size="${(w / 0.6).toFixed(2)}" text-anchor="middle">`);
  for (let y = 0; y < buf.rows; y++) {
    for (let x = 0; x < buf.cols; x++) {
      const i = y * buf.cols + x;
      const code = buf.glyph[i]!;
      if (code === 32 || code === 0) continue;
      const fill = toCss(buf.fg[i]!);
      parts.push(`<text x="${x * w + w / 2}" y="${y * h + h * 0.78}" fill="${fill}">${escape(String.fromCodePoint(code))}</text>`);
    }
  }
  parts.push('</g></svg>');
  return parts.join('\n');
}
