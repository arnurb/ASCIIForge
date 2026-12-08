import { fbm1, fbm2, hash3, noise1, ridge1, sdCapsule, sdEllipse, sdTaper, smoothUnion } from '../../../../src';
import {
  type Frame,
  G,
  hexc,
  mix,
  PlaneLayer,
  type RGB,
  RidgeLayer,
  ramp,
  SkyLayer,
  smoothstep,
  SprinkleLayer,
  type Thing,
  ThingLayer,
} from '../lens';
import { type Built, flock, mirrorFrame, mistPaint, pines, type SceneDef, star, starGlyph } from '../scene';

/**
 * Glasswater: an alpine lake at first light. Snow peaks catch the sunrise,
 * a pine shore and a cabin mirror in the still water, a stag drinks at the
 * edge of a gravel spit and a heron crosses now and then.
 */

const SKY: [number, RGB][] = [
  [-0.05, hexc('#ff9e6b')],
  [0.0, hexc('#ffb27a')],
  [0.05, hexc('#f79a8a')],
  [0.14, hexc('#b98aa8')],
  [0.3, hexc('#6a6aa0')],
  [0.55, hexc('#26305e')],
  [0.9, hexc('#0f1636')],
];

export const STAG = 1;
export const HERON = 2;
export const SUN = 3;
export const CABIN = 4;

/** Where the gravel spit reaches into the lake (distance of the shoreline at x). */
const shore = (x: number) => 7 + 30 * smoothstep(-6, -16, x) * smoothstep(-48, -36, x);

function build(seed: number, w: number, h: number): Built {
  const reflection = mirrorFrame(w, h);
  const farH = (x: number) => 120 + 560 * ridge1(x / 1100 + seed * 0.37, seed);
  const midH = (x: number) => 40 + 220 * ridge1(x / 520 + 3.1 + seed * 0.11, seed + 2, 4) + pines(seed + 9, 9, 14, x) * 0.6;
  // The sun rises in the lowest gap between the peaks near the middle of the view.
  const skyline = (a: number) => Math.max((farH(a * 2600) - 1.7) / 2600, (midH(a * 900) - 1.7) / 900);
  let sunA = 0;
  let gap = Infinity;
  for (let a = -0.45; a <= 0.45; a += 0.005) {
    const hgt = Math.max(skyline(a - 0.03), skyline(a), skyline(a + 0.03)) + Math.abs(a) * 0.05 + hash3(Math.round(a * 200), seed) * 0.01;
    if (hgt < gap) {
      gap = hgt;
      sunA = a;
    }
  }
  const sunV = (t: number) => gap - 0.01 + ((t * 0.0009) % 0.12);
  const sunGlow = (a: number, v: number, t: number) => {
    const d = Math.hypot((a - sunA) * 0.8, v - sunV(t));
    return Math.exp(-d * 9) * 0.9 + Math.exp(-d * 40) * 1.4;
  };

  const sky = new SkyLayer((a, v, t, i, f) => {
    let c = ramp(SKY, v);
    const glow = sunGlow(a, v, t);
    c = mix(c, [1.25, 0.95, 0.6], Math.min(1, glow));
    // Thin lit clouds in bands.
    const band = smoothstep(0.08, 0.16, v) * (1 - smoothstep(0.3, 0.42, v));
    const n = fbm2(a * 3.2 + t * 0.004 + seed + v * 4, v * 13, seed + 5, 4);
    const cl = Math.max(0, n - 0.52) * 3 * band;
    if (cl > 0) {
      const lit = mix(hexc('#ffc6a0'), hexc('#ffe3c4'), Math.min(1, glow * 2));
      c = mix(c, lit, Math.min(0.85, cl));
      if (cl > 0.25) {
        f.glyph[i] = G(cl > 0.55 ? '=' : cl > 0.4 ? '~' : '-');
        f.setFg(i, mix(lit, [1.2, 1.1, 1], 0.3));
      }
    } else if (v > 0.32) {
      const s = star(a, v, f.da, f.dv, 0.012, seed);
      if (s > 0) {
        f.glyph[i] = starGlyph(s, hash3(Math.floor(t * 2), Math.floor(a * 900), 3));
        f.setFg(i, [0.8, 0.82, 1], s * smoothstep(0.32, 0.6, v));
        if (s > 0.85) f.light[i] = 1;
      }
    }
    f.setBg(i, c);
  });

  // Far snow range, catching the low sun on its right faces.
  const far = new RidgeLayer(2600, {
    height: farH,
    body: (x, y, below, slope) => {
      const snow = smoothstep(330, 420, y + noise1(x / 40, seed) * 60);
      const lit = slope < 0 ? 1.05 : 0.7;
      const rock = mix(hexc('#5a5480'), hexc('#7a6890'), noise1(x / 25, seed + 1));
      const sn = mix(hexc('#d9c6e6'), hexc('#ffd7c2'), smoothstep(0, 1, -slope));
      return mix(rock, sn, snow * 0.9).map((k) => k * lit * (1 - Math.min(0.25, below / 1600))) as RGB;
    },
    rim: hexc('#ffe2cf'),
    texture: (x, y, below, fine) => {
      if (fine > 40) return 32;
      const n = hash3(Math.floor(x / fine), Math.floor(y / fine), 11);
      return n < 0.08 ? G(':') : n < 0.14 ? G('.') : n < 0.17 ? G("'") : 32;
    },
    haze: [hexc('#e8a28e'), 0.32],
  });

  // Middle range, darker and wooded.
  const mid = new RidgeLayer(900, {
    height: midH,
    body: (_x, _y, below, slope) => mix(hexc('#3b3d66'), hexc('#2a2c4c'), Math.min(1, below / 160)).map((k) => k * (slope < 0 ? 1.08 : 0.86)) as RGB,
    rim: hexc('#9a8ab8'),
    texture: (x, y, b, fine) => (b < 60 && hash3(Math.floor(x / fine), Math.floor(y / fine), 21) < 0.12 ? G('^') : 32),
    ink: () => hexc('#4c4e7a'),
    haze: [hexc('#d4978e'), 0.22],
  });

  // Pine shore across the lake.
  const shoreFar = new RidgeLayer(190, {
    height: (x) => 4 + 14 * fbm1(x / 90, seed + 4) + pines(seed, 3.2, 13, x),
    body: (_x, y) => mix(hexc('#1b3a3a'), hexc('#10262a'), smoothstep(14, 0, y)),
    rim: hexc('#5f8f80'),
    texture: (x, y, below, fine) => {
      const n = hash3(Math.floor(x / fine), Math.floor(y / fine), 31);
      if (below < 5) return n < 0.3 ? G('^') : 32;
      return n < 0.08 ? G('"') : 32;
    },
    ink: (_x, _y, below) => (below < 6 ? hexc('#2f5c52') : hexc('#20403c')),
    haze: [hexc('#e39a85'), 0.12],
  });

  const lake = new PlaneLayer(
    {
      near: shore,
      far: 185,
      depth: 186,
      mirror: { tint: hexc('#24405e'), amount: 0.3, ripple: 0.8 },
      paint: (x, z, fine, i, f, t, m) => {
        const r = m!;
        const k = 0.72;
        const bg = mix(r.bg, hexc('#1e3550'), 0.28).map((c) => c * k) as RGB;
        f.setBg(i, bg);
        const wave = noise1(x * 0.4 + t * 0.3, Math.floor(z * 2)) + noise1(z * 1.7 - t * 0.2, 5) * 0.5;
        const lum = r.bg[0] * 0.3 + r.bg[1] * 0.6 + r.bg[2] * 0.1;
        if (lum > 0.95 && wave > 0.7) {
          f.glyph[i] = G(wave > 1.05 ? '*' : '+');
          f.setFg(i, [1.3, 1.05, 0.75]);
          f.light[i] = 1;
        } else if (r.glyph !== 32 && wave < 0.55 && fine > 0.6) {
          f.glyph[i] = r.glyph === G('^') || r.glyph === G('/') || r.glyph === G('\\') ? G('v') : r.glyph === G('_') ? G('~') : r.glyph;
          f.setFg(i, r.fg, k * 0.85);
        } else if (wave > 1.1 - Math.min(0.2, fine * 0.01)) {
          f.glyph[i] = G(fine < 1 ? '~' : '-');
          f.setFg(i, mix(bg, [1, 0.85, 0.75], 0.35));
        }
      },
    },
    reflection,
  );

  // Gravel and grass between the trail and the water.
  const ground = new PlaneLayer({
    near: 0.5,
    far: shore,
    depth: 40,
    paint: (x, z, fine, i, f) => {
      const n = fbm2(x * 0.6, z * 0.6, seed + 8, 3);
      const wet = smoothstep(shore(x) - 2, shore(x), z);
      const base = mix(mix(hexc('#3c4a2a'), hexc('#5a5a48'), smoothstep(0.4, 0.7, n)), hexc('#2a3036'), wet);
      f.setBg(i, base.map((c) => c * (0.85 + 0.3 * smoothstep(-1, 1, -x / 30))) as RGB);
      const h = hash3(Math.floor(x / (z * f.da)), Math.floor(z / fine), 41);
      if (h < 0.3) {
        f.glyph[i] = G(n > 0.55 ? (h < 0.04 ? 'o' : '.') : h < 0.12 ? '"' : h < 0.2 ? ',' : "'");
        f.setFg(i, n > 0.55 ? hexc('#9a8f7a') : hexc('#7f9a52'));
      }
    },
  });

  // Reeds right in front: foreground framing that blurs when you focus far.
  const reeds = new SprinkleLayer(3.2, (x, y, i, f, t) => {
    const k = Math.floor(x * 7);
    if (hash3(k, seed, 51) > 0.3) return false;
    const zone = smoothstep(4, 7, x) + smoothstep(-5, -9, x);
    const tall = (0.8 + 1.4 * hash3(k, seed, 52)) * zone;
    const sway = Math.sin(t * 1.2 + k) * 0.06 * y;
    if (y > tall - 2 || y < -3) return false;
    const stem = Math.abs(((x * 7) % 1) - 0.5 - sway) < 0.4;
    if (!stem) return false;
    f.glyph[i] = G(y > tall - 2.25 ? (hash3(k, 3) < 0.5 ? 'Y' : 'v') : sway > 0.02 ? '/' : sway < -0.02 ? '\\' : '|');
    f.setFg(i, mix(hexc('#a9b866'), hexc('#ffd59a'), smoothstep(-1, 0, y - tall + 2)));
    f.mixBg(i, hexc('#2f3d22'), 0.5);
    return true;
  });

  const mist = new SprinkleLayer(120, mistPaint(seed + 12, hexc('#f0c0b0'), 4, 0.8), true);

  // ---- subjects

  const stagX = -27;
  const stag: Thing = {
    id: STAG,
    name: 'stag',
    depth: 31,
    at: () => [stagX, 0],
    bounds: [-1.3, 0, 1.6, 2.6],
    sdf: (x, y, t) => {
      const drink = Math.max(0, Math.sin(t * 0.35)) ** 0.5; // head down to drink, then up
      const hx = 1.05 + drink * 0.2;
      const hy = 2.05 - drink * 1.2;
      const body = sdEllipse(x, y - 1.25, 0.85, 0.36);
      const neck = sdTaper(x, y, 0.6, 1.35, hx - 0.05, hy - 0.05, 0.2, 0.11);
      const head = sdEllipse(x - hx - 0.12, y - hy + 0.04 + drink * 0.08, 0.24, 0.12);
      const legs = Math.min(
        sdCapsule(x, y, -0.6, 1.1, -0.65, 0, 0.06),
        sdCapsule(x, y, -0.4, 1.1, -0.38, 0, 0.06),
        sdCapsule(x, y, 0.45, 1.1, 0.5, 0, 0.06),
        sdCapsule(x, y, 0.62, 1.1, 0.7, 0, 0.06),
      );
      const ax = hx - 0.05;
      const ay = hy + 0.08;
      const up = drink > 0.5 ? -1 : 1;
      const antlers = Math.min(
        sdCapsule(x, y, ax, ay, ax - 0.25, ay + 0.55 * up, 0.035),
        sdCapsule(x, y, ax - 0.13, ay + 0.28 * up, ax + 0.1, ay + 0.5 * up, 0.03),
        sdCapsule(x, y, ax - 0.22, ay + 0.48 * up, ax - 0.48, ay + 0.65 * up, 0.03),
        sdCapsule(x, y, ax + 0.06, ay, ax + 0.25, ay + 0.45 * up, 0.03),
      );
      const tail = sdCapsule(x, y, -0.85, 1.35, -0.95, 1.15, 0.06);
      return Math.min(smoothUnion(smoothUnion(body, neck, 0.12), head, 0.08), legs, antlers, tail);
    },
    paint: (x, y, inside, fine, i, f) => {
      // Lit from the sun on the left: a warm rim, darker belly.
      const rim = smoothstep(fine * 1.5, 0, inside) * smoothstep(-0.2, 0.6, -x + 0.5);
      const c = mix(mix(hexc('#5b3a26'), hexc('#3a2418'), smoothstep(1.5, 1.0, y)), hexc('#e0a070'), rim * 0.8);
      f.setBg(i, c);
      f.glyph[i] = inside > fine * 0.8 ? (hash3(Math.floor(x * 9), Math.floor(y * 9), 3) < 0.3 ? G(',') : 32) : 32;
      f.setFg(i, mix(c, [0, 0, 0], 0.3));
    },
    rim: hexc('#f2c08a'),
    edge: hexc('#4a3020'),
    tiny: 'Y',
    moment: (t) => 1 - Math.max(0, Math.sin(t * 0.35)) ** 0.5,
  };

  const heronPath = (t: number): [number, number] => {
    const p = (t % 40) / 40;
    return [60 - p * 140, 9 + Math.sin(p * 6) * 1.5];
  };
  const heron: Thing = {
    id: HERON,
    name: 'heron',
    depth: 55,
    at: heronPath,
    bounds: [-1.6, -1.2, 1.4, 1.3],
    sdf: (x, y, t) => {
      const flap = Math.sin(t * 4.2);
      const body = sdEllipse(x, y, 0.55, 0.16);
      const neck = sdTaper(x, y, -0.45, 0.05, -0.85, 0.12, 0.09, 0.06);
      const head = sdEllipse(x + 0.95, y - 0.12, 0.13, 0.08);
      const beak = sdTaper(x, y, -1.0, 0.1, -1.45, 0.05, 0.04, 0.005);
      const legs = sdTaper(x, y, 0.45, -0.05, 1.3, -0.2, 0.035, 0.02);
      const tipY = flap * 1.05;
      const wing = Math.min(sdTaper(x, y, -0.15, 0.05, 0.25, tipY, 0.16, 0.05), sdTaper(x, y, 0.1, 0.05, 0.55, tipY * 0.85, 0.12, 0.04));
      return Math.min(smoothUnion(body, neck, 0.08), head, beak, legs, wing);
    },
    paint: (x, y, inside, fine, i, f) => {
      const c = mix(hexc('#8a93a8'), hexc('#d8dbe8'), smoothstep(0, 0.4, y));
      f.setBg(i, c);
      f.glyph[i] = inside > fine ? G(y > 0.2 ? '\\' : '=') : 32;
      f.setFg(i, mix(c, [0.2, 0.2, 0.3], 0.5));
    },
    rim: hexc('#f4f0f6'),
    edge: hexc('#9aa0b4'),
    tiny: 'v',
    moment: (t) => {
      const s = Math.sin(t * 4.2);
      return Math.abs(s) ** 3 * (s > 0 ? 1 : 0.8);
    },
  };

  const sun: Thing = {
    id: SUN,
    name: 'sun',
    depth: Infinity,
    at: (t) => [sunA, sunV(t)],
    bounds: [-0.035, -0.035, 0.035, 0.035],
    sdf: (x, y) => Math.hypot(x * 0.97, y) - 0.03,
    paint: (x, y, inside, _fine, i, f) => {
      f.setBg(i, mix([2.2, 1.6, 0.9], [3, 2.6, 1.8], Math.min(1, inside / 0.02)));
      f.glyph[i] = 32;
      if (Math.abs(x) < f.da && Math.abs(y) < f.dv) f.light[i] = 1;
    },
    rim: [2.5, 1.9, 1.1],
    edge: [1.8, 1.2, 0.7],
    round: true,
    tiny: 'O',
    reflects: true,
  };

  const cabinX = 34;
  const cabin: Thing = {
    id: CABIN,
    name: 'cabin',
    depth: 176,
    at: () => [cabinX, 3.2 + 14 * fbm1(cabinX / 90, seed + 4) * 0],
    bounds: [-3.2, -0.2, 3.2, 6.2],
    sdf: (x, y) => {
      const walls = Math.max(Math.abs(x) - 2.6, Math.abs(y - 1.4) - 1.4);
      const roof = Math.max(y - 2.6 - (3.4 - Math.abs(x) * 1.0), 2.6 - y, Math.abs(x) - 3.1);
      const chimney = Math.max(Math.abs(x - 1.6) - 0.3, Math.abs(y - 4.4) - 1.1);
      return Math.min(walls, roof, chimney);
    },
    paint: (x, y, _inside, fine, i, f) => {
      if (y > 2.7 && Math.abs(x - 1.6) > 0.35) {
        f.setBg(i, hexc('#3a2a30'));
        f.glyph[i] = G(x < 0 ? '/' : '\\');
        f.setFg(i, hexc('#7a5a5a'));
        return;
      }
      const win = Math.abs(x + 1) < 0.6 && Math.abs(y - 1.5) < 0.5;
      if (win) {
        f.setBg(i, hexc('#ffb860'));
        f.glyph[i] = G('#');
        f.setFg(i, [1.6, 1.15, 0.6]);
        f.light[i] = 1;
        return;
      }
      f.setBg(i, hexc('#4a3226'));
      f.glyph[i] = Math.floor(y / Math.max(fine, 0.5)) % 2 ? G('=') : 32;
      f.setFg(i, hexc('#6b4a36'));
    },
    rim: hexc('#c89070'),
    edge: hexc('#3a2a24'),
  };

  // Smoke from the chimney: a soft drifting column.
  const smoke = new SprinkleLayer(175.5, (x, y, i, f, t) => {
    const dy = y - 5.4;
    if (dy < 0 || dy > 22) return false;
    const cx = cabinX + 1.6 + dy * 0.35 + Math.sin(dy * 0.4 - t * 0.6) * 0.8 * (dy / 10);
    const wdt = 0.4 + dy * 0.12;
    const k = (1 - Math.abs(x - cx) / wdt) * (1 - dy / 22) * (0.6 + 0.4 * noise1(dy * 0.5 - t, 3));
    if (k <= 0) return false;
    f.mixBg(i, hexc('#c8b0b8'), Math.min(0.5, k * 0.6));
    if (k > 0.3) {
      f.glyph[i] = G(k > 0.55 ? '(' : '~');
      f.setFg(i, hexc('#e0d0d8'), 0.9);
    }
    return true;
  }, true);

  const birds = flock(seed + 70, 7, 700, 90, 6, hexc('#2a2440'));
  const things = new ThingLayer(0, [stag, heron, sun, cabin, ...birds]);
  // Things draw at their own depths: split them into layers so the painter's order holds.
  const thingLayers = [sun, cabin, heron, stag, ...birds].map((th) => new ThingLayer(th.depth === Infinity ? 1e9 : th.depth, [th]));
  void things;

  return {
    scene: { layers: [sky, far, mid, shoreFar, lake, ground, reeds, mist, smoke, ...thingLayers], reflection, things: [stag, heron, sun, cabin] },
    cam: { x: 0, h: 1.7, yaw: -0.05, pitch: 0.08, zoom: 1, roll: 0, focus: 40, ev: 0 },
    limits: { x: [-30, 30], yaw: [-0.9, 0.9], pitch: [-0.25, 0.45], zoom: [1, 6], focus: [1.5, 3000] },
    key: 0.36,
    subjects: [stag, heron, sun, cabin],
  };
}

export const glasswater: SceneDef = {
  id: 'glasswater',
  name: 'Glasswater',
  mood: 'alpine lake, first light',
  seed: 7,
  build,
  assignments: [
    { title: 'Stag at the water', brief: 'The stag on the spit, head up, sharp, off centre.', subject: STAG, fill: [0.02, 0.12], weights: { focus: 2, thirds: 1.5, moment: 1 } },
    { title: 'Sunrise in the glass', brief: 'The sun between the peaks with the lake below it. Mind the horizon.', subject: SUN, fill: [0.0005, 0.02], weights: { horizon: 2, exposure: 1.5, depth: 1, moment: 0 } },
    { title: 'Heron in flight', brief: 'Catch the heron with its wings spread wide.', subject: HERON, fill: [0.02, 0.15], weights: { moment: 2.5, focus: 1.5, horizon: 0.5 } },
  ],
};
