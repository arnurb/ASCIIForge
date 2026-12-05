import { sketch } from '../src';
import { demos } from './sketches';

const id = new URLSearchParams(location.search).get('demo') ?? 'cube';
const demo = demos.find((d) => d.id === id) ?? demos[0]!;
document.title = `${demo.title} · ASCIIForge`;
document.getElementById('title')!.textContent = `/ ${demo.title}`;

const handle = sketch({ cols: 80, rows: 45, fontSize: 14 }, demo.setup, document.getElementById('stage')!);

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
