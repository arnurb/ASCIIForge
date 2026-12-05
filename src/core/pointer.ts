/**
 * Mouse and touch input in cell coordinates. x and y are floats in columns and
 * rows (x 12.5 is the middle of column 12), so games can work at sub-cell
 * precision and still floor() to a cell. Button edges follow the same rules as
 * Input: pressed and released are true for one simulation step.
 *
 * In tests, feed it with move(), press() and release() directly.
 */
export class Pointer {
  /** Column under the pointer, as a float. NaN until the pointer first moves over the target. */
  x = Number.NaN;
  /** Row under the pointer, as a float. */
  y = Number.NaN;
  /** The primary button (or a touch) is held. */
  down = false;
  /** True while the pointer is over the target. */
  inside = false;
  /** Wheel movement this step: positive is scrolling down (away from the user). */
  wheel = 0;
  /** The secondary (right) button is held. */
  rightDown = false;
  /** Where the primary button last went down, in cells. Handy for drag boxes. */
  pressX = Number.NaN;
  pressY = Number.NaN;
  private pressedEdge = false;
  private rightPressedEdge = false;
  private releasedEdge = false;
  private detach: (() => void) | undefined;

  /** The primary button went down during the current step. */
  get pressed(): boolean {
    return this.pressedEdge;
  }

  /** The primary button went up during the current step. */
  get released(): boolean {
    return this.releasedEdge;
  }

  /** The secondary (right) button went down during the current step. */
  get rightPressed(): boolean {
    return this.rightPressedEdge;
  }

  /** Cells moved since the primary button went down (0 when it is up). */
  get dragDistance(): number {
    return this.down ? Math.hypot(this.x - this.pressX, this.y - this.pressY) : 0;
  }

  move(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.inside = true;
  }

  press(x?: number, y?: number): void {
    if (x !== undefined && y !== undefined) this.move(x, y);
    if (!this.down) {
      this.pressedEdge = true;
      this.pressX = this.x;
      this.pressY = this.y;
    }
    this.down = true;
  }

  release(x?: number, y?: number): void {
    if (x !== undefined && y !== undefined) this.move(x, y);
    if (this.down) this.releasedEdge = true;
    this.down = false;
  }

  pressRight(x?: number, y?: number): void {
    if (x !== undefined && y !== undefined) this.move(x, y);
    if (!this.rightDown) this.rightPressedEdge = true;
    this.rightDown = true;
  }

  releaseRight(x?: number, y?: number): void {
    if (x !== undefined && y !== undefined) this.move(x, y);
    this.rightDown = false;
  }

  scroll(delta: number): void {
    this.wheel += delta;
  }

  /** Clear per-step edges. The engine calls this after each simulation step. */
  endStep(): void {
    this.pressedEdge = false;
    this.releasedEdge = false;
    this.rightPressedEdge = false;
    this.wheel = 0;
  }

  /**
   * Listen to pointer events on `element`, mapping them to a cols x rows grid
   * stretched over its box. Works however CSS scales the element.
   */
  attach(element: HTMLElement, cols: number, rows: number): void {
    this.detach?.();
    const toCells = (e: PointerEvent | WheelEvent) => {
      const r = element.getBoundingClientRect();
      this.move(((e.clientX - r.left) / r.width) * cols, ((e.clientY - r.top) / r.height) * rows);
    };
    const onMove = (e: PointerEvent) => toCells(e);
    const onDown = (e: PointerEvent) => {
      if (e.button === 2) {
        toCells(e);
        this.pressRight();
        e.preventDefault();
        return;
      }
      if (e.button !== 0) return;
      toCells(e);
      element.setPointerCapture?.(e.pointerId);
      this.press();
      e.preventDefault();
    };
    const onUp = (e: PointerEvent) => {
      if (e.button === 2) {
        toCells(e);
        this.releaseRight();
        return;
      }
      if (e.button !== 0) return;
      toCells(e);
      this.release();
    };
    const onLeave = () => {
      if (!this.down) this.inside = false;
    };
    const onWheel = (e: WheelEvent) => {
      toCells(e);
      this.scroll(Math.sign(e.deltaY));
      e.preventDefault();
    };
    const onMenu = (e: Event) => e.preventDefault();
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onUp);
    element.addEventListener('pointerleave', onLeave);
    element.addEventListener('wheel', onWheel, { passive: false });
    element.addEventListener('contextmenu', onMenu);
    element.style.touchAction = 'none';
    this.detach = () => {
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('pointerleave', onLeave);
      element.removeEventListener('wheel', onWheel);
      element.removeEventListener('contextmenu', onMenu);
    };
  }

  dispose(): void {
    this.detach?.();
    this.detach = undefined;
  }
}
