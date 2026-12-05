/**
 * A render backend: turns the CellBuffer it was made with into output. Every
 * renderer in the engine (UI, particles, raycaster, games) draws into one
 * CellBuffer; a backend only presents it, so backends can be swapped without
 * touching game code.
 */
export interface Renderer {
  /** Show the buffer's current contents. Backends may redraw only what changed. */
  present(): void;
  /** Redraw everything on the next present (after a resize or context loss). */
  invalidate(): void;
  /** Cells redrawn on the last present, for profiling. */
  readonly lastDirtyCount: number;
}
