import type { CellBuffer } from '../render/cell-buffer';
import { type Theme, defaultTheme, drawFrame, wrapText } from './draw';
import { STAGE_MARGIN, drawStage } from './stage';

/**
 * Credits: who made a game, role by role. Plain data, so the same list is
 * shown in the pause menu, under the game on its page, on landing tiles and
 * in a community game's manifest.
 *
 *   const credits: Credits = [
 *     { role: 'Design', names: ['Arnav', 'Claude'] },
 *     { role: 'Review', names: ['Arnav'] },
 *   ];
 */
export interface CreditLine {
  /** A display label, shown as written: 'Design', 'Code', 'Testing', 'Review', 'Art', 'Music'... */
  role: string;
  names: string[];
}

export type Credits = CreditLine[];

/** Names as people write them: "Arnav", "Arnav and Claude", "Ann, Bo and Cy". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * Credits as text lines, `Role  Name, Name`, with the role column padded to
 * the longest role. Names that do not fit in `width` wrap under the names
 * column. Lines with no names are left out.
 */
export function formatCredits(credits: Credits, width = Infinity): string[] {
  const lines = credits.filter((c) => c.names.length > 0);
  const roleW = Math.max(0, ...lines.map((c) => c.role.length));
  const out: string[] = [];
  for (const c of lines) {
    const names = joinNames(c.names);
    const room = Math.max(8, width - roleW - 2);
    const wrapped = Number.isFinite(width) ? wrapText(names, room) : [names];
    wrapped.forEach((n, i) => out.push(`${(i === 0 ? c.role : '').padEnd(roleW)}  ${n}`));
  }
  return out;
}

/** One short line for tight spaces: "Made by Arnav and Claude · Based on ...". */
export function creditsSummary(credits: Credits, sep = ' · '): string {
  return credits
    .filter((c) => c.names.length > 0)
    .map((c) => `${c.role} ${joinNames(c.names)}`)
    .join(sep);
}

/** Everyone named anywhere in the credits, once each, in order of first mention. */
export function creditedNames(credits: Credits): string[] {
  return [...new Set(credits.flatMap((c) => c.names))];
}

export interface CreditsPanelOptions {
  /** Shown in the frame's top edge. Default 'Credits'. */
  title?: string;
  theme?: Theme;
  /** A line under the list, e.g. 'Made with Natyalipi'. */
  footer?: string;
  /** Play the list on the rangamanch: an arch whose curtains part to show it, when the screen has room. Default true. */
  stage?: boolean;
}

/** A framed credits list, centred on a point. The pause menu opens one from its Credits item. */
export class CreditsPanel {
  readonly lines: string[];
  /** Width of the role column at the start of each line. */
  readonly roleW: number;
  readonly w: number;
  readonly h: number;
  readonly theme: Theme;
  readonly title: string;
  readonly footer: string | undefined;
  readonly stage: boolean;

  constructor(credits: Credits, o: CreditsPanelOptions = {}) {
    this.theme = o.theme ?? defaultTheme;
    this.title = o.title ?? 'Credits';
    this.footer = o.footer;
    this.stage = o.stage ?? true;
    this.lines = formatCredits(credits, 56);
    this.roleW = Math.max(0, ...credits.filter((c) => c.names.length > 0).map((c) => c.role.length));
    const inner = Math.max(this.title.length + 4, ...this.lines.map((l) => l.length), (o.footer ?? '').length, 18);
    this.w = inner + 4;
    // Border, blank, lines, blank, (footer, blank), "any key" hint, border.
    this.h = this.lines.length + (o.footer ? 6 : 4) + 1;
  }

  /**
   * Draw the panel centred on (cx, cy). `time` is seconds since it opened:
   * on the stage the curtains part over that first second.
   */
  draw(buf: CellBuffer, cx: number, cy: number, time = 99): void {
    const t = this.theme;
    const x = Math.floor(cx - this.w / 2);
    const y = Math.floor(cy - this.h / 2);
    const m = STAGE_MARGIN;
    const onStage = this.stage && x - m.side - 1 >= 0 && x + this.w + m.side < buf.cols && y - m.top >= 0 && y + this.h + m.bottom <= buf.rows;
    drawFrame(buf, x, y, this.w, this.h, { style: t.box, fg: t.border, fill: t.bg, title: this.title, titleFg: t.accent });
    this.lines.forEach((l, i) => {
      buf.text(x + 2, y + 2 + i, l.slice(0, this.roleW), t.dim, t.bg);
      buf.text(x + 2 + this.roleW, y + 2 + i, l.slice(this.roleW), t.fg, t.bg);
    });
    let row = y + 3 + this.lines.length;
    if (this.footer) {
      buf.text(Math.floor(cx - this.footer.length / 2), row, this.footer, t.dim, t.bg);
      row += 2;
    }
    const hint = 'Esc / Enter: back';
    buf.text(Math.floor(cx - hint.length / 2), row, hint, t.disabled, t.bg);
    if (onStage) drawStage(buf, x, y, this.w, this.h, { time });
  }
}
