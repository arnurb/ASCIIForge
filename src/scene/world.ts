/**
 * Object management: a World holds a game's entities, gives each a stable id,
 * indexes them by tag, runs systems over them in order and defers removals so
 * entities can be destroyed safely in the middle of an update.
 *
 * Entities are plain objects. There is no required base class: anything with
 * an `id` and optional `tags` works, so games keep their own types and get
 * type-checked queries back.
 *
 *   type Thing = Entity & { kind: 'rock' | 'ship'; x: number; y: number };
 *   const world = new World<Thing>();
 *   const ship = world.add({ kind: 'ship', x: 4, y: 5, tags: ['player'] });
 *   world.addSystem('drift', (w, dt) => w.each((e) => (e.x += dt)));
 *   world.update(dt);
 *   world.tagged('player'); // [ship]
 */
export interface Entity {
  /** Assigned by World.add; unique for the life of the world. */
  id: number;
  /** Labels for fast lookup with World.tagged(). Fixed once added. */
  tags?: readonly string[];
  /** Set when the entity has been removed (or is about to be, at the next flush). */
  removed?: boolean;
}

/** What World.add accepts: an entity without its id. */
export type Spawn<E extends Entity> = Omit<E, 'id' | 'removed'> & { id?: number };

export type System<E extends Entity> = (world: World<E>, dt: number) => void;

export class World<E extends Entity = Entity> {
  private nextId = 1;
  private readonly list: E[] = [];
  private readonly ids = new Map<number, E>();
  private readonly tags = new Map<string, E[]>();
  private readonly systems: { name: string; run: System<E> }[] = [];
  private readonly doomed: E[] = [];
  private busy = 0;
  /** Called after an entity is added. */
  onAdd: ((e: E) => void) | undefined;
  /** Called when a removal takes effect. */
  onRemove: ((e: E) => void) | undefined;

  /** Live entities, in the order they were added. Do not mutate; use add/remove. */
  get entities(): readonly E[] {
    return this.list;
  }

  get count(): number {
    return this.list.length;
  }

  add<T extends E>(spec: Spawn<T>): T {
    const e = spec as unknown as T;
    if (e.id === undefined || this.ids.has(e.id)) e.id = this.nextId;
    this.nextId = Math.max(this.nextId, e.id) + 1;
    e.removed = false;
    this.list.push(e);
    this.ids.set(e.id, e);
    for (const t of e.tags ?? []) {
      let bucket = this.tags.get(t);
      if (!bucket) this.tags.set(t, (bucket = []));
      bucket.push(e);
    }
    this.onAdd?.(e);
    return e;
  }

  /**
   * Remove an entity. Inside update() or each() the removal waits until the
   * current pass ends; the entity is marked `removed` at once so later code in
   * the same pass can skip it.
   */
  remove(e: E): void {
    if (e.removed) return;
    e.removed = true;
    this.doomed.push(e);
    if (this.busy === 0) this.flush();
  }

  get(id: number): E | undefined {
    return this.ids.get(id);
  }

  has(e: E): boolean {
    return this.ids.get(e.id) === e;
  }

  /** Entities with a tag, in the order they were added. Includes ones marked removed until the next flush. */
  tagged(tag: string): readonly E[] {
    return this.tags.get(tag) ?? EMPTY;
  }

  /** The first entity with a tag. */
  first(tag: string): E | undefined {
    return this.tags.get(tag)?.find((e) => !e.removed);
  }

  /** Visit every live entity (or every one with `tag`). Safe to add and remove inside. */
  each(fn: (e: E) => void, tag?: string): void {
    const src = tag === undefined ? this.list : this.tagged(tag);
    this.busy++;
    try {
      const n = src.length;
      for (let i = 0; i < n; i++) {
        const e = src[i]!;
        if (!e.removed) fn(e);
      }
    } finally {
      this.busy--;
    }
    if (this.busy === 0) this.flush();
  }

  /** Live entities that pass a test. */
  filter<T extends E = E>(test: (e: E) => boolean, tag?: string): T[] {
    const out: T[] = [];
    for (const e of tag === undefined ? this.list : this.tagged(tag)) if (!e.removed && test(e)) out.push(e as T);
    return out;
  }

  /**
   * The best entity under a point: `hit` returns a score (smaller is better,
   * e.g. distance) or undefined for a miss. Ties go to the newest entity, the
   * one drawn on top.
   */
  pick<T extends E = E>(hit: (e: E) => number | undefined, tag?: string): T | undefined {
    let best: E | undefined;
    let bestScore = Infinity;
    const src = tag === undefined ? this.list : this.tagged(tag);
    for (let i = src.length - 1; i >= 0; i--) {
      const e = src[i]!;
      if (e.removed) continue;
      const s = hit(e);
      if (s !== undefined && s < bestScore) {
        bestScore = s;
        best = e;
      }
    }
    return best as T | undefined;
  }

  /** Add a system; systems run in the order added. Returns a function that removes it. */
  addSystem(name: string, run: System<E>): () => void {
    const entry = { name, run };
    this.systems.push(entry);
    return () => {
      const i = this.systems.indexOf(entry);
      if (i >= 0) this.systems.splice(i, 1);
    };
  }

  get systemNames(): string[] {
    return this.systems.map((s) => s.name);
  }

  /** Run every system once, then apply removals. */
  update(dt: number): void {
    this.busy++;
    try {
      for (const s of this.systems) s.run(this, dt);
    } finally {
      this.busy--;
    }
    if (this.busy === 0) this.flush();
  }

  /** Apply pending removals now. */
  flush(): void {
    if (this.doomed.length === 0) return;
    const gone = new Set(this.doomed.splice(0));
    compact(this.list, gone);
    for (const bucket of this.tags.values()) compact(bucket, gone);
    for (const e of gone) {
      this.ids.delete(e.id);
      this.onRemove?.(e);
    }
  }

  /** Remove everything. Systems stay. */
  clear(): void {
    for (const e of this.list) e.removed = true;
    const all = this.list.splice(0);
    this.ids.clear();
    this.tags.clear();
    this.doomed.length = 0;
    if (this.onRemove) for (const e of all) this.onRemove(e);
  }
}

const EMPTY: readonly never[] = [];

function compact<T>(arr: T[], gone: Set<T>): void {
  let n = 0;
  for (const x of arr) if (!gone.has(x)) arr[n++] = x;
  arr.length = n;
}

/**
 * Recycles objects instead of allocating new ones, for things created and
 * dropped many times a second (bullets, sparks, notes). `reset` runs on reuse.
 */
export class ObjectPool<T> {
  private readonly free: T[] = [];
  /** Objects created in total, for profiling. */
  created = 0;

  constructor(
    private readonly create: () => T,
    private readonly reset?: (item: T) => void,
  ) {}

  acquire(): T {
    const item = this.free.pop();
    if (item !== undefined) {
      this.reset?.(item);
      return item;
    }
    this.created++;
    return this.create();
  }

  release(item: T): void {
    this.free.push(item);
  }

  /** Objects waiting for reuse. */
  get available(): number {
    return this.free.length;
  }
}
