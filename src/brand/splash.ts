import { rgb } from '../core/color';
import type { CellBuffer } from '../render/cell-buffer';
import { LOGO_BEAT_AT, WORDMARK_ROWS, WORDMARK_STACKED_ROWS, drawMark, drawWordmark, markLayout, stackedWordmarkWidth, wordmarkWidth } from './logo';

/** Seconds the "Made with Natyalipi" intro runs for if nobody skips it. */
export const SPLASH_SECONDS = 3.0;
/** Logo time when the intro starts: the stylus writes a whole line and lifts at LOGO_BEAT_AT. */
const LOGO_START = 0;
const FADE_IN = 0.3;
const FADE_OUT = 0.4;

/** What the splash needs from a sketch to know when to skip: any key or click. */
export interface SplashInput {
  input: { anyPressed(): boolean };
  pointer: { pressed: boolean };
}

/**
 * The animated "Made with Natyalipi" intro every game opens with: the logo's
 * stylus writes a line and lifts, the wordmark types itself in, then the game
 * starts. Any key or click skips it. sketch() runs it before the game's own
 * update and draw (SketchOptions.splash, on by default in the browser and
 * off headless), so games need no code for it.
 *
 * It counts its own simulation time from the steps it is given, so a frame
 * depends only on how many steps have run.
 */
export class Splash {
  /** Seconds shown so far. */
  elapsed = 0;
  done = false;

  constructor(
    readonly cols: number,
    readonly rows: number,
    readonly seconds = SPLASH_SECONDS,
  ) {}

  /** Advance one step; returns true while the intro is still showing. */
  update(dt: number, host?: SplashInput): boolean {
    if (this.done) return false;
    if (host && (host.input.anyPressed() || host.pointer.pressed)) this.skip();
    else {
      this.elapsed += dt;
      if (this.elapsed >= this.seconds) this.done = true;
    }
    return !this.done;
  }

  skip(): void {
    this.done = true;
  }

  /**
   * The intro's layout for this screen size: the wordmark on one line where it
   * fits with square dots, else "ASCII" over "Forge"; the mark gets the rest.
   */
  layout(): { size: number; stacked: boolean; wordWidth: number; wordRows: number; markTop: number; wordTop: number; textOnly: boolean } {
    const stacked = this.cols < wordmarkWidth(2) + 4;
    const wordWidth = stacked ? stackedWordmarkWidth(2) : wordmarkWidth(2);
    const wordRows = stacked ? WORDMARK_STACKED_ROWS : WORDMARK_ROWS;
    const room = this.rows - (wordRows + 4);
    // The mark is about 4.5 size wide and 2.3 size tall; keep it modest.
    const size = Math.max(3, Math.min(10, Math.floor((this.cols - 4) / 4.6), Math.floor(room / 2.4)));
    const textOnly = this.cols < wordWidth + 2 || room < 8;
    const m = markLayout(0, 0, size);
    const total = m.height + 2 + wordRows;
    const markTop = Math.max(0, Math.floor((this.rows - total) / 2));
    return { size, stacked, wordWidth, wordRows, markTop, wordTop: markTop + m.height + 2, textOnly };
  }

  draw(buf: CellBuffer): void {
    buf.clear(32, rgb(0, 0, 0), rgb(0, 0, 0));
    const t = this.elapsed;
    const fade = Math.min(1, t / FADE_IN, Math.max(0, (this.seconds - t) / FADE_OUT));
    const L = this.layout();
    const time = LOGO_START + t;
    const label = 'made with';
    const dim = rgb(Math.round(120 * fade), Math.round(132 * fade), Math.round(146 * fade));
    if (L.textOnly) {
      const text = `Made with Natyalipi`;
      buf.text(Math.floor((this.cols - text.length) / 2), Math.floor(this.rows / 2), text, rgb(Math.round(255 * fade), Math.round(192 * fade), Math.round(92 * fade)));
      return;
    }
    const m = markLayout(0, 0, L.size);
    // Centre the leaf, not the box: the box also holds the stylus off to the right.
    drawMark(buf, Math.floor(this.cols / 2), L.markTop + m.cy, { size: L.size, time, fade });
    buf.text(Math.floor((this.cols - label.length) / 2), L.wordTop - 1, label, dim);
    // The wordmark types in as the stylus lifts, a letter every 50 ms.
    const letters = Math.floor((t - (LOGO_BEAT_AT - 0.1)) / 0.05);
    if (letters > 0) drawWordmark(buf, Math.floor((this.cols - L.wordWidth) / 2), L.wordTop, { scaleX: 2, stacked: L.stacked, time, letters, fade });
    if (t > 0.4) {
      const hint = 'any key to skip';
      buf.text(Math.floor((this.cols - hint.length) / 2), this.rows - 1, hint, rgb(Math.round(70 * fade), Math.round(78 * fade), Math.round(88 * fade)));
    }
  }
}
