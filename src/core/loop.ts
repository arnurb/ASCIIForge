export interface LoopCallbacks {
  /** Advance the simulation by exactly `dt` seconds. */
  update(dt: number): void;
  /** Draw; `alpha` in [0, 1) is how far we are between the last and next step. */
  render(alpha: number): void;
}

export interface LoopOptions {
  /** Simulation steps per second. Default 60. */
  stepRate?: number;
  /** Most steps run in one frame before dropping time, to avoid a spiral after a stall. Default 5. */
  maxStepsPerFrame?: number;
}

export interface FrameStats {
  stepsThisFrame: number;
  updateMs: number;
  renderMs: number;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Fixed-step simulation with a variable-rate render ("fix your timestep").
 * `tick(timeMs)` is driven by requestAnimationFrame in the browser and called
 * directly in tests, so the loop itself has no browser dependency.
 */
export class FixedStepLoop {
  readonly dt: number;
  private readonly maxSteps: number;
  private accumulator = 0;
  private lastTime: number | undefined;
  private rafId = 0;
  private running = false;
  readonly stats: FrameStats = { stepsThisFrame: 0, updateMs: 0, renderMs: 0 };

  constructor(
    private readonly callbacks: LoopCallbacks,
    options: LoopOptions = {},
  ) {
    this.dt = 1 / (options.stepRate ?? 60);
    this.maxSteps = options.maxStepsPerFrame ?? 5;
  }

  /** Feed one frame's timestamp in milliseconds. */
  tick(timeMs: number): void {
    if (this.lastTime === undefined) this.lastTime = timeMs;
    const elapsed = Math.max(0, (timeMs - this.lastTime) / 1000);
    this.lastTime = timeMs;
    this.accumulator += elapsed;

    let steps = 0;
    const t0 = now();
    while (this.accumulator >= this.dt && steps < this.maxSteps) {
      this.callbacks.update(this.dt);
      this.accumulator -= this.dt;
      steps++;
    }
    if (steps === this.maxSteps) this.accumulator = Math.min(this.accumulator, this.dt);
    const t1 = now();
    this.callbacks.render(this.accumulator / this.dt);
    const t2 = now();

    this.stats.stepsThisFrame = steps;
    this.stats.updateMs = t1 - t0;
    this.stats.renderMs = t2 - t1;
  }

  /** Run exactly n simulation steps followed by one render. For tests and tools. */
  step(n = 1): void {
    for (let i = 0; i < n; i++) this.callbacks.update(this.dt);
    this.callbacks.render(0);
  }

  start(): void {
    if (this.running || typeof requestAnimationFrame === 'undefined') return;
    this.running = true;
    this.lastTime = undefined;
    const frame = (t: number) => {
      if (!this.running) return;
      this.tick(t);
      this.rafId = requestAnimationFrame(frame);
    };
    this.rafId = requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    if (typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this.rafId);
  }

  get isRunning(): boolean {
    return this.running;
  }
}
