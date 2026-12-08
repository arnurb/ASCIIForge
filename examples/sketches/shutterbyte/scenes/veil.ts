import { fbm1, fbm2, hash3, noise1, ridge1, sdBox, sdCapsule, sdEllipse, sdTaper, sdTriangle, smoothUnion } from '../../../../src';
import { type Frame, G, hexc, mix, PlaneLayer, type RGB, RidgeLayer, ramp, SkyLayer, smoothstep, SprinkleLayer, type Thing, ThingLayer } from '../lens';
import { type Built, mirrorFrame, pines, type SceneDef, star, starGlyph } from '../scene';

/**
 * Veil: a frozen tundra lake under the aurora. Green and rose curtains ripple
 * across the stars and in the ice, a cabin glows at the tree line, and a wolf
 * on a boulder lifts its head to howl.
 */

const SKY: [number, RGB][] = [
  [-0.05, hexc('#14283a')],
  [0.0, hexc('#1a3040')],
  [0.1, hexc('#0e1c2e')],
  [0.4, hexc('#060c1a')],
  [1.0, hexc('#02040a')],
];

export const AURORA = 1;
export const WOLF = 2;
export const CABIN = 3;

function build(seed: number, w: number, h: number): Built {
  const reflection = mirrorFrame(w, h);
  /** Aurora brightness and hue at a view direction: hanging curtains that fold and drift. */
  const aurora = (a: number, v: number, t: number): [number, number] => {
    const fold = Math.sin(a * 5 + t * 0.15 + noise1(a * 2 + t * 0.05, seed) * 4) * 0.07 + noise1(a * 1.3 - t * 0.03, seed + 1) * 0.16 + noise1(a * 14, seed + 6) * 0.03;
    const baseV = 0.14 + fold;
    const above = v - baseV;
    if (above < -0.01) return [0, 0];
    const rays = 0.3 + 0.7 * noise1(a * 90 + Math.sin(t * 0.3 + a * 3) * 2, seed + 2) ** 2;
    const curtain = smoothstep(0.35, 0.8, noise1(a * 3.2 + t * 0.04, seed + 3));
    const height = 0.22 + 0.16 * noise1(a * 2 + 7, seed + 4);
    const k = smoothstep(-0.01, 0.05, above) * (1 - smoothstep(height * 0.2, height, above)) * rays * (0.1 + 0.9 * curtain);
    return [k, smoothstep(0.06, height * 0.9, above)];
  };
  const auroraColor = (hue: number): RGB => mix(mix(hexc('#3cff9a'), hexc('#30d0c0'), smoothstep(0.1, 0.4, hue)), hexc('#d050c0'), smoothstep(0.5, 0.95, hue));

  const sky = new SkyLayer((a, v, t, i, f) => {
    let c = ramp(SKY, v);
    const s = star(a, v, f.da, f.dv, 0.03, seed);
    const [k, hue] = aurora(a, v, t);
    if (k > 0) {
      const ac = auroraColor(hue);
      c = mix(c, ac, Math.min(0.7, k * 0.75));
      if (k > 0.3 && v > 0 && hash3(Math.floor(a * 400), Math.floor(v * 200), 3) < 0.4 + k * 0.5) {
        f.glyph[i] = G(k > 0.6 ? '|' : k > 0.4 ? '!' : ':');
        f.setFg(i, mix(ac, [1.3, 1.4, 1.3], 0.25), 0.8 + k * 0.6);
      }
    }
    if (s > 0 && f.glyph[i] === 32) {
      f.glyph[i] = starGlyph(s, 0);
      f.setFg(i, [0.85, 0.9, 1], s);
      if (s > 0.85) f.light[i] = 1;
    }
    f.setBg(i, c);
  });

  const auroraThing: Thing = {
    id: AURORA,
    name: 'aurora',
    depth: Infinity,
    at: () => [0, 0.3],
    bounds: [-0.6, -0.15, 0.6, 0.2],
    // The curtains are painted by the sky; this marks where they are brightest for scoring.
    sdf: (x, y, t) => {
      const [k] = aurora(x, y + 0.3, t);
      return 0.3 - k;
    },
    paint: () => undefined,
    rim: [0, 0, 0],
    reflects: false,
  };
  // Draws nothing itself: mark aurora cells for scoring without changing them.
  const auroraMark = {
    depth: 5e8,
    reflects: false,
    draw(f: Frame, c: { t: number; mirror: boolean }) {
      if (c.mirror) return;
      for (let i = 0; i < f.size; i++) {
        if (f.v[i]! < 0) continue;
        const [k] = aurora(f.a[i]!, f.v[i]!, c.t);
        if (k > 0.3) f.id[i] = AURORA;
      }
      // A box around the brightest band in view.
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (let i = 0; i < f.size; i++) {
        if (f.id[i] !== AURORA) continue;
        const x = i % f.w;
        const y = (i - x) / f.w;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + 1);
      }
      if (x1 > x0) f.boxes.set(AURORA, { x0, y0, x1, y1 });
    },
  };

  const mountains = new RidgeLayer(3200, {
    height: (x) => 60 + 380 * ridge1(x / 1300 + seed * 0.3, seed + 4, 5),
    body: (x, y, below, slope) => mix(hexc('#2a3448'), hexc('#a0b8c8'), smoothstep(200, 330, y + noise1(x / 50, seed) * 50) * (slope < 0 ? 0.5 : 0.9)).map((k) => k * (1 - Math.min(0.3, below / 900))) as RGB,
    rim: hexc('#a0ffd0'),
    texture: (x, y, below, fine) => (below > 10 && hash3(Math.floor(x / fine), Math.floor(y / fine), 7) < 0.06 ? G('.') : 32),
    haze: [hexc('#123040'), 0.3],
  });

  const forest = new RidgeLayer(240, {
    height: (x) => 3 + 8 * fbm1(x / 120, seed + 5) + pines(seed + 2, 3.5, 15, x),
    body: () => hexc('#081414'),
    rim: hexc('#3a9a80'),
    texture: (x, y, below, fine) => (below < 6 && hash3(Math.floor(x / fine), Math.floor(y / fine), 9) < 0.25 ? G('^') : 32),
    ink: () => hexc('#1a3a34'),
  });

  const ice = new PlaneLayer(
    {
      near: 3.5,
      far: 235,
      depth: 236,
      mirror: { tint: hexc('#1a3040'), amount: 0.3, ripple: 0.15 },
      paint: (x, z, fine, i, f, t, m) => {
        const r = m!;
        const crack = noise1(x * 0.8 + z * 0.3, seed + 8) > 0.9 && hash3(Math.floor(x * 4), Math.floor(z * 2), 1) < 0.5;
        const bg = mix(r.bg, hexc('#16242e'), 0.4).map((c) => c * 0.8) as RGB;
        f.setBg(i, bg);
        if (r.glyph !== 32 && (r.glyph === G('|') || r.glyph === G('!') || r.glyph === G(':'))) {
          f.glyph[i] = r.glyph;
          f.setFg(i, r.fg, 0.6);
        } else if (crack && fine < 6) {
          f.glyph[i] = G(hash3(Math.floor(x * 2), Math.floor(z), 3) < 0.5 ? '/' : '-');
          f.setFg(i, hexc('#6a8aa0'));
        } else if (hash3(Math.floor(x / (z * f.da)), Math.floor(z / fine), 4) < 0.03) {
          f.glyph[i] = G('.');
          f.setFg(i, [0.8, 0.9, 1]);
        }
        void t;
      },
    },
    reflection,
  );

  const snow = new PlaneLayer({
    near: 0.5,
    far: 3.5,
    depth: 3.5,
    paint: (x, z, fine, i, f) => {
      const n = fbm2(x * 0.4, z * 0.4, seed + 3, 3);
      f.setBg(i, mix(hexc('#2a3a4a'), hexc('#4a5a6e'), n));
      const hsh = hash3(Math.floor(x / (z * f.da)), Math.floor(z / fine), 11);
      if (hsh < 0.06) {
        f.glyph[i] = G(hsh < 0.015 ? '*' : '.');
        f.setFg(i, [0.9, 1, 1.1]);
        if (hsh < 0.008) f.light[i] = 1;
      }
    },
  });

  const cabinX = -30;
  const cabin: Thing = {
    id: CABIN,
    name: 'cabin',
    depth: 200,
    at: () => [cabinX, 2.5],
    bounds: [-4, -0.2, 4, 7],
    sdf: (x, y) => Math.min(sdBox(x, y - 1.5, 3.2, 1.5), sdTriangle(x, y, -4, 2.9, 4, 2.9, 0, 6), sdBox(x - 2, y - 5, 0.35, 1.2)),
    paint: (x, y, _in, _fine, i, f) => {
      if (y > 2.95) {
        f.setBg(i, hexc('#c8d8e8').map((k) => k * 0.6) as RGB);
        f.glyph[i] = G(x < 0 ? '/' : '\\');
        f.setFg(i, hexc('#e0f0ff'));
        return;
      }
      const win = (Math.abs(x + 1.4) < 0.7 || Math.abs(x - 1.4) < 0.7) && Math.abs(y - 1.6) < 0.55;
      if (win) {
        f.setBg(i, [1.4, 0.9, 0.4]);
        f.glyph[i] = G('#');
        f.setFg(i, [1.8, 1.3, 0.6]);
        f.light[i] = 1;
        return;
      }
      f.setBg(i, hexc('#2a1c18'));
      f.glyph[i] = G('=');
      f.setFg(i, hexc('#3a2a20'));
    },
    rim: hexc('#e0f0ff'),
    edge: hexc('#2a2a30'),
  };
  const smoke = new SprinkleLayer(199.5, (x, y, i, f, t) => {
    const dy = y - 6;
    if (dy < 0 || dy > 26) return false;
    const cx = cabinX + 2 + dy * 0.2 + Math.sin(dy * 0.3 - t * 0.5) * 0.8 * (dy / 12);
    const k = (1 - Math.abs(x - cx) / (0.5 + dy * 0.1)) * (1 - dy / 26);
    if (k <= 0) return false;
    f.mixBg(i, hexc('#6a7a8a'), Math.min(0.45, k * 0.5));
    if (k > 0.35) {
      f.glyph[i] = G('~');
      f.setFg(i, hexc('#a0b0c0'));
    }
    return true;
  }, true);

  const howl = (t: number) => {
    const p = t % 16;
    return p > 9 && p < 14 ? Math.min(1, (p - 9) * 2, (14 - p) * 2) : 0;
  };
  const rockX = 14;
  const rock: Thing = {
    id: 0,
    name: 'boulder',
    depth: 36,
    at: () => [rockX, 0],
    bounds: [-3, 0, 3, 2.4],
    sdf: (x, y) => Math.max(sdEllipse(x, y - 0.6, 2.8, 1.6), -y),
    paint: (x, y, _in, fine, i, f) => {
      const snowy = y > 1.6;
      f.setBg(i, snowy ? hexc('#6a7a8e') : hexc('#1e2430'));
      f.glyph[i] = snowy ? 32 : hash3(Math.floor(x / fine * 2), Math.floor(y / fine), 3) < 0.2 ? G('%') : 32;
      f.setFg(i, hexc('#3a4250'));
    },
    rim: hexc('#c0f0e0'),
    edge: hexc('#1e2430'),
  };
  const wolf: Thing = {
    id: WOLF,
    name: 'wolf',
    depth: 35.8,
    at: () => [rockX - 0.3, 2.1],
    bounds: [-1.3, 0, 1.4, 2],
    sdf: (x, y, t) => {
      const up = howl(t);
      const body = sdEllipse(x + 0.1, y - 0.75, 0.55, 0.28);
      const chest = sdEllipse(x - 0.4, y - 0.85, 0.3, 0.35);
      const hx = 0.65 - up * 0.1;
      const hy = 1.25 + up * 0.35;
      const neck = sdTaper(x, y, 0.35, 0.95, hx, hy, 0.2, 0.13);
      const head = sdEllipse(x - hx, y - hy, 0.2, 0.15);
      const snout = sdTaper(x, y, hx + 0.08, hy + up * 0.05, hx + 0.38 - up * 0.08, hy + 0.04 + up * 0.32, 0.08, 0.04);
      const ears = sdTriangle(x, y, hx - 0.12, hy + 0.08, hx + 0.02, hy + 0.08, hx - 0.1, hy + 0.34);
      const legs = Math.min(sdCapsule(x, y, -0.35, 0.6, -0.4, 0, 0.06), sdCapsule(x, y, -0.2, 0.6, -0.2, 0, 0.06), sdCapsule(x, y, 0.35, 0.6, 0.3, 0, 0.06), sdCapsule(x, y, 0.5, 0.6, 0.5, 0, 0.06));
      const tail = sdTaper(x, y, -0.55, 0.85, -1.15, 0.45, 0.1, 0.12);
      return Math.min(smoothUnion(smoothUnion(body, chest, 0.15), neck, 0.1), head, snout, ears, legs, tail);
    },
    paint: (x, y, _in, _fine, i, f) => {
      f.setBg(i, mix(hexc('#3a4048'), hexc('#8a98a8'), smoothstep(0.6, 1.3, y)));
      f.glyph[i] = hash3(Math.floor(x * 8), Math.floor(y * 8), 4) < 0.25 ? G(',') : 32;
      f.setFg(i, hexc('#c8d0d8'));
    },
    rim: hexc('#c0ffe0'),
    edge: hexc('#2a3038'),
    tiny: 'n',
    moment: howl,
  };

  const things = [cabin, rock, wolf];
  return {
    scene: { layers: [sky, auroraMark, mountains, forest, ice, snow, smoke, ...things.map((th) => new ThingLayer(th.depth, [th]))], reflection, things },
    cam: { x: 0, h: 2.4, yaw: -0.1, pitch: 0.12, zoom: 1, roll: 0, focus: 200, ev: 0.4 },
    limits: { x: [-30, 30], yaw: [-1, 1], pitch: [-0.2, 0.6], zoom: [1, 6], focus: [1.5, 4000] },
    key: 0.15,
    subjects: [auroraThing, wolf, cabin],
  };
}

export const veil: SceneDef = {
  id: 'veil',
  name: 'Veil',
  mood: 'frozen lake under the aurora',
  seed: 31,
  build,
  assignments: [
    { title: 'Curtains of light', brief: 'The aurora over the cabin, doubled in the ice. Keep the horizon low and level.', subject: AURORA, fill: [0.08, 0.45], weights: { horizon: 2, exposure: 1.5, depth: 1.5, focus: 0, thirds: 0.5 }, with: [CABIN] },
    { title: 'The howl', brief: 'The wolf on its boulder with its head thrown back.', subject: WOLF, fill: [0.01, 0.1], weights: { moment: 2.5, focus: 2, thirds: 1 } },
    { title: 'Lit window', brief: 'The cabin at the tree line, sharp, the aurora behind it.', subject: CABIN, fill: [0.002, 0.03], weights: { focus: 2, thirds: 1.5, balance: 1 }, with: [AURORA] },
  ],
};
