/**
 * Learning what someone prefers from "this one or that one?" choices.
 *
 * - `EloRatings`: a rating per item from pairwise wins, the online form of a
 *   Bradley-Terry model (P(a beats b) = 1 / (1 + 10^((rb - ra) / 400))).
 * - `PairwiseModel`: a Bradley-Terry model over item features: each item's
 *   strength is w . features, and every choice nudges w by logistic
 *   regression on the feature difference. Its weights say what the chooser
 *   values (for photos: thirds over symmetry, sharp focus over moment...),
 *   and it can predict choices about items it has never seen.
 */

export class EloRatings {
  private readonly r = new Map<string, { rating: number; games: number }>();

  constructor(
    readonly k = 24,
    readonly base = 1500,
  ) {}

  get(id: string): number {
    return this.r.get(id)?.rating ?? this.base;
  }

  games(id: string): number {
    return this.r.get(id)?.games ?? 0;
  }

  /** Chance that a is preferred to b. */
  expected(a: string, b: string): number {
    return 1 / (1 + 10 ** ((this.get(b) - this.get(a)) / 400));
  }

  /** Record that `winner` was chosen over `loser`; returns their new ratings. */
  update(winner: string, loser: string): [number, number] {
    const e = this.expected(winner, loser);
    // New items move faster until they have a few games.
    const kw = this.k * (this.games(winner) < 5 ? 1.5 : 1);
    const kl = this.k * (this.games(loser) < 5 ? 1.5 : 1);
    const w = { rating: this.get(winner) + kw * (1 - e), games: this.games(winner) + 1 };
    const l = { rating: this.get(loser) - kl * (1 - e), games: this.games(loser) + 1 };
    this.r.set(winner, w);
    this.r.set(loser, l);
    return [w.rating, l.rating];
  }

  /** Items by rating, best first. */
  ranked(): { id: string; rating: number; games: number }[] {
    return [...this.r].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.rating - a.rating);
  }

  toJSON(): Record<string, [number, number]> {
    return Object.fromEntries([...this.r].map(([id, v]) => [id, [Math.round(v.rating * 10) / 10, v.games]]));
  }

  static fromJSON(data: unknown, k?: number): EloRatings {
    const e = new EloRatings(k);
    if (data && typeof data === 'object') {
      for (const [id, v] of Object.entries(data as Record<string, unknown>)) {
        if (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number') e.r.set(id, { rating: v[0], games: v[1] });
      }
    }
    return e;
  }
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

export class PairwiseModel {
  weights: number[];
  /** Choices learned from. */
  seen = 0;
  /** Choices the model predicted right before learning from them. */
  agreed = 0;

  constructor(
    readonly size: number,
    readonly rate = 0.6,
    /** L2 pull toward zero, so a few choices do not swing it wildly. */
    readonly decay = 0.01,
  ) {
    this.weights = new Array<number>(size).fill(0);
  }

  /** Strength of one item. */
  utility(f: readonly number[]): number {
    let s = 0;
    for (let k = 0; k < this.size; k++) s += this.weights[k]! * (f[k] ?? 0);
    return s;
  }

  /** Chance that a is preferred to b. */
  predict(a: readonly number[], b: readonly number[]): number {
    return sigmoid(this.utility(a) - this.utility(b));
  }

  /** Learn from one choice. Returns what the model predicted for it beforehand. */
  update(a: readonly number[], b: readonly number[], aWins: boolean): number {
    const p = this.predict(a, b);
    if (p > 0.5 === aWins && p !== 0.5) this.agreed++;
    this.seen++;
    const err = (aWins ? 1 : 0) - p;
    const lr = this.rate / Math.sqrt(1 + this.seen * 0.1);
    for (let k = 0; k < this.size; k++) {
      const w = this.weights[k]!;
      this.weights[k] = w + lr * (err * ((a[k] ?? 0) - (b[k] ?? 0)) - this.decay * w);
    }
    return p;
  }

  /** Share of choices predicted right (0 before any). */
  get accuracy(): number {
    return this.seen ? this.agreed / this.seen : 0;
  }

  toJSON(): { w: number[]; seen: number; agreed: number } {
    return { w: this.weights.map((x) => Math.round(x * 1000) / 1000), seen: this.seen, agreed: this.agreed };
  }

  static fromJSON(size: number, data: unknown): PairwiseModel {
    const m = new PairwiseModel(size);
    const d = data as { w?: unknown; seen?: unknown; agreed?: unknown } | null;
    if (d && Array.isArray(d.w) && d.w.length === size && d.w.every((x) => typeof x === 'number')) {
      m.weights = d.w as number[];
      m.seen = typeof d.seen === 'number' ? d.seen : 0;
      m.agreed = typeof d.agreed === 'number' ? d.agreed : 0;
    }
    return m;
  }
}
