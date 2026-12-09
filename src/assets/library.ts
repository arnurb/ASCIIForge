import { defaultStore, type KeyValueStore, MemoryStore } from '../platform/storage';

export type { KeyValueStore };
export { MemoryStore };

export interface LibraryEntry {
  kind: string;
  name: string;
  /** Milliseconds since the epoch. */
  updated: number;
}

/**
 * A named-document store for tools and games: maps, sprites, saves. Backed by
 * localStorage in browsers (under one key prefix) and by memory elsewhere, so
 * the same code runs in tests. Documents are plain JSON.
 *
 *   const lib = new Library('asciiforge');
 *   lib.save('map', 'river crossing', { rows });
 *   lib.load<{ rows: string[] }>('map', 'river crossing');
 */
export class Library {
  readonly store: KeyValueStore;

  constructor(
    /** Storage key prefix. The default keeps the engine's old name so saves made before the rename still load. */
    readonly prefix = 'asciiforge',
    store?: KeyValueStore,
  ) {
    this.store = store ?? defaultStore();
  }

  private key(kind: string, name: string): string {
    return `${this.prefix}:${kind}:${name}`;
  }

  save<T>(kind: string, name: string, doc: T): void {
    this.store.setItem(this.key(kind, name), JSON.stringify({ updated: Date.now(), doc }));
  }

  load<T>(kind: string, name: string): T | undefined {
    const raw = this.store.getItem(this.key(kind, name));
    if (!raw) return undefined;
    try {
      return (JSON.parse(raw) as { doc: T }).doc;
    } catch {
      return undefined;
    }
  }

  has(kind: string, name: string): boolean {
    return this.store.getItem(this.key(kind, name)) !== null;
  }

  remove(kind: string, name: string): void {
    this.store.removeItem(this.key(kind, name));
  }

  /** Entries, newest first, optionally of one kind. */
  list(kind?: string): LibraryEntry[] {
    const out: LibraryEntry[] = [];
    const head = `${this.prefix}:`;
    for (let i = 0; i < this.store.length; i++) {
      const k = this.store.key(i);
      if (!k?.startsWith(head)) continue;
      const rest = k.slice(head.length);
      const sep = rest.indexOf(':');
      if (sep < 0) continue;
      const entry = { kind: rest.slice(0, sep), name: rest.slice(sep + 1), updated: 0 };
      if (kind && entry.kind !== kind) continue;
      try {
        entry.updated = (JSON.parse(this.store.getItem(k) ?? '{}') as { updated?: number }).updated ?? 0;
      } catch {
        /* keep 0 */
      }
      out.push(entry);
    }
    return out.sort((a, b) => b.updated - a.updated || a.name.localeCompare(b.name));
  }
}
