import { LocalHub, platform, type SignalHub, SupabaseHub } from '../../../src';
import { config, hasBackend } from '../../site/config';
import type { DuelAction } from './rules';

/**
 * Where online matches meet. On the published site, Supabase Realtime (the
 * same project as likes); without one, or with ?net=local, tabs of one
 * browser find each other, which is enough to try it out on one machine.
 */
export function pickHub(): SignalHub {
  const local = typeof location !== 'undefined' && new URLSearchParams(location.search).get('net') === 'local';
  if (!local && hasBackend(config)) return new SupabaseHub({ url: config.supabaseUrl!, key: config.supabaseKey! });
  return new LocalHub();
}

/** The invite link for a code: opens the game and joins straight away. */
export function inviteLink(code: string): string {
  if (typeof location === 'undefined') return `?demo=typecast&join=${code}`;
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('demo', 'typecast');
  u.searchParams.set('join', code);
  const net = new URLSearchParams(location.search).get('net');
  if (net) u.searchParams.set('net', net);
  return u.href;
}

/** A code from the page URL (?join=K7QX2M), if the player came from an invite. */
export function joinFromUrl(): string | undefined {
  if (typeof location === 'undefined') return undefined;
  return new URLSearchParams(location.search).get('join') ?? undefined;
}

/** An online match in progress, kept so a reload or a crash can pick it up again. */
export interface SavedMatch {
  code: string;
  role: 'host' | 'guest';
  peerId: string;
  name: string;
  seed?: number;
  oppName?: string;
  entries: DuelAction[];
  over: boolean;
  at: number;
}

const MATCH_KEY = 'typecast:match';
const NAME_KEY = 'typecast:name';
/** A saved match older than this is not offered again. */
const RESUME_MS = 3 * 60 * 60 * 1000;

export function loadMatch(): SavedMatch | undefined {
  try {
    const m = JSON.parse(platform.defaultStore().getItem(MATCH_KEY) ?? 'null') as SavedMatch | null;
    if (!m || m.over || Date.now() - m.at > RESUME_MS) return undefined;
    return m;
  } catch {
    return undefined;
  }
}

export function saveMatch(m: SavedMatch): void {
  try {
    platform.defaultStore().setItem(MATCH_KEY, JSON.stringify({ ...m, at: Date.now() }));
  } catch {
    /* storage full or blocked: resuming just will not be offered */
  }
}

export function forgetMatch(): void {
  platform.defaultStore().removeItem(MATCH_KEY);
}

export function loadName(): string {
  return platform.defaultStore().getItem(NAME_KEY) ?? '';
}

export function saveName(name: string): void {
  platform.defaultStore().setItem(NAME_KEY, name);
}

/** Names are printed on the souvenir: printable ASCII, 10 characters. */
export function cleanName(typed: string): string {
  return typed.replace(/[^\x20-\x7e]/g, '').trim().slice(0, 10);
}
