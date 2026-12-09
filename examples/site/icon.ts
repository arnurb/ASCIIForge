import { CellBuffer, bufferToSvg, drawIcon } from '../../src';

/** Rows in the icon; cells are twice as tall as wide, so it is twice as many columns. */
export const ICON_ROWS = 10;

/**
 * The favicon: the stylus point on a scrap of palm leaf, its fresh letters
 * glowing, on a dark rounded tile, as an SVG of text glyphs.
 */
export function iconSvg(): string {
  const buf = new CellBuffer(ICON_ROWS * 2, ICON_ROWS);
  drawIcon(buf, ICON_ROWS);
  return bufferToSvg(buf, { cell: 6, background: '#0b0d10', radius: ICON_ROWS * 2 * 6 * 0.18 });
}
