import type { SiteConfig } from './config';

export type Fetch = typeof fetch;

/** Error from a Supabase call, with the HTTP status (401/403 = not signed in or not an admin). */
export class BackendError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * Headers for a Supabase request. The key always goes in `apikey`. New
 * publishable keys (sb_publishable_...) are not JWTs and must not be sent as
 * a Bearer token; legacy anon keys are JWTs and may be. A signed-in user's
 * access token goes in Authorization either way.
 */
export function authHeaders(key: string, token?: string): Record<string, string> {
  const h: Record<string, string> = { apikey: key, 'content-type': 'application/json' };
  const bearer = token ?? (key.startsWith('sb_') ? undefined : key);
  if (bearer) h.authorization = `Bearer ${bearer}`;
  return h;
}

/**
 * Call one Postgres function through Supabase's REST API. No SDK: the site
 * only needs rpc and the magic-link sign in, so plain fetch keeps it tiny.
 */
export async function rpc<T>(
  cfg: SiteConfig,
  name: string,
  args: Record<string, unknown> = {},
  opts: { token?: string; keepalive?: boolean; fetch?: Fetch } = {},
): Promise<T> {
  if (!cfg.supabaseUrl || !cfg.supabaseKey) throw new BackendError('no backend configured', 0);
  const res = await (opts.fetch ?? fetch)(`${cfg.supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    keepalive: opts.keepalive,
    headers: authHeaders(cfg.supabaseKey, opts.token),
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      msg = (JSON.parse(text) as { message?: string }).message ?? text;
    } catch {
      /* not json */
    }
    throw new BackendError(msg || res.statusText, res.status);
  }
  return (text ? JSON.parse(text) : null) as T;
}
