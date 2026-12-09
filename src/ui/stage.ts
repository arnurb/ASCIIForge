import { type Color, rgb } from '../core/color';
import type { CellBuffer } from '../render/cell-buffer';

/**
 * The rangamanch (stage) the credits play on: a proscenium arch of glyphs
 * around a rectangle, crimson curtains that part to show what is inside, a
 * spotlight star on the lintel and a small glyph dancer taking bows on the
 * boards. Drawn around something else (the credits list) rather than on its
 * own, and every frame is a pure function of `time` since the stage opened.
 */

type RGB = readonly [number, number, number];

const CRIMSON: RGB = [196, 36, 56];
const CRIMSON_DARK: RGB = [86, 14, 28];
const GOLD: RGB = [240, 188, 80];
const GOLD_DARK: RGB = [96, 58, 26];
const BOARDS: RGB = [150, 112, 70];
const SPOT: RGB = [255, 240, 200];

/** Seconds the curtains take to part. */
export const STAGE_OPEN_SECONDS = 0.9;

const POSES = [
  [' o ', '/|\\', '/ \\'],
  ['\\o/', ' | ', '/ \\'],
  [' o/', '/| ', ' |\\'],
  ['\\o ', ' |\\', '/| '],
  [' o ', '<|>', '/ \\'],
];

function mix(a: RGB, b: RGB, k: number): RGB {
  const f = Math.min(1, Math.max(0, k));
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
function col(c: RGB, k = 1): Color {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return rgb(f(c[0]), f(c[1]), f(c[2]));
}
const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

export interface StageOptions {
  /** Seconds since the stage opened. Default a long time ago (curtains open). */
  time?: number;
  /** Draw the dancer on the boards. Default true. */
  dancer?: boolean;
}

/** Cells the stage adds around the rectangle it frames: left/right, above, below. */
export const STAGE_MARGIN = { side: 6, top: 3, bottom: 2 } as const;

/**
 * Draw the stage around the rectangle (x, y, w, h). Call it after drawing what
 * the rectangle holds: the curtains are drawn over it while they part, and
 * gathered at the sides once open. The arch takes STAGE_MARGIN cells around it.
 */
export function drawStage(buf: CellBuffer, x: number, y: number, w: number, h: number, o: StageOptions = {}): void {
  const t = o.time ?? 99;
  const open = smooth(t / STAGE_OPEN_SECONDS);
  const flash = Math.exp(-Math.max(0, t - STAGE_OPEN_SECONDS) * 2.5);
  const put = (px: number, py: number, ch: string, c: RGB, k = 1) => buf.set(px, py, ch, col(c, k));
  const xl = x - STAGE_MARGIN.side;
  const xr = x + w - 1 + STAGE_MARGIN.side;
  const lintel = y - STAGE_MARGIN.top + 1;
  const floor = y + h;
  const mid = (xl + xr) / 2;

  // Curtains: folds of ( | ) shaded crimson, parting from the middle and gathering against the pillars.
  const inner = xr - 2 - (xl + 2) + 1;
  const half = inner / 2;
  const cover = 1 + (half - 1) * (1 - open);
  for (let py = lintel + 2; py < floor; py++) {
    for (let px = xl + 2; px <= xr - 2; px++) {
      const left = px - (xl + 2) < half;
      // Cells from this curtain's pillar, 1 for the column against it.
      const fromPillar = left ? px - (xl + 2) + 1 : xr - 2 - px + 1;
      if (fromPillar > cover + 0.5) continue;
      const side = left ? -1 : 1;
      const squeeze = half / Math.max(1, cover);
      const f = Math.sin((fromPillar * squeeze * 0.9 + (py - lintel) * 0.04 * side) * 1.6);
      const lit = 0.5 + 0.5 * f;
      const ch = f > 0.55 ? '|' : f < -0.55 ? ':' : f > 0 === left ? '(' : ')';
      put(px, py, ch, mix(CRIMSON_DARK, CRIMSON, lit * 0.8 + 0.2), 0.7 + 0.4 * lit);
    }
  }

  // The arch: lintel with a spotlight star, a scalloped valance, gold pillars.
  for (let px = xl; px <= xr; px++) {
    put(px, lintel, '=', mix(GOLD, SPOT, 0.5 * flash * open));
    const k = (px - xl) % 4;
    put(px, lintel + 1, k === 0 ? '\\' : k === 3 ? '/' : '_', CRIMSON);
  }
  const star = Math.floor(mid);
  put(star - 1, lintel - 1, '-', GOLD);
  put(star, lintel - 1, '*', mix(GOLD, SPOT, open * (0.4 + 0.6 * flash)));
  put(star + 1, lintel - 1, '-', GOLD);
  for (let py = lintel + 1; py <= floor; py++) {
    put(xl, py, '|', GOLD, 0.85);
    put(xl + 1, py, '|', GOLD_DARK);
    put(xr - 1, py, '|', GOLD_DARK);
    put(xr, py, '|', GOLD, 0.85);
  }
  // The boards, with footlights that come up as the curtains open.
  for (let px = xl - 1; px <= xr + 1; px++) {
    put(px, floor, px === xl - 1 ? '[' : px === xr + 1 ? ']' : '_', BOARDS);
    if (px > xl && px < xr && (px - xl) % 3 === 0) put(px, floor + 1, '.', mix(GOLD_DARK, SPOT, open * (0.5 + 0.5 * flash)));
  }

  // Two dancers in the wings beside the rectangle, a new pose every second once the curtains are open.
  if ((o.dancer ?? true) && open >= 1 && h >= 3) {
    const beat = Math.floor((t - STAGE_OPEN_SECONDS) / 1.0);
    for (const [dx, shift] of [
      [xl + 3, 2],
      [xr - 5, 0],
    ] as const) {
      const pose = POSES[(beat + shift) % POSES.length]!;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const ch = pose[r]![c]!;
          if (ch !== ' ') put(dx + c, floor - 3 + r, ch, mix(GOLD, SPOT, 0.5 + 0.5 * flash));
        }
      }
    }
  }
}
