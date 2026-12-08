import { CellBuffer, LOGO_STRIKE_AT, bufferToSvg, drawMark, markLayout } from '../../src';

/** Mark size for the icon: small, so the glyphs stay chunky at 32 px. */
export const ICON_SIZE = 6;

/**
 * The favicon: the engine's render of the mark just as the hammer lands, cropped
 * to the cube and the hammer head on a dark rounded tile, as an SVG of text glyphs.
 */
export function iconSvg(): string {
  const u = ICON_SIZE;
  const m = markLayout(0, 0, u);
  const big = new CellBuffer(m.width, m.height);
  drawMark(big, m.cx, m.cy, { size: u, time: LOGO_STRIKE_AT + 0.05, floor: false, embers: false, sparks: false, fade: 1.35 });
  // A square crop (cells are twice as tall as wide) from the cube's bottom up.
  const rows = 10;
  const cols = rows * 2;
  const bottom = m.cy + Math.ceil((1.15 * u) / 2);
  const left = m.cx - Math.floor(cols / 2) + 1;
  const buf = new CellBuffer(cols, rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = big.index(left + x, bottom - rows + 1 + y);
      if (i >= 0) buf.set(x, y, big.glyph[i]!, big.fg[i]!);
    }
  }
  return bufferToSvg(buf, { cell: 6, background: '#0b0d10', radius: cols * 6 * 0.18 });
}
