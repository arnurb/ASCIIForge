import { type SketchHandle, hex, sketch } from '../../src';
import { demos } from '../sketches';
import { BANNER_COLS, BANNER_ROWS, forgeBanner } from './forge-banner';
import { EDITOR_COLS, EDITOR_ROWS, editor } from '../editor/editor';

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

// Header: the ASCIIFORGE banner, live.
const header = mount(document.getElementById('banner')!, BANNER_COLS, BANNER_ROWS, 16, forgeBanner, 150, hex('#0b0d10'));

// Tiles: each game runs its own attract mode as a live thumbnail.
const list = document.getElementById('demos')!;
const previews = new Map<Element, SketchHandle>();
for (const d of demos) {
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
  list.append(li);
  previews.set(screen, mount(screen, 80, 45, 8, d.setup, 240));
}

// Tools: the editor, previewed by its own start screen.
const tools = document.getElementById('tools')!;
for (const t of [
  {
    href: './examples/editor.html',
    title: 'Editor',
    blurb: 'Paint Runestead and Orbkeep maps and Wickrun levels, draw glyph sprites and building art, save them in your browser and play test them in the games.',
    setup: editor,
    cols: EDITOR_COLS,
    rows: EDITOR_ROWS,
  },
]) {
  const li = document.createElement('li');
  const a = document.createElement('a');
  a.href = t.href;
  const screen = document.createElement('div');
  screen.className = 'screen';
  const title = document.createElement('h2');
  title.textContent = t.title;
  const blurb = document.createElement('p');
  blurb.textContent = t.blurb;
  a.append(screen, title, blurb);
  li.append(a);
  tools.append(li);
  previews.set(screen, mount(screen, t.cols, t.rows, 8, t.setup, 600));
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
