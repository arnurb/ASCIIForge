import type { CellBuffer } from '../render/cell-buffer';
import type { Color } from '../core/color';
import type { Input } from '../input/input';
import type { Pointer } from '../input/pointer';
import { type Theme, defaultTheme, drawFrame } from './draw';

/**
 * Retained-mode widgets. Each widget has an update(io), run in the simulation
 * step where input edges are live, and a draw(buf). A Sketch is a valid `io`.
 */
export interface UIInput {
  pointer: Pointer;
  input: Input;
}

/** Is the pointer over the rectangle? */
export function pointerIn(p: Pointer, x: number, y: number, w: number, h: number): boolean {
  return p.inside && p.x >= x && p.x < x + w && p.y >= y && p.y < y + h;
}

type Flag = boolean | (() => boolean);
const flag = (f: Flag | undefined, fallback: boolean) => (f === undefined ? fallback : typeof f === 'function' ? f() : f);

export interface ButtonOptions {
  x: number;
  y: number;
  /** Default: label length + 4 ("[ label ]"). */
  w?: number;
  /** Default 1. Taller buttons draw a frame. */
  h?: number;
  label: string;
  /** A KeyboardEvent.code or action name that also presses the button. */
  hotkey?: string;
  enabled?: Flag;
  /** Drawn in the accent color when true: a toggled tool, the current tab. */
  active?: Flag;
  theme?: Theme;
}

export class Button {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  hotkey: string | undefined;
  enabled: Flag;
  active: Flag;
  theme: Theme;
  hovered = false;
  /** Held down under the pointer. */
  held = false;

  constructor(o: ButtonOptions) {
    this.x = o.x;
    this.y = o.y;
    this.label = o.label;
    this.w = o.w ?? o.label.length + 4;
    this.h = o.h ?? 1;
    this.hotkey = o.hotkey;
    this.enabled = o.enabled ?? true;
    this.active = o.active ?? false;
    this.theme = o.theme ?? defaultTheme;
  }

  get isEnabled(): boolean {
    return flag(this.enabled, true);
  }

  /** Returns true on the step the button is clicked (released over it) or its hotkey is pressed. */
  update(io: UIInput): boolean {
    const p = io.pointer;
    this.hovered = pointerIn(p, this.x, this.y, this.w, this.h);
    if (!this.isEnabled) {
      this.held = false;
      return false;
    }
    if (this.hotkey && io.input.pressed(this.hotkey)) return true;
    if (p.pressed && this.hovered) this.held = true;
    if (p.released) {
      const hit = this.held && this.hovered;
      this.held = false;
      return hit;
    }
    if (!p.down) this.held = false;
    return false;
  }

  draw(buf: CellBuffer): void {
    const t = this.theme;
    const on = this.isEnabled;
    const fg = !on ? t.disabled : flag(this.active, false) || this.hovered ? t.accent : t.fg;
    const bg = this.held ? t.accent : this.hovered && on ? t.hoverBg : undefined;
    const ink = this.held ? t.bg : fg;
    if (this.h >= 3) {
      drawFrame(buf, this.x, this.y, this.w, this.h, { style: t.box, fg: on ? (this.hovered ? t.accent : t.border) : t.disabled, fill: bg ?? t.bg });
      const ly = this.y + Math.floor(this.h / 2);
      buf.text(this.x + Math.max(1, Math.floor((this.w - this.label.length) / 2)), ly, this.label.slice(0, this.w - 2), ink, bg);
      return;
    }
    const inner = this.label.slice(0, Math.max(0, this.w - 4));
    const pad = this.w - 4 - inner.length;
    const left = Math.floor(pad / 2);
    const s = `[ ${' '.repeat(left)}${inner}${' '.repeat(pad - left)} ]`;
    buf.text(this.x, this.y, s, ink, bg);
  }
}

export interface MenuItem<A = string> {
  label: string;
  action: A;
  enabled?: Flag;
  /** Shown right-aligned in the dim color, e.g. a cost or a key. */
  hint?: string | (() => string);
  /** A KeyboardEvent.code or action name that picks this item directly. */
  hotkey?: string;
}

export interface MenuOptions<A> {
  x: number;
  y: number;
  /** Inner width. Default: widest label plus hint, plus 4. */
  w?: number;
  items: MenuItem<A>[];
  title?: string;
  /** Draw a box around the items. Default true. */
  frame?: boolean;
  /** Action names for keyboard navigation. Default up/down, and fire or Enter to pick. */
  keys?: { up?: string; down?: string; pick?: string[] };
  /** Listen to the keyboard. Default true; turn off when several menus share the screen. */
  keyboard?: boolean;
  theme?: Theme;
  /** Character drawn before the selected item. Default '>'. */
  cursor?: string;
}

/**
 * A vertical list of choices, driven by keyboard (up/down, fire or Enter) and
 * mouse (hover to select, click to pick). Disabled items are skipped by the
 * keyboard and drawn dim.
 */
export class Menu<A = string> {
  x: number;
  y: number;
  w: number;
  items: MenuItem<A>[];
  title: string | undefined;
  frame: boolean;
  keyboard: boolean;
  theme: Theme;
  cursor: string;
  index = 0;
  private lastX = Number.NaN;
  private lastY = Number.NaN;
  private readonly keys: { up: string; down: string; pick: string[] };

  constructor(o: MenuOptions<A>) {
    this.x = o.x;
    this.y = o.y;
    this.items = o.items;
    this.title = o.title;
    this.frame = o.frame ?? true;
    this.keyboard = o.keyboard ?? true;
    this.theme = o.theme ?? defaultTheme;
    this.cursor = o.cursor ?? '>';
    this.keys = { up: o.keys?.up ?? 'up', down: o.keys?.down ?? 'down', pick: o.keys?.pick ?? ['fire', 'Enter'] };
    this.w = o.w ?? Math.max((o.title?.length ?? 0) + 2, ...o.items.map((i) => i.label.length + hintOf(i).length + 6));
    this.index = Math.max(0, this.items.findIndex((i) => flag(i.enabled, true)));
  }

  /** Total size including the frame. */
  get width(): number {
    return this.w + (this.frame ? 2 : 0);
  }

  get height(): number {
    return this.items.length + (this.frame ? 2 : 0);
  }

  get selected(): MenuItem<A> | undefined {
    return this.items[this.index];
  }

  /** Center the menu on a point. */
  centerOn(cx: number, cy: number): this {
    this.x = Math.floor(cx - this.width / 2);
    this.y = Math.floor(cy - this.height / 2);
    return this;
  }

  /** Returns the picked item's action on the step it is picked. */
  update(io: UIInput): A | undefined {
    const n = this.items.length;
    if (n === 0) return undefined;
    const ok = (i: number) => flag(this.items[i]!.enabled, true);
    for (const item of this.items) if (item.hotkey && flag(item.enabled, true) && io.input.pressed(item.hotkey)) return item.action;
    if (this.keyboard) {
      const step = (io.input.pressed(this.keys.down) ? 1 : 0) - (io.input.pressed(this.keys.up) ? 1 : 0);
      if (step !== 0) {
        let i = this.index;
        for (let k = 0; k < n; k++) {
          i = (i + step + n) % n;
          if (ok(i)) break;
        }
        this.index = i;
      }
      if (this.keys.pick.some((k) => io.input.pressed(k)) && ok(this.index)) return this.items[this.index]!.action;
    }
    const p = io.pointer;
    const moved = p.x !== this.lastX || p.y !== this.lastY;
    this.lastX = p.x;
    this.lastY = p.y;
    const row = this.rowAt(p);
    if (row !== undefined && ok(row) && (moved || p.pressed)) {
      this.index = row;
      if (io.pointer.pressed) return this.items[row]!.action;
    }
    return undefined;
  }

  /** The item row under the pointer, if any. */
  rowAt(p: Pointer): number | undefined {
    const ix = this.x + (this.frame ? 1 : 0);
    const iy = this.y + (this.frame ? 1 : 0);
    if (!pointerIn(p, ix, iy, this.w, this.items.length)) return undefined;
    return Math.floor(p.y - iy);
  }

  draw(buf: CellBuffer): void {
    const t = this.theme;
    const ix = this.x + (this.frame ? 1 : 0);
    const iy = this.y + (this.frame ? 1 : 0);
    if (this.frame) drawFrame(buf, this.x, this.y, this.width, this.height, { style: t.box, fg: t.border, fill: t.bg, title: this.title, titleFg: t.accent });
    this.items.forEach((item, i) => {
      const on = flag(item.enabled, true);
      const sel = i === this.index;
      const bg: Color | undefined = sel && on ? t.hoverBg : this.frame ? t.bg : undefined;
      buf.rect(ix, iy + i, this.w, 1, ' ', t.fg, bg);
      const fg = !on ? t.disabled : sel ? t.accent : t.fg;
      buf.text(ix + 1, iy + i, sel ? this.cursor : ' ', t.accent, bg);
      const hint = hintOf(item);
      buf.text(ix + 3, iy + i, item.label.slice(0, Math.max(0, this.w - 4 - (hint ? hint.length + 1 : 0))), fg, bg);
      if (hint) buf.text(ix + this.w - 1 - hint.length, iy + i, hint, on ? t.dim : t.disabled, bg);
    });
  }
}

function hintOf<A>(i: MenuItem<A>): string {
  return typeof i.hint === 'function' ? i.hint() : (i.hint ?? '');
}

export interface TextFieldOptions {
  x: number;
  y: number;
  w: number;
  value?: string;
  placeholder?: string;
  maxLength?: number;
  theme?: Theme;
}

/**
 * A one-line text box: type to add, Backspace to delete, Enter to submit,
 * Escape to cancel. update() returns 'submit' or 'cancel' on those steps.
 */
export class TextField {
  x: number;
  y: number;
  w: number;
  value: string;
  placeholder: string;
  maxLength: number;
  theme: Theme;
  private blink = 0;

  constructor(o: TextFieldOptions) {
    this.x = o.x;
    this.y = o.y;
    this.w = o.w;
    this.value = o.value ?? '';
    this.placeholder = o.placeholder ?? '';
    this.maxLength = o.maxLength ?? 40;
    this.theme = o.theme ?? defaultTheme;
  }

  update(io: UIInput, dt = 1 / 60): 'submit' | 'cancel' | undefined {
    this.blink += dt;
    const typed = io.input.typed.replace(/[\u0000-\u001f]/g, '');
    if (typed) this.value = (this.value + typed).slice(0, this.maxLength);
    if (io.input.pressed('Backspace')) this.value = this.value.slice(0, -1);
    if (io.input.pressed('Enter') || io.input.pressed('NumpadEnter')) return 'submit';
    if (io.input.pressed('Escape')) return 'cancel';
    return undefined;
  }

  draw(buf: CellBuffer): void {
    const t = this.theme;
    buf.rect(this.x, this.y, this.w, 1, ' ', t.fg, t.hoverBg);
    const shown = this.value.slice(Math.max(0, this.value.length - (this.w - 2)));
    if (shown) buf.text(this.x + 1, this.y, shown, t.fg, t.hoverBg);
    else buf.text(this.x + 1, this.y, this.placeholder.slice(0, this.w - 2), t.dim, t.hoverBg);
    if (Math.floor(this.blink * 2) % 2 === 0) buf.set(this.x + 1 + shown.length, this.y, '_', t.accent, t.hoverBg);
  }
}
