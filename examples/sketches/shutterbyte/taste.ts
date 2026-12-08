import { EloRatings, PairwiseModel, platform, Random } from '../../../src';
import type { Photo } from './album';
import { features } from './metrics';
import { METRICS } from './scene';

/**
 * The taste test: two photos side by side, the player picks the one they
 * prefer. Each pick feeds two models:
 *
 * - Elo ratings per photo (a running Bradley-Terry fit), which rank the
 *   player's own favourites and, for gallery photos, the shared rating.
 * - A Bradley-Terry model over the nine photo metrics, whose weights are the
 *   player's eye: what they value, and how often the metrics predict them.
 */

export const TASTE_KEY = 'asciiforge.shutterbyte.taste';

export class Taste {
  elo: EloRatings;
  model: PairwiseModel;
  votes = 0;

  constructor(private readonly store: platform.KeyValueStore = platform.defaultStore()) {
    let data: { elo?: unknown; model?: unknown; votes?: unknown } = {};
    try {
      data = JSON.parse(store.getItem(TASTE_KEY) ?? store.getItem('asciiforge.glyphotype.taste') ?? '{}') as typeof data;
    } catch {
      /* start over */
    }
    this.elo = EloRatings.fromJSON(data.elo);
    this.model = PairwiseModel.fromJSON(METRICS.length, data.model);
    this.votes = typeof data.votes === 'number' ? data.votes : 0;
  }

  /** Record a pick. Returns how likely the metrics model thought it was. */
  pick(winner: Photo, loser: Photo): number {
    this.elo.update(winner.id, loser.id);
    const p = this.model.update(features(winner.parts), features(loser.parts), true);
    this.votes++;
    this.save();
    return p;
  }

  /** How much the player would like a photo, 0..100, from their eye model (50 until it has learned). */
  eye(p: Photo): number {
    if (this.model.seen < 5) return 50;
    const mid = features({});
    return Math.round(100 / (1 + Math.exp(-(this.model.utility(features(p.parts)) - this.model.utility(mid)))));
  }

  /** The eye model's weights by metric, largest first. */
  weights(): { metric: (typeof METRICS)[number]; w: number }[] {
    return METRICS.map((metric, k) => ({ metric, w: this.model.weights[k]! })).sort((a, b) => Math.abs(b.w) - Math.abs(a.w));
  }

  /**
   * Choose the next pair: a random photo and, of a few random others, the one
   * rated closest to it (close calls teach the models the most).
   */
  pair(pool: Photo[], r: Random, avoid?: [string, string]): [Photo, Photo] | undefined {
    if (pool.length < 2) return undefined;
    for (let tries = 0; tries < 8; tries++) {
      const a = r.pick(pool);
      let best: Photo | undefined;
      let gap = Infinity;
      for (let k = 0; k < 5; k++) {
        const b = r.pick(pool);
        if (b.id === a.id) continue;
        const g = Math.abs(this.elo.get(a.id) - this.elo.get(b.id)) + r.next() * 30;
        if (g < gap) {
          gap = g;
          best = b;
        }
      }
      if (!best) continue;
      if (avoid && ((avoid[0] === a.id && avoid[1] === best.id) || (avoid[0] === best.id && avoid[1] === a.id))) continue;
      return r.next() < 0.5 ? [a, best] : [best, a];
    }
    return undefined;
  }

  save(): void {
    try {
      this.store.setItem(TASTE_KEY, JSON.stringify({ elo: this.elo.toJSON(), model: this.model.toJSON(), votes: this.votes }));
    } catch {
      /* not saved */
    }
  }
}
