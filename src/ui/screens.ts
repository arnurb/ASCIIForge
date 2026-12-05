import type { CellBuffer } from '../render/cell-buffer';

/**
 * Screens (scenes): title, game, pause, game over. A ScreenStack holds them;
 * only the top screen updates, and overlay screens (a pause menu, a dialog)
 * draw on top of the screens below them, which keep showing but stand still.
 *
 *   const screens = new ScreenStack(g.buffer);
 *   screens.reset(title);
 *   g.update = (dt) => screens.update(dt);
 *   g.draw = () => screens.draw();
 *   // in the title screen: screens.replace(game, { level: 1 }, { wipe: 0.4 });
 *   // in the game: if (g.pressed('pause')) screens.push(pauseMenu);
 */
export interface Screen<D = unknown> {
  /** For debugging and tests. */
  name?: string;
  /** Draw the screens below first and keep them visible. Default false. */
  overlay?: boolean;
  /** Keep updating the screen below too (a non-pausing HUD popup). Default false. */
  updateBelow?: boolean;
  /** Called when the screen becomes part of the stack. */
  enter?(data: D | undefined): void;
  /** Called when the screen leaves the stack. */
  exit?(): void;
  /** Called when a screen above it is popped and it is on top again. */
  resume?(): void;
  update?(dt: number): void;
  draw?(): void;
}

export interface TransitionOptions {
  /** Seconds of a dissolve wipe from the old picture to the new one. 0 or omitted for a cut. */
  wipe?: number;
}

export class ScreenStack {
  private readonly stack: Screen<any>[] = [];
  private wipeTime = 0;
  private wipeLength = 0;
  private snapshot: Uint32Array | undefined;
  private snapFg: Uint32Array | undefined;
  private snapBg: Uint32Array | undefined;

  constructor(readonly buffer?: CellBuffer) {}

  get top(): Screen<any> | undefined {
    return this.stack[this.stack.length - 1];
  }

  get size(): number {
    return this.stack.length;
  }

  /** Names of the screens, bottom first. */
  get names(): string[] {
    return this.stack.map((s) => s.name ?? '?');
  }

  has(screen: Screen<any>): boolean {
    return this.stack.includes(screen);
  }

  /** Put a screen on top. */
  push<D>(screen: Screen<D>, data?: D, t?: TransitionOptions): void {
    this.beginWipe(t);
    this.stack.push(screen);
    screen.enter?.(data);
  }

  /** Remove the top screen. The one below gets resume(). */
  pop(t?: TransitionOptions): Screen<any> | undefined {
    this.beginWipe(t);
    const s = this.stack.pop();
    s?.exit?.();
    this.top?.resume?.();
    return s;
  }

  /** Swap the top screen for another. */
  replace<D>(screen: Screen<D>, data?: D, t?: TransitionOptions): void {
    this.beginWipe(t);
    this.stack.pop()?.exit?.();
    this.stack.push(screen);
    screen.enter?.(data);
  }

  /** Empty the stack and start over with one screen. */
  reset<D>(screen: Screen<D>, data?: D, t?: TransitionOptions): void {
    this.beginWipe(t);
    while (this.stack.length) this.stack.pop()!.exit?.();
    this.stack.push(screen);
    screen.enter?.(data);
  }

  /** Pop screens until `screen` is on top. */
  popTo(screen: Screen<any>, t?: TransitionOptions): void {
    if (!this.has(screen)) return;
    this.beginWipe(t);
    while (this.top !== screen) this.stack.pop()!.exit?.();
    screen.resume?.();
  }

  update(dt: number): void {
    if (this.wipeTime > 0) this.wipeTime = Math.max(0, this.wipeTime - dt);
    let i = this.stack.length - 1;
    while (i > 0 && this.stack[i]!.updateBelow) i--;
    const run = this.stack.slice(i);
    for (const s of run) if (this.stack.includes(s)) s.update?.(dt);
  }

  draw(): void {
    let i = this.stack.length - 1;
    while (i > 0 && this.stack[i]!.overlay) i--;
    for (; i < this.stack.length; i++) this.stack[i]!.draw?.();
    if (this.wipeTime > 0 && this.buffer && this.snapshot) this.drawWipe(this.buffer);
  }

  /** True while a wipe is running. */
  get transitioning(): boolean {
    return this.wipeTime > 0;
  }

  private beginWipe(t: TransitionOptions | undefined): void {
    const b = this.buffer;
    if (!t?.wipe || !b) return;
    // Keep the last drawn picture; the new screen dissolves in over it.
    this.snapshot = (this.snapshot?.length === b.size ? this.snapshot : new Uint32Array(b.size));
    this.snapFg = (this.snapFg?.length === b.size ? this.snapFg : new Uint32Array(b.size));
    this.snapBg = (this.snapBg?.length === b.size ? this.snapBg : new Uint32Array(b.size));
    this.snapshot.set(b.glyph);
    this.snapFg.set(b.fg);
    this.snapBg.set(b.bg);
    this.wipeLength = t.wipe;
    this.wipeTime = t.wipe;
  }

  private drawWipe(b: CellBuffer): void {
    const k = this.wipeTime / this.wipeLength; // 1 at the start, 0 at the end
    const snap = this.snapshot!;
    for (let i = 0; i < b.size; i++) {
      // A fixed per-cell threshold so the dissolve is stable from frame to frame.
      const h = (Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) >>> 0) / 4294967296;
      if (h < k) {
        b.glyph[i] = snap[i]!;
        b.fg[i] = this.snapFg![i]!;
        b.bg[i] = this.snapBg![i]!;
      }
    }
  }
}
