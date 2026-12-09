import { type SketchHandle, bufferToSvg, hex, sketch } from '../../src';
import { DESIGNS } from './marks';
import { bannerScene, bannerSize, iconBuffer, splashScene } from './scenes';

const params = new URLSearchParams(location.search);
const capture = params.has('capture');
const only = params.get('design');
const root = document.getElementById('designs')!;
const handles: Record<string, SketchHandle> = {};

function mount(parent: HTMLElement, cols: number, rows: number, setup: Parameters<typeof sketch>[1], key: string): void {
  const h = sketch({ cols, rows, fontSize: 16, clearColor: hex('#0b0d10'), interactive: false, autostart: !capture }, setup, parent);
  h.renderer.canvas.style.width = '100%';
  h.renderer.canvas.style.height = 'auto';
  handles[key] = h;
  h.loop.step(1);
}

for (const d of DESIGNS) {
  if (only && d.id !== only) continue;
  const s = document.createElement('section');
  s.innerHTML = `<h2>${d.name}</h2><p>${d.blurb}</p><div class="row"><div><div class="label">Landing header</div><div class="screen" id="b-${d.id}"></div><div class="label" style="margin-top:14px">Favicon</div><div class="icons" id="i-${d.id}"></div></div><div><div class="label">Game intro (made with)</div><div class="screen" id="s-${d.id}"></div></div></div>`;
  root.append(s);
  const b = bannerSize(d);
  mount(document.getElementById(`b-${d.id}`)!, b.cols, b.rows, bannerScene(d), `banner-${d.id}`);
  mount(document.getElementById(`s-${d.id}`)!, 112, 44, splashScene(d), `splash-${d.id}`);
  const svg = bufferToSvg(iconBuffer(d), { cell: 6, background: '#0b0d10', radius: 22 });
  const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  for (const px of [16, 32, 64, 128]) {
    const img = document.createElement('img');
    img.src = url;
    img.width = px;
    img.height = px;
    img.alt = `${d.name} favicon ${px}px`;
    document.getElementById(`i-${d.id}`)!.append(img);
  }
}

(window as unknown as { __brand: unknown }).__brand = handles;
