import type { Snapshot } from '../../src';
import { type SiteConfig, hasBackend } from './config';
import { type Fetch, rpc } from './supabase';

/**
 * The shared ShutterByte gallery in Supabase (see supabase/schema.sql). Photos
 * go up as text snapshots and wait for an admin to approve them; only
 * approved photos are listed and voted on.
 */

export interface GalleryPhoto {
  id: string;
  created_at: string;
  author: string;
  scene: string;
  title: string;
  score: number;
  parts: Record<string, number>;
  cols: number;
  rows: number;
  glyphs: string;
  colors: string;
  rating: number;
  votes: number;
  status?: string;
}

export type GallerySort = 'rating' | 'new' | 'score';

export const snapOf = (p: Pick<GalleryPhoto, 'cols' | 'rows' | 'glyphs' | 'colors'>): Snapshot => ({ cols: p.cols, rows: p.rows, glyphs: p.glyphs, colors: p.colors });

/** Names may only use letters, digits, space and _ . - (checked again by the database). */
export const cleanName = (s: string) => s.replace(/[^A-Za-z0-9 _.-]/g, '').trim().slice(0, 24);
export const cleanTitle = (s: string) => s.replace(/[^A-Za-z0-9 ,.'!?&-]/g, '').trim().slice(0, 48) || 'Untitled';
/** Glyphs the gallery accepts: printable ASCII only. */
export const asciiGlyphs = (s: string) => s.replace(/[^ -~]/g, '.');

export interface Submission {
  author: string;
  scene: string;
  title: string;
  score: number;
  parts: Record<string, number>;
  snap: Snapshot;
}

export class PhotoGallery {
  constructor(
    private readonly cfg: SiteConfig,
    private readonly fetchFn?: Fetch,
  ) {}

  get enabled(): boolean {
    return hasBackend(this.cfg);
  }

  /** Send a photo for review. Returns its gallery id. */
  submit(s: Submission): Promise<string> {
    return rpc<string>(
      this.cfg,
      'submit_photo',
      {
        p_author: cleanName(s.author),
        p_scene: s.scene,
        p_title: cleanTitle(s.title),
        p_score: Math.max(0, Math.min(100, Math.round(s.score))),
        p_parts: s.parts,
        p_cols: s.snap.cols,
        p_rows: s.snap.rows,
        p_glyphs: asciiGlyphs(s.snap.glyphs),
        p_colors: s.snap.colors,
      },
      { fetch: this.fetchFn },
    );
  }

  list(sort: GallerySort = 'rating', limit = 24, offset = 0): Promise<GalleryPhoto[]> {
    return rpc<GalleryPhoto[]>(this.cfg, 'gallery_photos', { p_sort: sort, p_limit: limit, p_offset: offset }, { fetch: this.fetchFn });
  }

  status(ids: string[]): Promise<{ id: string; status: string; rating: number; votes: number }[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return rpc(this.cfg, 'photo_status', { p_ids: ids.slice(0, 60) }, { fetch: this.fetchFn });
  }

  vote(winner: string, loser: string, voter: string): Promise<{ winner: number; loser: number }[]> {
    return rpc(this.cfg, 'vote_photos', { p_winner: winner, p_loser: loser, p_voter: voter }, { fetch: this.fetchFn });
  }

  /** Admin only: photos in one review state. */
  review(token: string, status = 'pending'): Promise<GalleryPhoto[]> {
    return rpc<GalleryPhoto[]>(this.cfg, 'admin_photos', { p_status: status }, { token, fetch: this.fetchFn });
  }

  /** Admin only: approve, reject or delete. */
  decide(token: string, id: string, status: 'approved' | 'rejected' | 'pending' | 'delete'): Promise<void> {
    return rpc<void>(this.cfg, 'admin_review_photo', { p_id: id, p_status: status }, { token, fetch: this.fetchFn });
  }
}

const VOTER = 'asciiforge.voter';

/** A random id per browser so each pair counts once; made on the first vote. */
export function voterId(store: { getItem(k: string): string | null; setItem(k: string, v: string): void }): string {
  let id = store.getItem(VOTER);
  if (!id) {
    id = crypto.randomUUID();
    store.setItem(VOTER, id);
  }
  return id;
}
