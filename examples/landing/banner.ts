import { CellBuffer, type Color, LOGO_BEAT_AT, LOGO_PERIOD, type SketchSetup, banner, bannerWidth, drawMark, leafLight, markLayout, rgb } from '../../src';

export const BANNER_TEXT = 'NATYALIPI';
const OPTIONS = { ink: 'self', scaleX: 2, scaleY: 1 } as const;
/** The logo mark (stylus on a palm leaf) to the left of the name. */
const MARK_SIZE = 7;
const MARK = markLayout(1, 0, MARK_SIZE);
/** Columns between the mark and the lettering. */
const GAP = 2;
const TEXT_LEFT = MARK.left + MARK.width + GAP;
export const BANNER_COLS = TEXT_LEFT + bannerWidth(BANNER_TEXT, OPTIONS) + 3;
export const BANNER_ROWS = MARK.height;

const LETTER_ROWS = 5;
/** The ruled line the lettering sits on, level with the bottom of the leaf. */
const RULE_ROW = MARK.cy + Math.ceil((0.75 * MARK_SIZE) / 2) + 1;
/** Top row of the lettering, just above the rule. Motes rise through the rows above it. */
const TOP = RULE_ROW - LETTER_ROWS - 1;
const MOTE_GLYPHS = [...".'`:+*"];

/** Light in [0, 1] to a color: brown, ochre, gold, near white. */
export function lightColor(k: number): Color {
  const [r, g, b] = leafLight(k);
  return rgb(Math.round(r), Math.round(g), Math.round(b));
}

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
}

/**
 * The landing page header: the logo's stylus writing on its palm leaf on the
 * left, and NATYALIPI in banner letters made of themselves, glowing like
 * gilded script. Each time the stylus lifts off a finished line, a light
 * sweeps from the leaf across the word.
 */
export const lipiBanner: SketchSetup = (g) => {
  const width = bannerWidth(BANNER_TEXT, OPTIONS);
  const left = TEXT_LEFT;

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

  const motes: Mote[] = [];
  let sweepX = -1000;
  /** Which beat the light last swept for. */
  let lastBeat = Math.floor((g.time - LOGO_BEAT_AT) / LOGO_PERIOD);

  const mote = (x: number, y: number, speed: number) => {
    motes.push({ x, y, vx: g.random.range(-1, 1) * speed * 0.4, vy: -g.random.range(0.4, 1) * speed, life: 0, max: g.random.range(0.6, 1.6) });
  };

  g.update = (dt) => {
    // The light starts from the leaf the moment the stylus lifts.
    const beat = Math.floor((g.time - LOGO_BEAT_AT) / LOGO_PERIOD);
    if (beat !== lastBeat) {
      lastBeat = beat;
      sweepX = MARK.cx;
    }
    sweepX += dt * (width + 16) * 1.0;

    if (g.random.next() < dt * 8) {
      const t = tops[g.random.int(0, tops.length - 1)]!;
      mote(t.x, t.y - 1, g.random.range(1.5, 4));
    }
    if (sweepX > left && sweepX < left + width && g.random.next() < dt * 24) mote(sweepX + g.random.range(-2, 2), TOP - 1, g.random.range(3, 7));

    for (let i = motes.length - 1; i >= 0; i--) {
      const e = motes[i]!;
      e.life += dt;
      e.x += e.vx * dt + Math.sin(g.time * 3 + e.y) * dt * 0.8;
      e.y += e.vy * dt;
      e.vy += 0.8 * dt;
      if (e.life >= e.max || e.y < 0 || e.x < 0 || e.x >= g.cols) motes.splice(i, 1);
    }
  };

  g.draw = () => {
    g.clear();
    const t = g.time;

    drawMark(g.buffer, MARK.cx, MARK.cy, { size: MARK_SIZE, time: t, shadow: false });

    for (const c of lit) {
      const wave = 0.12 * Math.sin(c.x * 0.23 + t * 1.6) * Math.cos(c.y * 1.1 - t * 0.9);
      const depth = 0.08 * ((c.y - TOP) / (LETTER_ROWS - 1));
      const dx = c.x - sweepX;
      const flash = 0.6 * Math.exp(-(dx * dx) / 18);
      g.char(c.x, c.y, c.ch, lightColor(0.45 + wave + depth + flash));
    }

    // The rule under the word, like the ruling on a manuscript page, lit where the light passes.
    for (let x = left - 1; x < left + width + 2; x++) {
      const dx = x - sweepX;
      const glow = Math.exp(-(dx * dx) / 40);
      g.char(x, RULE_ROW, x % 2 ? '-' : '=', lightColor(0.12 + glow * 0.6));
    }

    for (const e of motes) {
      // Motes pass behind the lettering.
      const i = g.buffer.index(e.x, e.y);
      if (i < 0 || isLit[i]) continue;
      const k = 1 - e.life / e.max;
      const glyph = MOTE_GLYPHS[Math.min(MOTE_GLYPHS.length - 1, Math.floor(k * MOTE_GLYPHS.length))]!;
      g.char(e.x, e.y, glyph, lightColor(0.15 + k * 0.8));
    }
  };
};
