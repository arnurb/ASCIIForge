import { type SketchHandle, creditsSummary, formatCredits, hex, sketch } from '../../src';
import { demos } from '../sketches';
import { likes, startAnalytics } from '../site/analytics';
import { likeButton } from '../site/likes';
import { BANNER_COLS, BANNER_ROWS, forgeBanner } from './forge-banner';

startAnalytics('/');
const likeStore = likes();
void likeStore.load();

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Mount a non-interactive sketch, warm it up so the first frame has something on it, and size it to its box. */
function mount(
  parent: HTMLElement,
  cols: number,
  rows: number,
  fontSize: number,
  setup: Parameters<typeof sketch>[1],
  warmup: number,
  clearColor = hex('#000000'),
): SketchHandle {
  const handle = sketch({ cols, rows, fontSize, clearColor, interactive: false, autostart: false }, setup, parent);
  const canvas = handle.renderer.canvas;
  canvas.style.width = '100%';
  canvas.style.height = 'auto';
  canvas.setAttribute('aria-hidden', 'true');
  handle.loop.step(warmup);
  return handle;
}

// Header: the logo's cube and hammer beside the ASCIIFORGE banner, live. Warmed up to just after a strike.
const header = mount(document.getElementById('banner')!, BANNER_COLS, BANNER_ROWS, 16, forgeBanner, 100, hex('#0b0d10'));

const TILE_ROLES = ['Design', 'Testing', 'Review'];

// Tiles: each game runs its own attract mode as a live thumbnail, in its section.
const lists = { games: document.getElementById('games-list')!, tech: document.getElementById('tech-list')! };
const previews = new Map<Element, SketchHandle>();
for (const d of demos) {
  const list = lists[d.section];
  const li = document.createElement('li');
  const a = document.createElement('a');
  a.href = `./examples/play.html?demo=${d.id}`;
  const screen = document.createElement('div');
  screen.className = 'screen';
  const title = document.createElement('h2');
  title.textContent = d.title;
  const blurb = document.createElement('p');
  blurb.textContent = d.blurb;
  a.append(screen, title, blurb);
  li.append(a);
  const actions = document.createElement('div');
  actions.className = 'tile-actions';
  actions.append(tileCredits(d.credits));
  const like = likeButton(likeStore, d.id, d.title);
  if (like) actions.append(like);
  li.append(actions);
  list.append(li);
  // Finer games shrink their font so every tile is the same width.
  const size = d.screen ?? { cols: 80, rows: 45 };
  previews.set(screen, mount(screen, size.cols, size.rows, (8 * 80) / size.cols, d.setup, 240));
}

/** Design, testing and review credits for a tile; the full list is in the tooltip, the pause menu and under the game. */
function tileCredits(credits: (typeof demos)[number]['credits']): HTMLElement {
  const el = document.createElement('p');
  el.className = 'tile-credits';
  const shown = credits.filter((c) => TILE_ROLES.includes(c.role));
  el.textContent = creditsSummary(shown.map((c) => ({ ...c, role: c.role.toLowerCase() })));
  el.title = formatCredits(credits).join('\n');
  return el;
}

// Only animate what is on screen, and nothing at all for reduced motion.
if (!reducedMotion) {
  header.loop.start();
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const loop = previews.get(e.target)?.loop;
      if (e.isIntersecting) loop?.start();
      else loop?.stop();
    }
  });
  for (const el of previews.keys()) seen.observe(el);
}
