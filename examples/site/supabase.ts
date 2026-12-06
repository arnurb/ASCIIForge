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
    headers: {
      apikey: cfg.supabaseKey,
      authorization: `Bearer ${opts.token ?? cfg.supabaseKey}`,
      'content-type': 'application/json',
    },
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
