import { CellBuffer, type SketchSetup, banner, bannerWidth, rgb } from '../../src';
import { type Design, STACKED_ROWS, WORDMARK_ROWS, col, drawWordmark, since, stackedWidth, wordmarkWidth } from './marks';

const TEXT = 'NATYALIPI';
const OPTIONS = { ink: 'self', scaleX: 2, scaleY: 1 } as const;
const LETTER_ROWS = 5;
export const MARK_SIZE = 7;

export function bannerSize(d: Design): { cols: number; rows: number } {
  const m = d.layout(MARK_SIZE);
  return { cols: 1 + m.width + 3 + bannerWidth(TEXT, OPTIONS) + 3, rows: m.height };
}

/** The landing header for a design: mark on the left, NATYALIPI lit by the mark's beat. */
export function bannerScene(d: Design): SketchSetup {
  return (g) => {
    const m = d.layout(MARK_SIZE);
    const markX = 1 + m.cx;
    const markY = m.cy;
    const left = 1 + m.width + 3;
    const width = bannerWidth(TEXT, OPTIONS);
    const baseRow = m.height - 2;
    const top = baseRow - LETTER_ROWS - 1;
    const scratch = new CellBuffer(g.cols, g.rows);
    banner(scratch, left, top, TEXT, rgb(255, 255, 255), OPTIONS);
    const lit: { x: number; y: number; ch: number }[] = [];
    const tops: { x: number; y: number }[] = [];
    for (let y = top; y < top + LETTER_ROWS; y++) {
      for (let x = 0; x < g.cols; x++) {
        const ch = scratch.glyph[y * g.cols + x]!;
        if (ch === 32) continue;
        lit.push({ x, y, ch });
        if (y === top || scratch.glyph[(y - 1) * g.cols + x] === 32) tops.push({ x, y });
      }
    }
    const motes: { x: number; y: number; vy: number; life: number; max: number }[] = [];
    g.update = (dt) => {
      if (g.random.next() < dt * 8) {
        const t = tops[g.random.int(0, tops.length - 1)]!;
        motes.push({ x: t.x, y: t.y - 1, vy: -g.random.range(1.5, 4), life: 0, max: g.random.range(0.6, 1.5) });
      }
      for (let i = motes.length - 1; i >= 0; i--) {
        const e = motes[i]!;
        e.life += dt;
        e.y += e.vy * dt;
        e.x += Math.sin(g.time * 3 + e.y) * dt;
        if (e.life > e.max || e.y < 0) motes.splice(i, 1);
      }
    };
    g.draw = () => {
      g.clear();
      const t = g.time;
      d.draw(g.buffer, markX, markY, { size: MARK_SIZE, time: t, bare: true });
      const s = since(d, t);
      const sweepX = s < 1.6 ? markX + s * (width + 16) * 1.0 : -1000;
      for (const c of lit) {
        const wave = 0.12 * Math.sin(c.x * 0.23 + t * 1.6) * Math.cos(c.y * 1.1 - t * 0.9);
        const dx = c.x - sweepX;
        const flash = 0.6 * Math.exp(-(dx * dx) / 18);
        g.char(c.x, c.y, c.ch, col(d.light(0.45 + wave + 0.08 * ((c.y - top) / 4) + flash)));
      }
      for (let x = left - 2; x < left + width + 2; x++) {
        const dx = x - sweepX;
        const glow = Math.exp(-(dx * dx) / 40);
        g.char(x, baseRow, x % 2 ? '-' : '=', col(d.light(0.12 + glow * 0.6)));
      }
      for (const e of motes) {
        const k = 1 - e.life / e.max;
        g.char(e.x, e.y, k > 0.6 ? '*' : k > 0.3 ? '+' : '.', col(d.light(0.2 + 0.7 * k)));
      }
    };
  };
}

/** The "Made with Natyalipi" intro: the mark's beat, then the wordmark types in. */
export function splashScene(d: Design, seconds = 3.0): SketchSetup {
  return (g) => {
    const start = d.beatAt - 0.8;
    g.draw = () => {
      g.clear();
      // Loop the intro so the preview keeps playing, with a short black gap.
      const loop = seconds + 0.8;
      const t = g.time % loop;
      if (t > seconds) return;
      const fade = Math.min(1, t / 0.3, Math.max(0, (seconds - t) / 0.4));
      const stacked = g.cols < wordmarkWidth(2) + 4;
      const ww = stacked ? stackedWidth(2) : wordmarkWidth(2);
      const wr = stacked ? STACKED_ROWS : WORDMARK_ROWS;
      const size = Math.max(3, Math.min(10, Math.floor((g.rows - wr - 4) / 2.0)));
      const m = d.layout(size);
      const total = m.height + 2 + wr;
      const markTop = Math.max(0, Math.floor((g.rows - total) / 2));
      const time = start + t;
      d.draw(g.buffer, Math.floor((g.cols - m.width) / 2) + m.cx, markTop + m.cy, { size, time, fade });
      const wordTop = markTop + m.height + 2;
      const label = 'made with';
      g.buffer.text(Math.floor((g.cols - label.length) / 2), wordTop - 1, label, rgb(Math.round(120 * fade), Math.round(132 * fade), Math.round(146 * fade)));
      const letters = Math.floor((t - 0.8) / 0.05);
      if (letters > 0) drawWordmark(g.buffer, d, Math.floor((g.cols - ww) / 2), wordTop, { time, letters, fade, stacked });
    };
  };
}

/** The favicon: the whole mark at its brightest moment, small and centred on a square tile. */
export function iconBuffer(d: Design, size = 5): CellBuffer {
  const m = d.layout(size);
  const big = new CellBuffer(m.width, m.height);
  d.draw(big, m.cx, m.cy, { size, time: d.iconTime, bare: true, fade: 1.25 });
  // Trim empty rows and columns, then pad to a square (cells are twice as tall as wide).
  let x0 = m.width, x1 = -1, y0 = m.height, y1 = -1;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    if (big.glyph[y * m.width + x] === 32) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const rows = Math.max(h, Math.ceil(w / 2)) + 1;
  const cols = rows * 2;
  const buf = new CellBuffer(cols, rows);
  const ox = Math.floor((cols - w) / 2) - x0;
  const oy = Math.floor((rows - h) / 2) - y0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * m.width + x;
    if (big.glyph[i] !== 32) buf.set(x + ox, y + oy, big.glyph[i]!, big.fg[i]!);
  }
  return buf;
}
