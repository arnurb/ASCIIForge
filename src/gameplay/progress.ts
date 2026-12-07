import { defaultStore, type KeyValueStore } from '../platform/storage';

/**
 * Which levels of a game the player has solved, kept between visits
 * (localStorage in the browser, memory where storage is blocked or headless).
 * Saving never throws: if storage is full or refused, progress just isn't kept.
 *
 *   const progress = new LevelProgress('asciiforge.unspell.solved');
 *   if (won) progress.mark(level);
 *   levelMenu.index = progress.firstUnsolved(levels.length);
 */
export class LevelProgress {
  private readonly solved: Set<number>;

  constructor(
    readonly key: string,
    private readonly store: KeyValueStore = defaultStore(),
  ) {
    this.solved = new Set(LevelProgress.read(store, key));
  }

  private static read(store: KeyValueStore, key: string): number[] {
    try {
      const v = JSON.parse(store.getItem(key) ?? '[]') as unknown;
      return Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n)) : [];
    } catch {
      return [];
    }
  }

  has(level: number): boolean {
    return this.solved.has(level);
  }

  /** Record a solved level and save. */
  mark(level: number): void {
    if (this.solved.has(level)) return;
    this.solved.add(level);
    try {
      this.store.setItem(this.key, JSON.stringify([...this.solved].sort((a, b) => a - b)));
    } catch {
      /* storage full or blocked */
    }
  }

  /** Forget everything solved. */
  reset(): void {
    this.solved.clear();
    try {
      this.store.removeItem(this.key);
    } catch {
      /* blocked */
    }
  }

  get count(): number {
    return this.solved.size;
  }

  /** The first level not solved yet, or 0 once all `total` are solved. */
  firstUnsolved(total: number): number {
    for (let i = 0; i < total; i++) if (!this.solved.has(i)) return i;
    return 0;
  }
}
