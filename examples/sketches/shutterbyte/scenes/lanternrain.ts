import { fbm2, hash3, noise1, sdBox, sdCapsule, sdCircle, sdEllipse, sdTaper } from '../../../../src';
import { type Frame, G, hexc, mix, PlaneLayer, type RGB, RidgeLayer, ramp, SkyLayer, smoothstep, SprinkleLayer, type Thing, ThingLayer } from '../lens';
import { type Built, mirrorFrame, type SceneDef } from '../scene';

/**
 * Lanternrain: a city street at night in the rain. Towers of lit windows
 * stack into the haze, neon signs buzz and flicker, the wet road mirrors
 * everything, a tram slides through, and someone under a red umbrella
 * crosses the street.
 */

const SKY: [number, RGB][] = [
  [-0.05, hexc('#3a2440')],
  [0.0, hexc('#4a2a48')],
  [0.08, hexc('#2a1a3a')],
  [0.3, hexc('#140e24')],
  [1.0, hexc('#080610')],
];

export const TRAM = 1;
export const WALKER = 2;
export const SIGN = 3;

/** Blocky skyline: towers of hashed widths and heights. */
function towers(seed: number, unit: number, minH: number, maxH: number) {
  return (x: number) => {
    const k = Math.floor(x / unit);
    const h = hash3(k, seed, 1);
    if (h < 0.12) return minH * 0.4;
    const top = minH + (maxH - minH) * h ** 1.6;
    // Some towers get a stepped crown or a spire.
    const f = x / unit - k;
    const crown = hash3(k, seed, 2) < 0.3 && f > 0.35 && f < 0.65 ? top * 0.08 : 0;
    const spire = hash3(k, seed, 3) < 0.12 && Math.abs(f - 0.5) < 0.04 ? top * 0.25 : 0;
    return top + crown + spire;
  };
}

function windows(seed: number, unit: number, wx: number, wy: number, density: number) {
  return (x: number, y: number) => {
    if (y < 1) return false;
    const cx = Math.floor(x / wx);
    const cy = Math.floor(y / wy);
    const fx = x / wx - cx;
    const fy = y / wy - cy;
    if (fx < 0.2 || fx > 0.75 || fy < 0.25 || fy > 0.75) return false;
    return hash3(cx, cy, seed + Math.floor(x / unit)) < density;
  };
}

function build(seed: number, w: number, h: number): Built {
  const reflection = mirrorFrame(w, h);
  const sky = new SkyLayer((a, v, t, i, f) => {
    let c = ramp(SKY, v);
    // Low clouds lit orange by the city from below.
    const n = fbm2(a * 2 + t * 0.01, v * 7, seed, 4);
    c = mix(c, hexc('#6a3a4a'), Math.max(0, n - 0.4) * 1.2 * (1 - smoothstep(0.1, 0.5, v)));
    f.setBg(i, c);
  });

  const layer = (d: number, unit: number, lo: number, hi: number, body: string, lit: string, haze: number, k: number) =>
    new RidgeLayer(d, {
      height: towers(seed + k, unit, lo, hi),
      body: (_x, _y, below) => hexc(body).map((c) => c * (1 - Math.min(0.3, below / (hi * 3)))) as RGB,
      rim: mix(hexc(lit), hexc(body), 0.5),
      lit: windows(seed + k * 7, unit, unit / 8, unit / 5, 0.32),
      litColor: hexc(lit),
      texture: (x, y, _b, fine) => (hash3(Math.floor(x / fine), Math.floor(y / fine), k) < 0.04 ? G('.') : 32),
      haze: [hexc('#4a2a48'), haze],
    });
  const far = layer(1400, 40, 60, 220, '#1a1428', '#e8b070', 0.45, 1);
  const mid = layer(420, 22, 20, 90, '#140e1e', '#ffd08a', 0.22, 2);

  // Near buildings on both sides of the street with shop fronts.
  const nearWalls = new RidgeLayer(32, {
    height: (x) => (x < -14 ? 40 : x > 16 ? 40 : -10),
    body: (x, y) => mix(hexc('#1a1620'), hexc('#2a2028'), smoothstep(0, 4, y)).map((c) => c * (Math.abs(x) > 18 ? 0.8 : 1)) as RGB,
    rim: hexc('#6a4a60'),
    lit: (x, y) => y > 4 && windows(seed + 99, 6, 1.6, 2.6, 0.45)(x, y),
    litColor: hexc('#ffc080'),
    texture: (x, y, _b, fine) => (y < 3.2 && y > 0.3 && Math.abs(Math.sin(x * 1.6)) < 0.25 ? G('|') : hash3(Math.floor(x / fine), Math.floor(y / fine), 5) < 0.03 ? G(':') : 32),
    ink: () => hexc('#4a3a48'),
  });

  // The wet road: reflections smeared down by the rain.
  const road = new PlaneLayer(
    {
      near: 1,
      far: 2000,
      depth: 2000,
      mirror: { tint: hexc('#1a1424'), amount: 0.4, ripple: 0.5 },
      paint: (x, z, fine, i, f, t, m) => {
        const r = m!;
        const wet = 0.65 + 0.2 * noise1(x * 0.5 + z * 0.3, 4);
        const bg = mix(r.bg, hexc('#141018'), 0.4).map((c) => c * wet) as RGB;
        f.setBg(i, bg);
        if (r.glyph !== 32 && hash3(i, Math.floor(t * 6), 2) < 0.7) {
          f.glyph[i] = r.glyph === G("'") || r.glyph === G('.') || r.glyph === G('#') ? G('|') : r.glyph;
          f.setFg(i, r.fg, 0.7);
          if (r.fg[0] + r.fg[1] > 1.4) f.light[i] = 1;
        } else if (Math.abs(x) < 0.15 && Math.floor(z / 3) % 2 === 0 && fine < 4) {
          f.glyph[i] = G('=');
          f.setFg(i, hexc('#c8b060'));
        } else if (Math.abs(Math.abs(x) - 3.8) < 0.1 && fine < 6) {
          f.glyph[i] = G(':');
          f.setFg(i, hexc('#8a8a90'));
        } else if (hash3(Math.floor(x * 3), Math.floor(z * 3 + t * 4), 7) < 0.02) {
          // Rain hitting the road.
          f.glyph[i] = G('o');
          f.setFg(i, mix(bg, [1, 1, 1], 0.4));
        }
      },
    },
    reflection,
  );

  const rain = (d: number, k: number, density: number) =>
    new SprinkleLayer(d, (x, y, i, f, t) => {
      const col = Math.floor((x + y * 0.18) * k);
      const ph = hash3(col, seed, 5);
      const yy = y + t * 9 + ph * 20;
      const seg = Math.floor(yy * k * 0.3);
      if (hash3(col, seg, 9) > density) return false;
      f.glyph[i] = G('/');
      f.setFg(i, mix([f.bg[i * 3]!, f.bg[i * 3 + 1]!, f.bg[i * 3 + 2]!], [0.8, 0.85, 1], 0.45));
      return true;
    }, false, true);

  const signX = 17.5;
  const flicker = (t: number) => {
    const k = Math.floor(t * 12);
    const bad = Math.floor(t / 4) % 3 === 1 && hash3(k, 4, 4) < 0.4;
    return bad ? 0.15 : 1;
  };
  const LETTERS = 'TEAHOUSE';
  const sign: Thing = {
    id: SIGN,
    name: 'neon sign',
    depth: 31,
    at: () => [signX, 6],
    bounds: [-0.2, -5.2, 1.6, 5.2],
    sdf: (x, y) => sdBox(x - 0.7, y, 0.7, 5),
    paint: (x, y, _in, fine, i, f, t) => {
      const k = flicker(t);
      const idx = Math.floor((5 - y) / 1.25);
      const ch = LETTERS[Math.max(0, Math.min(LETTERS.length - 1, idx))]!;
      const centre = Math.abs(x - 0.7) < fine * 0.26 && Math.abs(((5 - y) % 1.25) - 0.62) < fine * 0.5;
      f.setBg(i, mix(hexc('#2a0a2a'), [1.2, 0.2, 0.6], 0.3 * k));
      f.glyph[i] = centre ? G(ch) : 32;
      f.setFg(i, mix([0.5, 0.2, 0.3], [2.2, 0.6, 1.5], k));
      if (centre && k > 0.5) f.light[i] = 1;
    },
    rim: [1.6, 0.4, 1.1],
    edge: hexc('#3a1030'),
    moment: (t) => flicker(t) > 0.5 ? 1 : 0,
  };
  // Glow around the sign.
  const glow = new SprinkleLayer(30.9, (x, y, i, f, t) => {
    const d = Math.hypot(Math.max(0, Math.abs(x - signX - 0.7) - 0.7), Math.max(0, Math.abs(y - 6) - 5));
    if (d > 3.5 || d === 0) return false;
    f.mixBg(i, [0.9, 0.15, 0.5], 0.35 * (1 - d / 3.5) * flicker(t));
    return true;
  });

  const tramX = (t: number) => {
    const p = t % 24;
    return p < 14 ? -70 + p * 10 : 999;
  };
  const tram: Thing = {
    id: TRAM,
    name: 'tram',
    depth: 24,
    at: (t) => [tramX(t), 0],
    bounds: [-7, 0, 7, 4.6],
    sdf: (x, y) => Math.min(sdBox(x, y - 2, 6.6, 1.6), sdCapsule(x, y, -2, 3.6, 0, 4.4, 0.06), sdCapsule(x, y, 2, 3.6, 0, 4.4, 0.06), sdCircle(x + 4.5, y - 0.35, 0.35), sdCircle(x - 4.5, y - 0.35, 0.35)),
    paint: (x, y, _in, fine, i, f) => {
      if (y > 3.55 || y < 0.5) {
        f.setBg(i, hexc('#1a1a1e'));
        f.glyph[i] = y < 0.5 ? G('o') : G('-');
        f.setFg(i, hexc('#5a5a60'));
        return;
      }
      const win = y > 2 && y < 3.2 && Math.abs(((x + 7) % 1.8) - 0.9) < 0.6;
      if (win) {
        f.setBg(i, [1.3, 1.1, 0.7]);
        f.glyph[i] = Math.abs(x - 1) < 0.4 && y < 2.6 ? G('o') : 32;
        f.setFg(i, [0.3, 0.2, 0.1]);
        f.light[i] = 1;
        return;
      }
      f.setBg(i, y < 1.6 ? hexc('#c8a020') : hexc('#2a6a6a'));
      f.glyph[i] = y < 1.6 && Math.floor(x / Math.max(fine, 0.4)) % 3 === 0 ? G('=') : 32;
      f.setFg(i, hexc('#806010'));
    },
    rim: hexc('#ffe0a0'),
    edge: hexc('#1a2a2a'),
    moment: (t) => {
      const x = tramX(t);
      return Math.max(0, 1 - Math.abs(x) / 14);
    },
  };

  const walkX = (t: number) => -12 + ((t * 0.9) % 30);
  const walker: Thing = {
    id: WALKER,
    name: 'red umbrella',
    depth: 14,
    at: (t) => [walkX(t), 0],
    bounds: [-0.9, 0, 0.9, 2.3],
    sdf: (x, y, t) => {
      const step = Math.sin(t * 5) * 0.12;
      const body = sdTaper(x, y, 0, 0.6, 0, 1.45, 0.2, 0.16);
      const head = sdCircle(x, y - 1.6, 0.11);
      const legs = Math.min(sdCapsule(x, y, -0.05, 0.6, -0.05 + step, 0, 0.05), sdCapsule(x, y, 0.05, 0.6, 0.05 - step, 0, 0.05));
      const canopy = Math.max(sdEllipse(x, y - 1.9, 0.85, 0.42), 1.85 - y);
      const handle = sdCapsule(x, y, 0.05, 1.2, 0.05, 1.95, 0.02);
      return Math.min(body, head, legs, canopy, handle);
    },
    paint: (_x, y, _in, _fine, i, f) => {
      if (y > 1.85) {
        f.setBg(i, [0.9, 0.12, 0.14]);
        f.glyph[i] = 32;
        return;
      }
      f.setBg(i, hexc('#1a1a22'));
      f.glyph[i] = 32;
    },
    rim: [1.3, 0.5, 0.4],
    edge: hexc('#1a1a22'),
    tiny: 'T',
    moment: (t) => {
      // Best when they cross the middle of the street.
      return Math.max(0, 1 - Math.abs(walkX(t)) / 3);
    },
  };

  const lamp = (lx: number): Thing => ({
    id: 0,
    name: 'street lamp',
    depth: 18,
    at: () => [lx, 0],
    bounds: [-0.8, 0, 0.8, 6.4],
    sdf: (x, y) => Math.min(sdCapsule(x, y, 0, 0, 0, 6, 0.08), sdCapsule(x, y, 0, 6, 0.6 * Math.sign(-lx), 6.1, 0.06), sdCircle(x - 0.65 * Math.sign(-lx), y - 5.95, 0.16)),
    paint: (x, y, _in, _f, i, f) => {
      if (y > 5.8 && Math.abs(x) > 0.4) {
        f.setBg(i, [1.6, 1.3, 0.8]);
        f.glyph[i] = G('o');
        f.setFg(i, [2, 1.7, 1]);
        f.light[i] = 1;
        return;
      }
      f.setBg(i, hexc('#2a2a30'));
      f.glyph[i] = G('|');
      f.setFg(i, hexc('#4a4a50'));
    },
    rim: hexc('#8a8090'),
  });

  const things = [sign, tram, walker, lamp(-5), lamp(6)];
  return {
    scene: {
      layers: [sky, far, mid, nearWalls, road, glow, rain(40, 1.2, 0.025), rain(6, 3, 0.03), rain(2.5, 5, 0.02), ...things.map((th) => new ThingLayer(th.depth, [th]))],
      reflection,
      things,
    },
    cam: { x: 0, h: 1.6, yaw: 0, pitch: 0.05, zoom: 1, roll: 0, focus: 24, ev: 0.3 },
    limits: { x: [-10, 10], yaw: [-0.8, 0.8], pitch: [-0.25, 0.5], zoom: [1, 6], focus: [1.5, 2000] },
    key: 0.2,
    subjects: [tram, walker, sign],
  };
}

export const lanternrain: SceneDef = {
  id: 'lanternrain',
  name: 'Lanternrain',
  mood: 'city street, night rain',
  seed: 41,
  build,
  assignments: [
    { title: 'Red umbrella', brief: 'The walker in the middle of the street, sharp, city lights melting behind.', subject: WALKER, fill: [0.01, 0.1], weights: { focus: 2, moment: 1.5, contrast: 1.5 } },
    { title: 'Last tram', brief: 'The tram right in front of you, filling the frame from edge to edge.', subject: TRAM, fill: [0.15, 0.6], weights: { moment: 2, subject: 1.5, horizon: 0.5 } },
    { title: 'Neon', brief: 'The tea house sign fully lit. Close in on it.', subject: SIGN, fill: [0.04, 0.25], weights: { moment: 1.5, exposure: 2, thirds: 1 } },
  ],
};
