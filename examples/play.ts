import { Library, creditsSummary, sketch } from '../src';
import { likes, startAnalytics, trackPlay } from './site/analytics';
import { likeButton } from './site/likes';
import { demos } from './sketches';

/** Old ids that games were renamed from, so shared links keep working. */
const RENAMED: Record<string, string> = { glyphotype: 'shutterbyte' };
const asked = new URLSearchParams(location.search).get('demo') ?? 'cube';
const id = RENAMED[asked] ?? asked;
const demo = demos.find((d) => d.id === id) ?? demos[0]!;
document.title = `${demo.title} · ASCIIForge`;
document.getElementById('title')!.textContent = `/ ${demo.title}`;
startAnalytics(`/play/${demo.id}`, demo.title);
trackPlay(demo.id);
const like = likeButton(likes(), demo.id, demo.title);
if (like) {
  document.getElementById('like-slot')!.append(like);
  void likes().load();
}

// ?map=<name> plays a map saved in the editor; ?art=1 uses building art saved there too.
const params = new URLSearchParams(location.search);
const lib = new Library();
const mapName = params.get('map');
const map = mapName && demo.mapKind ? lib.load<{ rows: string[] }>(demo.mapKind, mapName)?.rows : undefined;
let art: Record<string, string[]> | undefined;
if (params.get('art') === '1') {
  art = {};
  for (const e of lib.list('runestead-art')) art[e.name] = lib.load<{ rows: string[] }>('runestead-art', e.name)?.rows ?? [];
}
if (mapName) document.getElementById('title')!.textContent = `/ ${demo.title} / ${map ? mapName : `map "${mapName}" not found`}`;
const setup = demo.load && (map || art) ? demo.load(map, art) : demo.setup;
// ?splash=0 skips the 'Made with ASCIIForge' intro (for screenshots and smoke tests).
const size = demo.screen ?? { cols: 80, rows: 45, fontSize: 14 };
const handle = sketch({ ...size, credits: demo.credits, splash: params.get('splash') !== '0' }, setup, document.getElementById('stage')!);
// Who made it, under the game (also in the pause menu's Credits screen).
document.getElementById('credits')!.textContent = creditsSummary(demo.credits, '  ·  ');
// For smoke tests and debugging from the console.
(window as unknown as { forge: typeof handle }).forge = handle;
// "Exit game" in a pause menu goes back to the landing page.
handle.g.onExit = () => {
  handle.stop();
  location.href = new URL('../', location.href).href;
};

// Minimal profiler overlay: frame rate, step and render time, cells redrawn.
const stats = document.getElementById('stats')!;
let frames = 0;
let last = performance.now();
const tick = () => {
  frames++;
  const now = performance.now();
  if (now - last >= 500) {
    const fps = (frames * 1000) / (now - last);
    const s = handle.loop.stats;
    stats.textContent = `${fps.toFixed(0)} fps  update ${s.updateMs.toFixed(2)} ms  draw+present ${s.renderMs.toFixed(2)} ms  dirty ${handle.renderer.lastDirtyCount}/${handle.g.buffer.size} cells`;
    frames = 0;
    last = now;
  }
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);
