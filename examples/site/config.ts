/**
 * Site services, all optional. Values come from build-time env vars (set as
 * GitHub repository variables, see docs/ANALYTICS.md). They are public by
 * design: the Supabase anon key only reaches the checked functions in
 * supabase/schema.sql. With nothing set, analytics is off and the like
 * buttons stay hidden.
 */
export interface SiteConfig {
  /** GoatCounter site code: "asciiforge" for asciiforge.goatcounter.com. */
  goatcounter?: string;
  supabaseUrl?: string;
  supabaseKey?: string;
}

const clean = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

export function readConfig(env: Record<string, unknown>): SiteConfig {
  return {
    goatcounter: clean(env.VITE_GOATCOUNTER),
    supabaseUrl: clean(env.VITE_SUPABASE_URL)?.replace(/\/+$/, ''),
    supabaseKey: clean(env.VITE_SUPABASE_ANON_KEY),
  };
}

export const config: SiteConfig = readConfig(import.meta.env);

export const hasBackend = (c: SiteConfig) => Boolean(c.supabaseUrl && c.supabaseKey);
