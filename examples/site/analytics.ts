import { type SiteConfig, config, hasBackend } from './config';
import { type Likes as LikesStore, Likes } from './likes';
import { rpc } from './supabase';

/**
 * Page analytics and play events.
 *
 * Visits go to GoatCounter: no cookies, nothing stored in the browser, IPs not
 * kept, so no consent banner is needed. Play events (a game opened, how long
 * it was played) go to Supabase as anonymous counts for the admin page.
 * Both are skipped on localhost, and everything is off when not configured.
 */

interface GoatCounter {
  count(vars: { path: string; title?: string; event?: boolean }): void;
}
declare global {
  interface Window {
    goatcounter?: GoatCounter & { no_onload?: boolean };
  }
}

const local = () => /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(location.hostname);
let queue: { path: string; title?: string; event?: boolean }[] | undefined;

function gc(vars: { path: string; title?: string; event?: boolean }) {
  if (queue) queue.push(vars);
  else window.goatcounter?.count?.(vars);
}

/** Load GoatCounter and count this page view under `path` (a clean name like "/play/pong"). */
export function startAnalytics(path?: string, title?: string, cfg: SiteConfig = config): void {
  if (!cfg.goatcounter || local() || queue || window.goatcounter) return;
  queue = [{ path: path ?? location.pathname, title: title ?? document.title }];
  window.goatcounter = { no_onload: true } as Window['goatcounter'];
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://gc.zgo.at/count.js';
  s.dataset.goatcounter = `https://${encodeURIComponent(cfg.goatcounter)}.goatcounter.com/count`;
  s.onload = () => {
    const q = queue ?? [];
    queue = undefined;
    for (const v of q) gc(v);
  };
  document.head.append(s);
}

/** A named event in GoatCounter (shows in its dashboard next to pages). */
export function countEvent(name: string, title?: string): void {
  if (local()) return;
  gc({ path: name, title, event: true });
}

/**
 * Track one play of a game: a 'play' event now, and a 'session' event with the
 * seconds played when the page is hidden or closed (sent once, with keepalive
 * so it survives the page going away).
 */
export function trackPlay(item: string, cfg: SiteConfig = config): void {
  countEvent(`play-${item}`);
  if (!hasBackend(cfg) || local()) return;
  const started = performance.now();
  void rpc(cfg, 'log_event', { p_kind: 'play', p_item: item }).catch(() => {});
  let sent = false;
  const end = () => {
    if (sent) return;
    sent = true;
    const seconds = Math.round((performance.now() - started) / 1000);
    void rpc(cfg, 'log_event', { p_kind: 'session', p_item: item, p_seconds: seconds }, { keepalive: true }).catch(() => {});
  };
  addEventListener('pagehide', end);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') end();
  });
}

let shared: LikesStore | undefined;
/** The page's like store, created on first use. */
export function likes(): LikesStore {
  shared ??= new Likes(config, localStorage);
  return shared;
}
