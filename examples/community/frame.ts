import { type GamePackage, gameOptions, isGamePackage, sketch } from '../../src';
import { findCommunity } from './registry';
import { type FrameMessage, isSandboxed } from './protocol';

/**
 * Runs one community game inside the sandboxed iframe of community-play.html.
 * Before any game code is loaded it checks that this document really is
 * sandboxed (an opaque origin, inside a frame); opened any other way it
 * refuses, so community code never runs with the site's origin.
 */

const stage = document.getElementById('stage')!;
const send = (m: FrameMessage) => parent.postMessage(m, '*');

function fail(text: string) {
  const p = document.createElement('p');
  p.className = 'frame-error';
  p.textContent = text;
  stage.replaceChildren(p);
  send({ type: 'asciiforge:error', message: text.slice(0, 200) });
}

// Game modules, loaded only on demand (each is its own chunk in the build).
const modules = import.meta.glob<GamePackage>('../../community/*/game.ts', { import: 'default' });

async function run() {
  if (!isSandboxed(self.origin, window !== parent, import.meta.env.DEV)) {
    return fail('Community games only run inside the sandboxed player. Open them from the community page.');
  }
  const id = new URLSearchParams(location.search).get('game');
  const entry = findCommunity(id);
  const load = entry && modules[`../../community/${entry.manifest.id}/game.ts`];
  if (!entry || !load) return fail(`No community game called "${id ?? ''}".`);
  let pkg: unknown;
  try {
    pkg = await load();
  } catch (e) {
    return fail(`The game failed to load: ${(e as Error).message}`);
  }
  if (!isGamePackage(pkg)) return fail('This game does not export defineGame(...) as its default.');
  const handle = sketch({ ...gameOptions(entry.manifest, pkg), fontSize: 14, credits: entry.manifest.credits, splash: true }, pkg.setup, stage);
  handle.g.onExit = () => {
    handle.stop();
    send({ type: 'asciiforge:exit' });
  };
  const c = handle.renderer.canvas;
  send({ type: 'asciiforge:size', width: c.width, height: c.height });
  // Scale the canvas to fill the frame, keeping its shape (pointer input reads the canvas box).
  const fit = () => {
    const scale = Math.min(innerWidth / c.width, innerHeight / c.height);
    c.style.width = `${Math.floor(c.width * scale)}px`;
    c.style.height = `${Math.floor(c.height * scale)}px`;
  };
  fit();
  addEventListener('resize', fit);
  // Keys go to whichever document has focus: take it on load and on any click.
  window.focus();
  addEventListener('pointerdown', () => window.focus());
}

run().catch((e: unknown) => fail(`The game stopped with an error: ${(e as Error).message}`));
