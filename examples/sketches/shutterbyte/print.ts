import { CellBuffer, drawMark, drawSnapshot, drawWordmark, markLayout, type Snapshot, hex, rgb, WORDMARK_ROWS, wordmarkWidth } from '../../../src';
import { METRIC_LABEL, type Metric, METRICS } from './scene';

/**
 * A photo laid out for sharing: the picture on a dark mat, and under it a
 * caption band with the title, score and metrics on the left and the
 * ASCIIForge mark and wordmark on the right, so a post shows where it came
 * from. All characters; the page turns it into a PNG.
 */

export interface PrintInfo {
  title: string;
  scene: string;
  score: number;
  parts: Partial<Record<Metric, number>>;
  author?: string;
  /** Gallery rating, when it has one. */
  rating?: number;
  votes?: number;
}

const MAT = hex('#0b0d10');
const INK = rgb(226, 222, 210);
const DIM = rgb(130, 130, 140);
const GOLD = rgb(255, 204, 110);
export const SITE = 'arnurb.github.io/ASCIIForge';

export const BAND = 18;

export function composePrint(snap: Snapshot, info: PrintInfo): CellBuffer {
  const W = snap.cols + 4;
  const H = snap.rows + 2 + BAND;
  const buf = new CellBuffer(W, H);
  buf.clear(32, INK, MAT);
  drawSnapshot(buf, snap, 2, 1);
  const y = snap.rows + 2;
  // Caption: title and score on the left, metrics on the right.
  buf.text(2, y + 1, `${info.title}  /  ${info.scene}`.slice(0, 70), INK, MAT);
  const st = info.score >= 86 ? '***' : info.score >= 72 ? '**-' : info.score >= 55 ? '*--' : '---';
  let line = `SHUTTERBYTE  score ${info.score} [${st}]`;
  if (info.rating !== undefined) line += `  gallery rating ${Math.round(info.rating)} (${info.votes ?? 0} votes)`;
  buf.text(2, y + 2, line, GOLD, MAT);
  if (info.author) buf.text(2, y + 3, `by ${info.author}`, DIM, MAT);
  const ms = METRICS.filter((m) => info.parts[m] !== undefined).map((m) => `${METRIC_LABEL[m]} ${info.parts[m]}`);
  const right = (yy: number, text: string) => buf.text(W - 2 - text.length, yy, text, DIM, MAT);
  right(y + 1, ms.slice(0, 5).join('  '));
  right(y + 2, ms.slice(5).join('  '));
  right(y + 3, SITE);
  // The brand: the forge mark beside the wordmark, centred.
  const m = markLayout(0, 0, 3);
  const ww = wordmarkWidth(2);
  const total = m.width + 2 + ww;
  const bx = Math.floor((W - total) / 2);
  const by = y + 6;
  drawMark(buf, bx + m.cx, by + m.cy, { size: 3, time: 1.5, embers: false });
  drawWordmark(buf, bx + m.width + 2, by + Math.floor((m.height - WORDMARK_ROWS) / 2) + 1, { scaleX: 2, time: 1.5 });
  return buf;
}
