import { CellBuffer } from '../cell-buffer';
import type { Renderer } from '../renderer';

/**
 * Headless backend: presents a CellBuffer as plain text (one line per row).
 * Used by headless sketches, golden-frame tests and command-line tools.
 * The text is built only when read, so presenting every step stays cheap.
 */
export class TextRenderer implements Renderer {
  lastDirtyCount = 0;
  private readonly previous: CellBuffer;
  private snapshot: string | undefined;

  constructor(private readonly buffer: CellBuffer) {
    this.previous = new CellBuffer(buffer.cols, buffer.rows);
  }

  present(): void {
    let dirty = 0;
    for (let i = 0; i < this.buffer.size; i++) if (this.buffer.cellDiffers(this.previous, i)) dirty++;
    this.previous.copyFrom(this.buffer);
    this.lastDirtyCount = dirty;
    this.snapshot = undefined;
  }

  invalidate(): void {
    this.snapshot = undefined;
  }

  /** The last presented frame as text. */
  get text(): string {
    return (this.snapshot ??= this.previous.toText());
  }
}
