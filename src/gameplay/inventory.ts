/**
 * Counted stacks of named items: resources in a strategy game, potions in an
 * RPG pack, ammo in a shooter. Each item can have a cap. Costs are plain
 * objects ({ wood: 40, ore: 10 }), so they can live in data tables and be
 * checked and paid in one call.
 *
 *   const bag = new Inventory({ wood: 100, ore: 0 }, { wood: 500 });
 *   bag.add('ore', 25);
 *   if (bag.spend({ wood: 40, ore: 10 })) build();
 *   bag.missing({ ore: 99 }); // { ore: 84 }
 */
export type Cost<K extends string = string> = Partial<Record<K, number>>;

export type InventoryListener<K extends string> = (item: K, count: number, delta: number) => void;

export class Inventory<K extends string = string> {
  private readonly counts = new Map<K, number>();
  private readonly caps = new Map<K, number>();
  private readonly listeners: InventoryListener<K>[] = [];

  constructor(start: Cost<K> = {}, caps: Cost<K> = {}) {
    for (const [k, v] of entries(caps)) this.caps.set(k, v);
    for (const [k, v] of entries(start)) this.counts.set(k, this.clampTo(k, v));
  }

  /** How many of an item. 0 for items never seen. */
  count(item: K): number {
    return this.counts.get(item) ?? 0;
  }

  /** The most an item can hold; Infinity when uncapped. */
  cap(item: K): number {
    return this.caps.get(item) ?? Infinity;
  }

  setCap(item: K, cap: number): void {
    this.caps.set(item, cap);
    const n = this.count(item);
    if (n > cap) this.set(item, cap);
  }

  /** Items with a nonzero count, or a cap, in the order first seen. */
  get items(): K[] {
    return [...new Set([...this.counts.keys(), ...this.caps.keys()])];
  }

  /** Add (or with a negative n, take) items. Returns how many were actually added, after the cap and zero floor. */
  add(item: K, n: number): number {
    const before = this.count(item);
    const after = this.clampTo(item, before + n);
    if (after !== before) this.set(item, after);
    return after - before;
  }

  /** Set a count directly. */
  set(item: K, n: number): void {
    const before = this.count(item);
    const after = this.clampTo(item, n);
    this.counts.set(item, after);
    if (after !== before) for (const l of this.listeners) l(item, after, after - before);
  }

  has(item: K, n = 1): boolean {
    return this.count(item) >= n;
  }

  /** True when every part of the cost is covered. */
  canAfford(cost: Cost<K>): boolean {
    for (const [k, v] of entries(cost)) if (this.count(k) < v) return false;
    return true;
  }

  /** What is still needed to afford a cost; empty when affordable. */
  missing(cost: Cost<K>): Cost<K> {
    const out: Cost<K> = {};
    for (const [k, v] of entries(cost)) if (this.count(k) < v) out[k] = v - this.count(k);
    return out;
  }

  /** Pay a whole cost, or nothing if any part is short. Returns whether it was paid. */
  spend(cost: Cost<K>): boolean {
    if (!this.canAfford(cost)) return false;
    for (const [k, v] of entries(cost)) this.add(k, -v);
    return true;
  }

  /** Give back a cost (a cancelled build or training slot). */
  refund(cost: Cost<K>, fraction = 1): void {
    for (const [k, v] of entries(cost)) this.add(k, Math.floor(v * fraction));
  }

  /** Called on every change with the new count and the change. Returns an unsubscribe function. */
  onChange(fn: InventoryListener<K>): () => void {
    this.listeners.push(fn);
    return () => {
      const i = this.listeners.indexOf(fn);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  /** A plain object of counts, for saves and tests. */
  toJSON(): Record<string, number> {
    return Object.fromEntries(this.counts);
  }

  private clampTo(item: K, n: number): number {
    return Math.max(0, Math.min(this.cap(item), n));
  }
}

/** Format a cost as text, e.g. "40 wood 10 ore". */
export function formatCost<K extends string>(cost: Cost<K>, names?: Partial<Record<K, string>>): string {
  return entries(cost)
    .map(([k, v]) => `${v} ${names?.[k] ?? k}`)
    .join(' ');
}

function entries<K extends string>(cost: Cost<K>): [K, number][] {
  return (Object.entries(cost) as [K, number | undefined][]).filter((e): e is [K, number] => e[1] !== undefined && e[1] !== 0);
}
