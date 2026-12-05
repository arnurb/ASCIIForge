import { listenPointer } from '../platform/pointer';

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

  /** Listen to mouse and touch on `element`, mapped to a cols x rows grid over its box. */
  attach(element: HTMLElement, cols: number, rows: number): void {
    this.detach?.();
    this.detach = listenPointer(element, cols, rows, this);
  }

  dispose(): void {
    this.detach?.();
    this.detach = undefined;
  }
}
