import { type Color, CellBuffer, LOGO_PERIOD, LOGO_STRIKE_AT, type SketchSetup, banner, bannerWidth, drawMark, markLayout, rgb } from '../../src';

export const BANNER_TEXT = 'ASCIIFORGE';
const OPTIONS = { ink: 'self', scaleX: 2, scaleY: 1 } as const;
/** The logo mark (cube and hammer) to the left of the name: half the cube's width in cells. */
const MARK_SIZE = 7;
const MARK = markLayout(1, 0, MARK_SIZE);
/** Columns between the mark and the lettering. */
const GAP = 3;
const TEXT_LEFT = MARK.left + MARK.width + GAP;
export const BANNER_COLS = TEXT_LEFT + bannerWidth(BANNER_TEXT, OPTIONS) + 3;
export const BANNER_ROWS = MARK.height;

const LETTER_ROWS = 5;
/** The anvil runs under the cube and the word; the cube sits on it. */
const ANVIL_ROW = Math.floor(MARK.cy + (1.15 * MARK_SIZE) / 2 - 0.3) + 1;
/** Top row of the lettering, just above the anvil. Embers rise through the rows above it. */
const TOP = ANVIL_ROW - LETTER_ROWS - 1;
const EMBER_GLYPHS = [...".'`:+*"];

/** Heat in [0, 1] to a forge color: dull red, red, orange, yellow, white. */
const STOPS: [number, number, number, number][] = [
  [0, 90, 18, 10],
  [0.3, 200, 45, 20],
  [0.55, 245, 120, 30],
  [0.78, 255, 205, 80],
  [1, 255, 250, 225],
];

export function heatColor(heat: number): Color {
  const h = Math.min(1, Math.max(0, heat));
  for (let i = 1; i < STOPS.length; i++) {
    const [t1, r1, g1, b1] = STOPS[i]!;
    if (h <= t1) {
      const [t0, r0, g0, b0] = STOPS[i - 1]!;
      const f = (h - t0) / (t1 - t0);
      return rgb(Math.round(r0 + (r1 - r0) * f), Math.round(g0 + (g1 - g0) * f), Math.round(b0 + (b1 - b0) * f));
    }
  }
  return rgb(255, 250, 225);
}

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
}

/**
 * The landing page header: the logo's cube and hammer on the left, and
 * ASCIIFORGE in banner letters made of themselves, glowing like metal in a
 * forge. Each time the hammer lands on the cube, a white-hot flash sweeps
 * across the word and throws sparks.
 */
export const forgeBanner: SketchSetup = (g) => {
  const width = bannerWidth(BANNER_TEXT, OPTIONS);
  const left = TEXT_LEFT;
  const anvilLeft = MARK.left + 1;

  // Which cells the lettering covers, worked out once in a scratch buffer.
  const scratch = new CellBuffer(g.cols, g.rows);
  banner(scratch, left, TOP, BANNER_TEXT, rgb(255, 255, 255), OPTIONS);
  const lit: { x: number; y: number; ch: number }[] = [];
  const tops: { x: number; y: number }[] = [];
  const isLit = new Uint8Array(g.cols * g.rows);
  for (let y = TOP; y < TOP + LETTER_ROWS; y++) {
    for (let x = 0; x < g.cols; x++) {
      const ch = scratch.glyph[y * g.cols + x]!;
      if (ch === 32) continue;
      lit.push({ x, y, ch });
      isLit[y * g.cols + x] = 1;
      if (y === TOP || scratch.glyph[(y - 1) * g.cols + x] === 32) tops.push({ x, y });
    }
  }

  const embers: Ember[] = [];
  let strikeX = -1000;
  /** Which hammer strike the flash last swept for. */
  let lastStrike = Math.floor((g.time - LOGO_STRIKE_AT) / LOGO_PERIOD);

  const spark = (x: number, y: number, speed: number) => {
    embers.push({
      x,
      y,
      vx: g.random.range(-1, 1) * speed * 0.6,
      vy: -g.random.range(0.4, 1) * speed,
      life: 0,
      max: g.random.range(0.6, 1.6),
    });
  };

  g.update = (dt) => {
    // The flash starts from the cube the moment the hammer lands.
    const strike = Math.floor((g.time - LOGO_STRIKE_AT) / LOGO_PERIOD);
    if (strike !== lastStrike) {
      lastStrike = strike;
      strikeX = MARK.cx;
    }
    // The flash travels across the word in about a second.
    strikeX += dt * (width + 12) * 1.1;

    if (g.random.next() < dt * 14) {
      const t = tops[g.random.int(0, tops.length - 1)]!;
      spark(t.x, t.y - 1, g.random.range(2, 5));
    }
    if (strikeX > left && strikeX < left + width && g.random.next() < dt * 40) {
      spark(strikeX + g.random.range(-2, 2), TOP - 1, g.random.range(5, 10));
    }

    for (let i = embers.length - 1; i >= 0; i--) {
      const e = embers[i]!;
      e.life += dt;
      e.x += e.vx * dt + Math.sin(g.time * 3 + e.y) * dt * 0.8;
      e.y += e.vy * dt;
      e.vy += 1.2 * dt;
      if (e.life >= e.max || e.y < 0 || e.x < 0 || e.x >= g.cols) embers.splice(i, 1);
    }
  };

  g.draw = () => {
    g.clear();
    const t = g.time;

    drawMark(g.buffer, MARK.cx, MARK.cy, { size: MARK_SIZE, time: t, floor: false, embers: false });

    for (const c of lit) {
      const wave = 0.18 * Math.sin(c.x * 0.23 + t * 1.6) * Math.cos(c.y * 1.1 - t * 0.9);
      const depth = 0.12 * ((c.y - TOP) / (LETTER_ROWS - 1));
      const dx = c.x - strikeX;
      const flash = 0.7 * Math.exp(-(dx * dx) / 18);
      g.char(c.x, c.y, c.ch, heatColor(0.42 + wave + depth + flash));
    }

    // The anvil: a steel bar that glows where the hammer lands.
    for (let x = anvilLeft; x < left + width + 2; x++) {
      const dx = x - strikeX;
      const glow = Math.exp(-(dx * dx) / 40);
      const steel = 70 + Math.round(40 * glow);
      g.char(x, ANVIL_ROW, '=', glow > 0.15 ? heatColor(0.2 + glow * 0.5) : rgb(steel, steel + 4, steel + 12));
    }

    for (const e of embers) {
      // Sparks pass behind the lettering.
      const i = g.buffer.index(e.x, e.y);
      if (i < 0 || isLit[i]) continue;
      const k = 1 - e.life / e.max;
      const glyph = EMBER_GLYPHS[Math.min(EMBER_GLYPHS.length - 1, Math.floor(k * EMBER_GLYPHS.length))]!;
      g.char(e.x, e.y, glyph, heatColor(0.15 + k * 0.8));
    }
  };
};
