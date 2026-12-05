/**
 * Undo and redo by snapshots. Call push(state) before each change (a stroke,
 * a fill); undo(current) hands back the state to restore. Snapshots are
 * whatever you pass in, so keep them small or immutable (GlyphGrid.clone()).
 */
export class History<T> {
  private readonly past: T[] = [];
  private readonly future: T[] = [];

  constructor(readonly limit = 200) {}

  /** Remember `before` as an undo point and forget the redo branch. */
  push(before: T): void {
    this.past.push(before);
    if (this.past.length > this.limit) this.past.shift();
    this.future.length = 0;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** The state to go back to; `current` is kept for redo. */
  undo(current: T): T | undefined {
    const prev = this.past.pop();
    if (prev !== undefined) this.future.push(current);
    return prev;
  }

  redo(current: T): T | undefined {
    const next = this.future.pop();
    if (next !== undefined) this.past.push(current);
    return next;
  }

  clear(): void {
    this.past.length = 0;
    this.future.length = 0;
  }
}
