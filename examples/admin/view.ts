/** Pure parts of the admin page: parsing the sign-in redirect and drawing ASCII charts. */

export interface Stats {
  items: { item: string; likes: number; plays: number; new_likes: number; avg_seconds: number | null }[];
  daily: { day: string; plays: number; likes: number }[];
  recent: { kind: string; item: string; seconds: number | null; created_at: string }[];
}

export interface Session {
  token: string;
  /** ms since epoch. */
  expiresAt: number;
}

/** Read a Supabase magic-link redirect hash (#access_token=...&expires_in=3600). */
export function parseAuthHash(hash: string, now = Date.now()): Session | { error: string } | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const error = p.get('error_description') ?? p.get('error');
  if (error) return { error: error.replace(/\+/g, ' ') };
  const token = p.get('access_token');
  if (!token) return null;
  const secs = Number(p.get('expires_in') ?? 3600);
  return { token, expiresAt: now + (Number.isFinite(secs) ? secs : 3600) * 1000 };
}

/** "orbkeep" -> "Orbkeep", "glyph-raid" -> "Glyph raid". */
export const itemName = (id: string) => (id.charAt(0).toUpperCase() + id.slice(1)).replace(/-/g, ' ');

export function duration(seconds: number | null | undefined): string {
  if (seconds == null) return '-';
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  return m < 60 ? `${m}m ${String(seconds % 60).padStart(2, '0')}s` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

/** A bar of `#` scaled so `max` fills `width` columns; any non-zero value gets at least one. */
export function bar(value: number, max: number, width: number): string {
  if (value <= 0 || max <= 0) return '';
  return '#'.repeat(Math.max(1, Math.round((value / max) * width)));
}

/** One line per day for the last `days` days, oldest first, empty days included. */
export function dailyChart(daily: Stats['daily'], days: number, today: Date, width = 40): string[] {
  const byDay = new Map(daily.map((d) => [d.day.slice(0, 10), d]));
  const max = Math.max(1, ...daily.map((d) => Number(d.plays)));
  const lines: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
    const key = d.toISOString().slice(0, 10);
    const row = byDay.get(key);
    const plays = Number(row?.plays ?? 0);
    const likes = Number(row?.likes ?? 0);
    lines.push(`${key.slice(5)} ${bar(plays, max, width).padEnd(width)} ${String(plays).padStart(4)}${likes ? `  +${likes} ♥` : ''}`);
  }
  return lines;
}

/** The per-game table as fixed-width text rows. */
export function itemTable(items: Stats['items']): string[] {
  const maxPlays = Math.max(1, ...items.map((i) => Number(i.plays)));
  const head = `${'game / demo'.padEnd(20)} ${'plays'.padStart(6)}  ${''.padEnd(16)} ${'likes'.padStart(6)} ${'new'.padStart(5)} ${'avg play'.padStart(9)}`;
  return [
    head,
    '-'.repeat(head.length),
    ...items.map(
      (i) =>
        `${itemName(i.item).slice(0, 20).padEnd(20)} ${String(i.plays).padStart(6)}  ${bar(Number(i.plays), maxPlays, 16).padEnd(16)} ${String(i.likes).padStart(6)} ${(i.new_likes ? `+${i.new_likes}` : '').padStart(5)} ${duration(i.avg_seconds).padStart(9)}`,
    ),
  ];
}
