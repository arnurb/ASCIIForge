/**
 * Progressive hints for a puzzle level: a vague motto first, then hints
 * revealed one at a time on request, the last nearly giving the answer.
 * The ladder also notices when a player looks stuck (a long time on the
 * level, or many failures) so the game can offer the next hint, and waits
 * longer before each further offer.
 *
 *   const hints = new HintLadder(level.hints);
 *   hints.tick(dt);                 // every step while playing
 *   if (fell) hints.fail();
 *   if (g.pressed('hint')) hints.reveal();
 *   if (hints.stuck) show('stuck? press H for a hint');
 */
export interface HintLadderOptions {
  /** Seconds on a level before the first offer. Default 75. */
  stuckAfter?: number;
  /** Extra seconds before each further offer. Default 45. */
  stuckStep?: number;
  /** Failures (falls, deaths, resets) before the first offer. Default 3. */
  failsAfter?: number;
  /** Extra failures before each further offer. Default 2. */
  failsStep?: number;
}

export class HintLadder {
  /** Hints revealed so far, 0..hints.length. */
  shown = 0;
  /** Seconds spent on this level (kept across restarts of it). */
  time = 0;
  /** Failures on this level. */
  fails = 0;
  private readonly o: Required<HintLadderOptions>;

  constructor(
    public hints: readonly string[] = [],
    options: HintLadderOptions = {},
  ) {
    this.o = { stuckAfter: 75, stuckStep: 45, failsAfter: 3, failsStep: 2, ...options };
  }

  /** Start over on a new level (or the same hints from scratch). */
  reset(hints: readonly string[] = this.hints): void {
    this.hints = hints;
    this.shown = 0;
    this.time = 0;
    this.fails = 0;
  }

  tick(dt: number): void {
    this.time += dt;
  }

  fail(): void {
    this.fails++;
  }

  /** Reveal the next hint. Returns true if there was one to reveal. */
  reveal(): boolean {
    if (this.shown >= this.hints.length) return false;
    this.shown++;
    return true;
  }

  /** The latest revealed hint, if any. */
  get current(): string | undefined {
    return this.shown > 0 ? this.hints[this.shown - 1] : undefined;
  }

  get remaining(): number {
    return this.hints.length - this.shown;
  }

  /** "hint 2/3" style label for the latest hint. */
  get label(): string {
    return `hint ${this.shown}/${this.hints.length}`;
  }

  /** The player looks stuck and another hint is available. */
  get stuck(): boolean {
    const o = this.o;
    return this.remaining > 0 && (this.time > o.stuckAfter + this.shown * o.stuckStep || this.fails >= o.failsAfter + this.shown * o.failsStep);
  }
}
