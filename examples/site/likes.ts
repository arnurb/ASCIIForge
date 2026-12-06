import { type SiteConfig, hasBackend } from './config';
import { type Fetch, rpc } from './supabase';

/** The bits of localStorage the like store uses, so tests can pass a Map. */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const VISITOR = 'asciiforge.visitor';
const LIKED = 'asciiforge.liked';

/**
 * Likes per game or demo. Counts live in Supabase; which items this browser
 * liked lives in localStorage. Nothing is stored until the first like, and
 * then only a random id (to stop double likes) and the liked list.
 */
export class Likes {
  private counts = new Map<string, number>();
  private liked: Set<string>;
  private loading: Promise<void> | undefined;
  private listeners = new Set<() => void>();

  constructor(
    private cfg: SiteConfig,
    private store: KeyValue,
    private fetchFn?: Fetch,
    private newId: () => string = () => crypto.randomUUID(),
  ) {
    let list: unknown = [];
    try {
      list = JSON.parse(store.getItem(LIKED) ?? '[]');
    } catch {
      /* corrupt, start over */
    }
    this.liked = new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  }

  get enabled(): boolean {
    return hasBackend(this.cfg);
  }

  /** Fetch all counts once. Failures leave counts unknown, never throw. */
  load(): Promise<void> {
    if (!this.enabled) return Promise.resolve();
    this.loading ??= rpc<{ item: string; likes: number }[]>(this.cfg, 'like_counts', {}, { fetch: this.fetchFn })
      .then((rows) => {
        for (const r of rows) this.counts.set(r.item, Number(r.likes));
        this.emit();
      })
      .catch((e) => console.warn('[likes] could not load counts', e));
    return this.loading;
  }

  /** Like count for an item, or undefined until loaded. */
  count(item: string): number | undefined {
    return this.counts.get(item) ?? (this.loading ? 0 : undefined);
  }

  isLiked(item: string): boolean {
    return this.liked.has(item);
  }

  /** Like or unlike. Updates at once, then corrects from the server (or rolls back on failure). */
  async toggle(item: string): Promise<void> {
    if (!this.enabled) return;
    const next = !this.liked.has(item);
    const before = this.counts.get(item) ?? 0;
    this.setLiked(item, next);
    this.counts.set(item, Math.max(0, before + (next ? 1 : -1)));
    this.emit();
    try {
      const n = await rpc<number>(this.cfg, 'set_like', { p_item: item, p_visitor: this.visitor(), p_liked: next }, { fetch: this.fetchFn });
      this.counts.set(item, Number(n));
    } catch (e) {
      console.warn('[likes] could not save', e);
      this.setLiked(item, !next);
      this.counts.set(item, before);
    }
    this.emit();
  }

  /** Called whenever counts or liked state change. Returns an unsubscribe. */
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private visitor(): string {
    let id = this.store.getItem(VISITOR);
    if (!id) {
      id = this.newId();
      this.store.setItem(VISITOR, id);
    }
    return id;
  }

  private setLiked(item: string, on: boolean) {
    if (on) this.liked.add(item);
    else this.liked.delete(item);
    this.store.setItem(LIKED, JSON.stringify([...this.liked]));
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }
}

/** Button label, all ASCII apart from the heart: "[ ♥ 12 ]", or "[ ♡ like ]" with no likes yet. */
export function likeLabel(count: number | undefined, liked: boolean): string {
  const heart = liked ? '♥' : '♡';
  return count ? `[ ${heart} ${count} ]` : `[ ${heart} like ]`;
}

/**
 * A like button for one item, or null when likes are off. It keeps itself up
 * to date as counts load and change.
 */
export function likeButton(likes: Likes, item: string, title: string): HTMLButtonElement | null {
  if (!likes.enabled) return null;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'like-button';
  const render = () => {
    const on = likes.isLiked(item);
    b.textContent = likeLabel(likes.count(item), on);
    b.classList.toggle('liked', on);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', `${on ? 'Unlike' : 'Like'} ${title}`);
  };
  b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    void likes.toggle(item);
  });
  likes.onChange(render);
  render();
  return b;
}
