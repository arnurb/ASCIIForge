import { type Credits, creditsSummary, formatCredits } from '../../src';
import { likes } from '../site/analytics';
import { likeButton } from '../site/likes';
import { type CommunityEntry, statsId } from './registry';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

/** One credits line for a tile, styled like the built-in games' tiles: "design a, b · code c". */
export const creditsLine = (credits: Credits) => creditsSummary(credits.map((c) => ({ ...c, role: c.role.toLowerCase() })));

/** The playable page of a community game, from a page in examples/ or the site root. */
export const playHref = (id: string, fromRoot = false) => `${fromRoot ? './examples/' : './'}community-play.html?game=${encodeURIComponent(id)}`;

/**
 * Gallery tiles for community games. All text goes in with textContent and the
 * preview is plain text in a <pre>, so a manifest can never inject markup.
 */
export function communityTiles(list: HTMLElement, entries: CommunityEntry[], fromRoot = false): void {
  const store = likes();
  for (const { manifest: m, preview } of entries) {
    const li = el('li', 'community-tile');
    const a = el('a');
    a.href = playHref(m.id, fromRoot);
    const screen = el('div', 'screen');
    const pre = el('pre', 'preview', preview ?? `\n\n   ${m.title}\n\n   by ${m.author}`);
    pre.setAttribute('aria-hidden', 'true');
    screen.append(pre);
    a.append(screen, el('h2', '', m.title), el('p', 'byline', `by ${m.author}`), el('p', '', m.blurb));
    li.append(a);
    const actions = el('div', 'tile-actions');
    const credits = el('p', 'tile-credits', creditsLine(m.credits));
    credits.title = formatCredits(m.credits).join('\n');
    actions.append(credits);
    const like = likeButton(store, statsId(m.id), m.title);
    if (like) actions.append(like);
    li.append(actions);
    list.append(li);
  }
  void store.load();
}
