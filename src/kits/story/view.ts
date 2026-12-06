import { type Color, rgb, shade } from '../../core/color';
import type { CellBuffer } from '../../render/cell-buffer';
import { defaultTheme, dimBuffer, drawFrame, type Theme, wrapText } from '../../ui/draw';
import { Menu, type UIInput } from '../../ui/widgets';
import type { StoryLine, PageState, StoryRunner } from './runner';
import type { PageLayout } from './script';

/** ASCII art for a panel or portrait. `palette` colors each character; `bg` fills the panel. */
export interface StoryArt {
  rows: string[];
  palette?: Record<string, Color>;
  ink?: Color;
  bg?: Color;
}

export interface CastMember {
  /** Shown on the name tag. */
  name: string;
  color: Color;
  /** Portrait art by mood; `neutral` is used when a mood has none. */
  portraits: Record<string, StoryArt>;
}

export interface StoryViewOptions {
  cols: number;
  rows: number;
  cast: Record<string, CastMember>;
  art: Record<string, StoryArt>;
  theme?: Theme;
  /** Height of the dialogue box at the bottom. Default 13. */
  boxRows?: number;
  /** Typing speed in characters per second. Default 55. */
  cps?: number;
  /** Caption box colors. */
  paper?: Color;
  paperInk?: Color;
  /** Action names. Defaults: next ['fire', 'Enter'], back 'back', log 'log'. */
  keys?: { next?: string[]; back?: string; log?: string };
}

export type StoryEvent = 'type' | 'next' | 'choose' | 'back' | 'skip';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Panel rectangles for a page layout inside an area, with a gutter between them. */
export function layoutPanels(layout: PageLayout, n: number, area: Rect, gutter = 1): Rect[] {
  if (n === 0) return [];
  const row = (k: number, y: number, h: number): Rect[] => {
    const w = Math.floor((area.w - gutter * (k - 1)) / k);
    return Array.from({ length: k }, (_, i) => ({ x: area.x + i * (w + gutter), y, w: i === k - 1 ? area.w - i * (w + gutter) : w, h }));
  };
  const twoRows = (top: number, bottom: number) => {
    const h = Math.floor((area.h - gutter) / 2);
    return [...row(top, area.y, h), ...(bottom > 0 ? row(bottom, area.y + h + gutter, area.h - h - gutter) : [])];
  };
  if (layout === 'row' || n === 1) return row(n, area.y, area.h);
  if (layout === 'wide') return twoRows(1, n - 1);
  return twoRows(Math.ceil(n / 2), Math.floor(n / 2));
}

/** Draw art centered in a rectangle, cropped to it. Spaces are see-through. */
export function drawArt(buf: CellBuffer, art: StoryArt, r: Rect, fallback: Color, maxRows = r.h): void {
  const h = art.rows.length;
  const w = Math.max(0, ...art.rows.map((s) => [...s].length));
  const ox = r.x + Math.floor((r.w - w) / 2);
  const oy = r.y + Math.floor((r.h - h) / 2);
  for (let j = 0; j < h; j++) {
    const y = oy + j;
    if (y < r.y || y >= r.y + Math.min(r.h, maxRows)) continue;
    const chars = [...art.rows[j]!];
    for (let i = 0; i < chars.length; i++) {
      const x = ox + i;
      const ch = chars[i]!;
      if (ch === ' ' || x < r.x || x >= r.x + r.w) continue;
      buf.set(x, y, ch, art.palette?.[ch] ?? art.ink ?? fallback);
    }
  }
}

/**
 * Draws a StoryRunner as a comic page over a visual-novel dialogue box:
 * panels slide in as the script adds them, captions sit in paper boxes, the
 * speaker's ASCII portrait and name tag frame a typewriter line, and choices
 * open as a menu. Handles next (Enter, Space, click), rewind and a backlog.
 */
export class StoryView {
  readonly theme: Theme;
  readonly area: Rect;
  readonly box: Rect;
  /** Seconds of typing so far on the current line. */
  private typing = 0;
  private time = 0;
  private lineRef: unknown;
  private menu: Menu<number> | undefined;
  private born = new Map<number, number>();
  private logOpen = false;
  private readonly keys: { next: string[]; back: string; log: string };

  constructor(readonly o: StoryViewOptions) {
    this.theme = o.theme ?? defaultTheme;
    const boxRows = o.boxRows ?? 13;
    this.box = { x: 0, y: o.rows - boxRows, w: o.cols, h: boxRows };
    this.area = { x: 1, y: 1, w: o.cols - 2, h: o.rows - boxRows - 2 };
    this.keys = { next: o.keys?.next ?? ['fire', 'Enter'], back: o.keys?.back ?? 'back', log: o.keys?.log ?? 'log' };
  }

  /** Forget panel animations and typing, for a story started over. */
  reset(): void {
    this.born.clear();
    this.lineRef = undefined;
    this.typing = 0;
    this.menu = undefined;
    this.logOpen = false;
  }

  /** The line on screen: the current line, or the prompt above a menu. */
  shownLine(run: StoryRunner): StoryLine | undefined {
    const b = run.beat;
    return b.kind === 'line' ? b : b.kind === 'choice' ? b.prompt : undefined;
  }

  /** Characters of the current line shown so far. */
  shownChars(run: StoryRunner): number {
    const line = this.shownLine(run);
    if (!line) return 0;
    if (run.beat.kind === 'choice') return line.text.length;
    let t = this.typing;
    const cps = this.o.cps ?? 55;
    for (let i = 0; i < line.text.length; i++) {
      const c = line.text[i]!;
      t -= 1 / cps + (c === '.' || c === '!' || c === '?' ? 0.18 : c === ',' || c === ';' || c === ':' ? 0.07 : 0);
      if (t < 0) return i;
    }
    return line.text.length;
  }

  typed(run: StoryRunner): boolean {
    const line = this.shownLine(run);
    return !line || this.shownChars(run) >= line.text.length;
  }

  /** Run in the simulation step. Returns what happened, for sounds. */
  update(io: UIInput, run: StoryRunner, dt: number): StoryEvent | undefined {
    this.time += dt;
    this.sync(run);
    for (const p of run.page.panels) if (!this.born.has(p.id)) this.born.set(p.id, this.time);
    const { input, pointer } = io;
    if (input.pressed(this.keys.log)) this.logOpen = !this.logOpen;
    if (this.logOpen) {
      if (this.keys.next.some((k) => input.pressed(k)) || pointer.pressed || input.pressed('pause')) this.logOpen = false;
      return undefined;
    }
    if (input.pressed(this.keys.back) || pointer.rightPressed) {
      if (!run.back()) return undefined;
      this.sync(run);
      this.typing = 1e9;
      return 'back';
    }
    const before = this.shownChars(run);
    this.typing += dt;
    const advance = this.keys.next.some((k) => input.pressed(k)) || pointer.pressed;
    if (run.beat.kind === 'choice' && this.menu) {
      const pick = this.menu.update(io);
      if (pick !== undefined) {
        run.choose(pick);
        this.sync(run);
        return 'choose';
      }
      return undefined;
    }
    if (run.beat.kind !== 'line') return undefined;
    if (advance) {
      if (!this.typed(run)) {
        this.typing = 1e9;
        return 'skip';
      }
      run.next();
      this.sync(run);
      return 'next';
    }
    const now = this.shownChars(run);
    return now > before && (run.beat.text[now - 1] ?? ' ') !== ' ' && now % 2 === 0 ? 'type' : undefined;
  }

  /** Start typing again when the beat changes, and build the menu for a choice. */
  private sync(run: StoryRunner): void {
    if (run.beat === this.lineRef) return;
    this.lineRef = run.beat;
    this.typing = 0;
    this.menu = undefined;
    const b = run.beat;
    if (b.kind === 'choice') {
      const w = Math.min(this.o.cols - 8, Math.max(24, ...b.options.map((op) => op.label.length + 10)));
      this.menu = new Menu<number>({
        x: 0,
        y: 0,
        w,
        theme: this.theme,
        items: b.options.map((op, i) => ({ label: op.label, action: op.index, hint: `${i + 1}`, hotkey: `Digit${i + 1}` })),
      });
      this.menu.x = Math.floor((this.o.cols - this.menu.width) / 2);
      this.menu.y = this.box.y - this.menu.height;
    }
  }

  draw(buf: CellBuffer, run: StoryRunner): void {
    this.sync(run);
    this.drawPage(buf, run.page);
    this.drawBox(buf, run);
    this.menu?.draw(buf);
    if (this.logOpen) this.drawLog(buf, run);
  }

  /** The panel rectangles of the current page. */
  panelRects(page: PageState): Rect[] {
    let area = this.area;
    if (page.layout === 'row' || page.panels.length === 1) {
      // A strip of panels only as tall as its tallest art and caption, centered.
      const rects = layoutPanels(page.layout, page.panels.length, area);
      const need = Math.max(
        10,
        ...page.panels.map((p, i) => (this.o.art[p.art]?.rows.length ?? 0) + this.captionLines(p.caption, rects[i]!.w - 2).length + 5),
      );
      const h = Math.min(area.h, need);
      area = { ...area, y: area.y + Math.floor((area.h - h) / 2), h };
    }
    return layoutPanels(page.layout, page.panels.length, area);
  }

  /** A caption wrapped for a panel; " / " starts a new line. */
  private captionLines(caption: string, innerW: number): string[] {
    if (!caption) return [];
    return wrapText(caption.split(' / ').join('\n'), Math.max(8, Math.min(innerW - 2, 40))).slice(0, 6);
  }

  private drawPage(buf: CellBuffer, page: PageState): void {
    const t = this.theme;
    const rects = this.panelRects(page);
    page.panels.forEach((p, i) => {
      const r = rects[i]!;
      if (!this.born.has(p.id)) this.born.set(p.id, this.time);
      const k = Math.min(1, (this.time - this.born.get(p.id)!) / 0.3);
      const art = this.o.art[p.art];
      const shown = Math.max(2, Math.round(r.h * (1 - (1 - k) ** 2)));
      const bg = art?.bg ?? t.bg;
      drawFrame(buf, r.x, r.y, r.w, shown, { style: 'single', fg: t.border, fill: bg });
      const inner = { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 };
      const lines = this.captionLines(p.caption, inner.w);
      // Keep the art clear of the caption when the panel has room.
      const room = inner.h - lines.length - 1 >= (art?.rows.length ?? 0) ? lines.length + 1 : 0;
      const artRect = { x: inner.x, y: inner.y + room, w: inner.w, h: inner.h - room };
      if (art) drawArt(buf, art, artRect, t.fg, shown - 2 - room);
      else buf.text(inner.x + 1, inner.y + 1, `[${p.art}]`, t.dim);
      if (lines.length > 0 && k >= 1) {
        const cw = Math.max(...lines.map((l) => l.length)) + 2;
        const paper = this.o.paper ?? rgb(238, 226, 170);
        const ink = this.o.paperInk ?? rgb(40, 32, 20);
        buf.rect(inner.x, inner.y, cw, lines.length, ' ', ink, paper);
        lines.forEach((l, j) => buf.text(inner.x + 1, inner.y + j, l, ink, paper));
      }
    });
    if (this.born.size > 64) for (const id of [...this.born.keys()].slice(0, 32)) this.born.delete(id);
  }

  private drawBox(buf: CellBuffer, run: StoryRunner): void {
    const t = this.theme;
    const b = this.box;
    const line = this.shownLine(run);
    if (!line) return;
    const who = line.speaker ? this.o.cast[line.speaker] : undefined;
    drawFrame(buf, b.x, b.y, b.w, b.h, { style: 'round', fg: who ? shade(who.color, 0.7) : t.border, fill: t.bg });
    let tx = b.x + 2;
    if (who) {
      const pw = 16;
      const face = who.portraits[line.mood ?? 'neutral'] ?? who.portraits.neutral;
      const pr = { x: b.x + 1, y: b.y + 1, w: pw, h: b.h - 2 };
      buf.rect(pr.x, pr.y, pr.w, pr.h, ' ', t.fg, face?.bg ?? shade(who.color, 0.12));
      if (face) drawArt(buf, face, pr, who.color);
      for (let j = pr.y; j < pr.y + pr.h; j++) buf.set(pr.x + pw, j, '│', shade(who.color, 0.7), t.bg);
      tx = pr.x + pw + 2;
      const tag = ` ${who.name} `;
      buf.text(tx, b.y, tag, rgb(10, 10, 14), who.color);
    } else if (line.speaker) {
      buf.text(tx, b.y, ` ${line.speaker} `, rgb(10, 10, 14), t.accent);
    }
    const w = b.x + b.w - 2 - tx;
    const n = this.shownChars(run);
    const ink = line.speaker ? t.fg : shade(this.o.paper ?? rgb(238, 226, 170), 0.9);
    const lines = wrapText(line.text, w);
    let left = n;
    for (let j = 0; j < lines.length && j < b.h - 3; j++) {
      const l = lines[j]!;
      const take = Math.max(0, Math.min(l.length, left));
      buf.text(tx, b.y + 2 + j, l.slice(0, take), ink);
      left -= l.length + 1;
      if (left <= 0) break;
    }
    if (run.beat.kind === 'line' && this.typed(run) && Math.floor(this.time * 2.5) % 2 === 0) buf.set(b.x + b.w - 3, b.y + b.h - 2, '▼', t.accent);
    const hint = run.beat.kind === 'choice' ? '1-4 or click to choose' : 'Enter/click: next  Backspace: back  L: log';
    buf.text(b.x + b.w - 2 - hint.length, b.y + b.h - 1, hint, t.dim, t.bg);
  }

  private drawLog(buf: CellBuffer, run: StoryRunner): void {
    const t = this.theme;
    dimBuffer(buf, 0.25);
    const x = 4;
    const y = 2;
    const w = this.o.cols - 8;
    const h = this.o.rows - 4;
    drawFrame(buf, x, y, w, h, { style: 'double', fg: t.border, fill: t.bg, title: 'Backlog', titleFg: t.accent });
    const rows: [string, Color][] = [];
    for (const l of run.log) {
      const who = l.speaker ? this.o.cast[l.speaker] : undefined;
      const name = who?.name ?? l.speaker;
      wrapText(name ? `${name}: ${l.text}` : l.text, w - 4).forEach((s) => rows.push([s, who ? who.color : t.dim]));
      rows.push(['', t.fg]);
    }
    rows.slice(-(h - 3)).forEach(([s, c], j) => buf.text(x + 2, y + 1 + j, s, c));
    buf.text(x + w - 22, y + h - 1, ' L or Enter to close ', t.dim, t.bg);
  }
}
