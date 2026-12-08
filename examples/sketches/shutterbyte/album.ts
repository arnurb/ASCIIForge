import { isSnapshot, platform, type Snapshot } from '../../../src';
import type { Cam } from './lens';
import { METRICS, type Metric } from './scene';

/**
 * The player's photos, kept in this browser (localStorage) as text snapshots:
 * glyphs plus run-length coded colors, a few kilobytes each. Nothing leaves
 * the browser unless the player sends a photo to the shared gallery.
 */

export type RemoteStatus = 'pending' | 'approved' | 'rejected';

export interface Photo {
  /** Local id, or the gallery's id for photos from other players. */
  id: string;
  scene: string;
  seed: number;
  /** Assignment index on the scene, or -1 for a free shot. */
  task: number;
  title: string;
  /** Scene time and camera at the shutter, so the shot can be told apart from others. */
  t: number;
  cam: Cam;
  score: number;
  parts: Partial<Record<Metric, number>>;
  /** Taken at (ms since 1970). */
  taken: number;
  snap: Snapshot;
  /** Set once sent to the shared gallery. */
  remote?: { id: string; status: RemoteStatus };
  author?: string;
}

export const ALBUM_KEY = 'asciiforge.shutterbyte.album';
export const ALBUM_MAX = 60;

const isPhoto = (p: unknown): p is Photo => {
  const o = p as Photo;
  return !!o && typeof o.id === 'string' && typeof o.scene === 'string' && typeof o.score === 'number' && isSnapshot(o.snap) && !!o.parts && typeof o.parts === 'object';
};

export class Album {
  photos: Photo[] = [];
  /** Last save failed (storage full or blocked). */
  error = '';

  constructor(private readonly store: platform.KeyValueStore = platform.defaultStore()) {
    try {
      // Photos kept under the game's first name (Glyphotype) carry over.
      const list = JSON.parse(store.getItem(ALBUM_KEY) ?? store.getItem('asciiforge.glyphotype.album') ?? '[]') as unknown;
      if (Array.isArray(list)) this.photos = list.filter(isPhoto);
    } catch {
      this.photos = [];
    }
  }

  get full(): boolean {
    return this.photos.length >= ALBUM_MAX;
  }

  /** Keep a photo (newest first). Returns false if the album is full or storage refused it. */
  add(p: Photo): boolean {
    if (this.full) {
      this.error = `album full (${ALBUM_MAX}): delete some photos first`;
      return false;
    }
    this.photos.unshift(p);
    if (!this.save()) {
      this.photos.shift();
      return false;
    }
    return true;
  }

  remove(id: string): void {
    this.photos = this.photos.filter((p) => p.id !== id);
    this.save();
  }

  /** Save after changing a photo in place (its gallery status). */
  touch(): void {
    this.save();
  }

  /** Best score per scene + task, for stars on the scene list. */
  best(scene: string, task: number): number {
    let b = 0;
    for (const p of this.photos) if (p.scene === scene && p.task === task) b = Math.max(b, p.score);
    return b;
  }

  save(): boolean {
    try {
      this.store.setItem(ALBUM_KEY, JSON.stringify(this.photos));
      this.error = '';
      return true;
    } catch {
      this.error = 'could not save: browser storage is full or blocked';
      return false;
    }
  }
}

/** Best score ever made per scene + task, kept even if the photo is deleted. */
export class Records {
  private best: Record<string, number> = {};
  constructor(private readonly store: platform.KeyValueStore = platform.defaultStore()) {
    try {
      const o = JSON.parse(store.getItem(`${ALBUM_KEY}.best`) ?? store.getItem('asciiforge.glyphotype.album.best') ?? '{}') as Record<string, number>;
      if (o && typeof o === 'object') this.best = o;
    } catch {
      /* start over */
    }
  }
  get(scene: string, task: number): number {
    return this.best[`${scene}:${task}`] ?? 0;
  }
  /** Record a score; true if it beats the old best. */
  offer(scene: string, task: number, score: number): boolean {
    const k = `${scene}:${task}`;
    if (score <= (this.best[k] ?? 0)) return false;
    this.best[k] = score;
    try {
      this.store.setItem(`${ALBUM_KEY}.best`, JSON.stringify(this.best));
    } catch {
      /* not saved */
    }
    return true;
  }
}

export const newId = () => {
  const r = Math.random().toString(36).slice(2, 10);
  return `p${Date.now().toString(36)}${r}`;
};

export const metricList = (parts: Partial<Record<Metric, number>>) => METRICS.filter((m) => parts[m] !== undefined);
